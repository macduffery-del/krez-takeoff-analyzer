// Vercel serverless function — handles PDF chunking + Anthropic API proxy
// Splits large PDFs into 50-page chunks, analyzes each, merges results

import { PDFDocument } from 'pdf-lib';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '50mb',  // Vercel max for serverless
    },
  },
};

const CHUNK_SIZE = 40; // pages per chunk — safe for Anthropic's context window

// ── CORS HEADERS ──────────────────────────────────────────────────────────
function setCORS(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

// ── SPLIT PDF INTO CHUNKS ─────────────────────────────────────────────────
async function splitPDF(pdfBase64, chunkSize) {
  const pdfBytes = Buffer.from(pdfBase64, 'base64');
  const srcDoc = await PDFDocument.load(pdfBytes);
  const totalPages = srcDoc.getPageCount();
  const chunks = [];

  for (let start = 0; start < totalPages; start += chunkSize) {
    const end = Math.min(start + chunkSize, totalPages);
    const chunkDoc = await PDFDocument.create();
    const pageIndices = Array.from({ length: end - start }, (_, i) => start + i);
    const copiedPages = await chunkDoc.copyPages(srcDoc, pageIndices);
    copiedPages.forEach(p => chunkDoc.addPage(p));
    const chunkBytes = await chunkDoc.save();
    chunks.push({
      base64: Buffer.from(chunkBytes).toString('base64'),
      startPage: start + 1,
      endPage: end,
      totalPages
    });
  }

  return chunks;
}

// ── CALL ANTHROPIC FOR ONE CHUNK ──────────────────────────────────────────
async function analyzeChunk(apiKey, model, chunkBase64, chunkInfo, systemPrompt, scopeLabel, projectName) {
  const userMessage = `Project: ${projectName || 'Unknown'}
Scope: ${scopeLabel}
Pages: ${chunkInfo.startPage}–${chunkInfo.endPage} of ${chunkInfo.totalPages} total

Analyze this chunk of the drawing set. Find all locations where this scope exists.
If this chunk contains only structural/MEP/civil sheets with no architectural scope info, return an empty locations array.
Focus on: floor plans, reflected ceiling plans, wall sections, details.`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{
        role: 'user',
        content: [
          {
            type: 'document',
            source: { type: 'base64', media_type: 'application/pdf', data: chunkBase64 }
          },
          { type: 'text', text: userMessage }
        ]
      }]
    })
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error?.message || `Anthropic API error ${response.status}`);
  }

  const result = await response.json();
  const text = result.content[0].text.trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  try {
    return JSON.parse(jsonMatch[0]);
  } catch {
    return null;
  }
}

// ── MERGE CHUNK RESULTS ───────────────────────────────────────────────────
function mergeResults(chunkResults, scopeLabel) {
  const allLocations = [];
  const allFlags = new Set();
  const allEvidence = new Map();
  let totalSF = 0;
  let hasScope = false;
  let adjacentScope = null;

  for (const r of chunkResults) {
    if (!r) continue;

    if (r.bid_call === 'BID') hasScope = true;

    (r.locations || []).forEach(loc => {
      if (loc.area_sf > 0) totalSF += loc.area_sf;
      // Deduplicate by level
      const existing = allLocations.find(l => l.level === loc.level);
      if (!existing) {
        allLocations.push(loc);
      } else if (loc.confidence === 'high' && existing.confidence !== 'high') {
        Object.assign(existing, loc);
      }
    });

    (r.flags || []).forEach(f => allFlags.add(f));

    (r.evidence_chain || []).forEach(e => {
      if (!allEvidence.has(e.id)) allEvidence.set(e.id, e);
    });

    if (r.adjacent_scope?.found && !adjacentScope) {
      adjacentScope = r.adjacent_scope;
    }
  }

  // Sort locations by level number
  allLocations.sort((a, b) => {
    const numA = parseInt(a.level.replace(/\D/g, '')) || 0;
    const numB = parseInt(b.level.replace(/\D/g, '')) || 0;
    return numA - numB;
  });

  const firstValid = chunkResults.find(r => r && r.bid_call);

  return {
    bid_call: hasScope ? 'BID' : 'PASS',
    bid_headline: hasScope
      ? `${scopeLabel} confirmed — found on ${allLocations.filter(l => l.area_sf > 0).length} level(s)`
      : `No ${scopeLabel} scope found in this drawing set`,
    bid_detail: firstValid?.bid_detail || '',
    subsidiary: firstValid?.subsidiary || '',
    total_sf_rough: totalSF > 0 ? Math.round(totalSF) : null,
    locations: allLocations,
    adjacent_scope: adjacentScope || { found: false },
    flags: [
      'All quantities are rough estimates — confirm in Bluebeam before pricing.',
      ...Array.from(allFlags).filter(f => !f.includes('rough estimate'))
    ],
    evidence_chain: Array.from(allEvidence.values()),
    validation: null,
    _meta: {
      chunks_analyzed: chunkResults.filter(Boolean).length,
      total_pages: chunkResults.length > 0 ? null : 0
    }
  };
}

// ── SYSTEM PROMPT ─────────────────────────────────────────────────────────
function buildSystemPrompt(scopeConfig) {
  const { label, keywords, plan_types, subsidiary, exclude_keywords } = scopeConfig;

  return `You are an expert construction estimator specializing in specialty subcontractor takeoffs. You analyze architectural drawing sets to identify scope locations for bidding.

SCOPE: "${label}"
KEYWORDS TO FIND: ${keywords.join(', ')}
PLAN TYPES TO LOCATE SCOPE ON: ${plan_types.join(', ')}
SUBSIDIARY: ${subsidiary}

EXCLUSIONS — DO NOT flag these as in-scope:
${(exclude_keywords || []).join(', ')}

FOAM DISCRIMINATION RULES (critical for accuracy):
- IN SCOPE: Full walls, full ceilings, large area applications between conditioned/unconditioned spaces
- IN SCOPE: "Foam in place", "spray foam", "closed cell", K-13 (always in scope)
- OUT OF SCOPE: Gap fill around windows, doors, penetrations, frames — small incidental amounts
- OUT OF SCOPE: Rigid foam / rigid insulation
- OUT OF SCOPE: Geofoam
- OUT OF SCOPE: Foam in non-heated areas where insulation makes no sense (unheated parking garages, etc.)
- THERMAL LOGIC: Foam belongs at heated/conditioned vs unconditioned boundaries. If it doesn't make thermal sense, flag it.

DETAIL CHAIN TRACING:
For each location found, trace the complete reference chain:
  Detail A5.1, Detail 4 → referenced on Detail A4.2, Detail 6 → referenced on Plan A3.x
List every step. If a detail has scope but is NOT referenced anywhere on the plans, flag as "unverified — detail not traced to plan."

OUTPUT FORMAT — respond with valid JSON only, no prose:
{
  "bid_call": "BID" | "PASS" | "REVIEW",
  "bid_headline": "one sentence",
  "bid_detail": "2-3 sentences describing the assembly",
  "subsidiary": "${subsidiary}",
  "total_sf_rough": number or null,
  "locations": [
    {
      "level": "Level X",
      "sheet": "sheet ref",
      "location": "plain English description",
      "area_sf": number or 0,
      "foam_type": "under-slab" | "wall" | "ceiling" | "gap-fill" | "unknown",
      "confidence": "high" | "medium" | "low",
      "flag": "quantity_is_rough" | "manual_check" | "corrected_false_positive" | "gap_fill_excluded" | null,
      "detail_chain": "Detail A5.1/4 → Detail A4.2/6 → Plan A2.1"
    }
  ],
  "adjacent_scope": {
    "found": true | false,
    "product": "...",
    "level": "...",
    "sheet": "...",
    "area_sf": number,
    "detail": "..."
  },
  "flags": ["...human review items..."],
  "evidence_chain": [
    { "id": "sheet ref", "desc": "what this establishes", "confidence": "high" | "medium" }
  ]
}

If no scope found in this chunk, return bid_call: "PASS" and empty locations array.`;
}

// ── SCOPE CONFIGS ─────────────────────────────────────────────────────────
const SCOPE_CONFIGS = {
  spray_foam: {
    label: 'Spray Foam (SPF)',
    keywords: ['spray foam', 'SPF', 'closed cell', 'closed-cell', 'foam-in-place', 'foamed-in-place', 'R-30', 'cementitious overcoat', 'spray applied insulation', '2 lb foam', 'two pound foam'],
    exclude_keywords: ['rigid foam', 'rigid insulation', 'geofoam', 'gap fill', 'backer rod', 'sill seal'],
    plan_types: ['RCP', 'reflected ceiling plan', 'floor plan', 'A2.x'],
    subsidiary: 'Spray Insulations, Inc.'
  },
  k13_acoustic: {
    label: 'K-13 Acoustic',
    keywords: ['K-13', 'K13', 'sprayed acoustical', 'sprayed acoustic', 'spray applied acoustical', 'acoustical finish', 'NRC', 'noise control coating'],
    exclude_keywords: [],
    plan_types: ['RCP', 'reflected ceiling plan', 'A2.x'],
    subsidiary: 'Spray Insulations, Inc.'
  },
  intumescent: {
    label: 'Intumescent Coating',
    keywords: ['intumescent', 'intumescent paint', 'intumescent coating', 'thin film fireproofing', 'fire resistive coating'],
    exclude_keywords: ['SFRM', 'spray applied fireproofing', 'cementitious fireproofing'],
    plan_types: ['structural plans', 'S-sheets', 'framing plans'],
    subsidiary: 'Spray Insulations, Inc.'
  },
  terrazzo: {
    label: 'Terrazzo / Floor Systems',
    keywords: ['terrazzo', 'epoxy terrazzo', 'cementitious terrazzo', 'floor leveling', 'floor topping', 'EXP', 'CON'],
    exclude_keywords: [],
    plan_types: ['floor finish plan', 'finish schedule', 'A2.x'],
    subsidiary: 'Barrier Corp'
  },
  fireproofing: {
    label: 'Structural Fireproofing (SFRM)',
    keywords: ['SFRM', 'spray applied fireproofing', 'cementitious fireproofing', 'UL design', 'hourly rating', 'fire rating', 'column fireproofing', 'beam fireproofing'],
    exclude_keywords: ['intumescent', 'thin film'],
    plan_types: ['structural plans', 'S-sheets'],
    subsidiary: 'Spray Insulations, Inc.'
  },
  waterproofing: {
    label: 'Waterproofing',
    keywords: ['waterproofing', 'waterproof membrane', 'below-grade waterproofing', 'plaza waterproofing', 'traffic coating', 'fluid applied'],
    exclude_keywords: [],
    plan_types: ['foundation plan', 'plaza plan', 'A1.x'],
    subsidiary: 'Barrier Corp'
  }
};

// ── MAIN HANDLER ──────────────────────────────────────────────────────────
export default async function handler(req, res) {
  setCORS(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { apiKey, model, pdfBase64, scopeKey, projectName } = req.body;

    const key = apiKey || process.env.ANTHROPIC_API_KEY;
    if (!key) return res.status(400).json({ error: 'No API key provided' });
    if (!pdfBase64) return res.status(400).json({ error: 'No PDF provided' });

    const scopeConfig = SCOPE_CONFIGS[scopeKey] || SCOPE_CONFIGS.spray_foam;
    const systemPrompt = buildSystemPrompt(scopeConfig);

    // Split PDF into chunks
    const chunks = await splitPDF(pdfBase64, CHUNK_SIZE);

    // Analyze each chunk
    const chunkResults = [];
    for (const chunk of chunks) {
      const result = await analyzeChunk(
        key, model, chunk.base64, chunk, systemPrompt, scopeConfig.label, projectName
      );
      chunkResults.push(result);
    }

    // Merge all chunk results
    const merged = mergeResults(chunkResults, scopeConfig.label);
    merged._meta.total_pages = chunks[chunks.length - 1]?.endPage || 0;
    merged._meta.chunks_analyzed = chunks.length;

    return res.status(200).json(merged);

  } catch (err) {
    console.error('Analysis error:', err);
    return res.status(500).json({ error: err.message });
  }
}
