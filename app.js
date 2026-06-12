// ── STATE ──────────────────────────────────────────────────────────────────
let selectedScope = 'spray_foam';
let uploadedFile = null;

// ── DEMO DATA (1022 West Jackson pilot results) ────────────────────────────
const DEMO_DATA = {
  project: "1022 West Jackson",
  scope: "Spray Foam (SPF) — Spray Insulations, Inc.",
  bid_call: "BID",
  bid_headline: "Spray foam is on this job — it's a big scope",
  bid_detail: "Closed-cell SPF on underside of elevated concrete floor slabs with cementitious overcoat, min R-30. Repeating assembly across multiple levels. The bulk of the money is on Levels 1 and 3.",
  subsidiary: "Spray Insulations, Inc.",
  total_sf: "~40,000",
  locations: [
    { level:"Level 1", sheet:"A2.1", location:"Nearly the entire Level 1 ceiling (underside of L2 slab) — full podium plate over retail/loading/parking.", area_sf:25500, confidence:"high", flag:"quantity_is_rough" },
    { level:"Level 3", sheet:"A2.3", location:"Large north and central ceiling zones (underside of L4 slab). Two large blocks.", area_sf:12500, confidence:"high", flag:"quantity_is_rough" },
    { level:"Level 4 (amenity)", sheet:"A2.4 / A2.4B", location:"West block + south strip. Most of L4 ceiling is K-13 acoustic (not foam).", area_sf:2300, confidence:"high", flag:"quantity_is_rough" },
    { level:"Level 25 & Roof", sheet:"A2.7A / A2.7B", location:"Thin perimeter slivers only. Verify whether worth itemizing.", area_sf:30, confidence:"medium", flag:"manual_check" },
    { level:"Level 2", sheet:"A2.2", location:"NO foam. False positive corrected — Level 2 is not foamed.", area_sf:0, confidence:"medium", flag:"corrected_false_positive" },
    { level:"Levels 5–24 (tower)", sheet:"A1.5 typical", location:"NO under-slab foam. Tower floors confirmed absent.", area_sf:0, confidence:"high", flag:null },
  ],
  adjacent_scope: {
    found: true,
    product: "K-13 Acoustic (sprayed acoustical)",
    subsidiary: "Spray Insulations, Inc.",
    level: "Level 4",
    sheet: "A2.4 / A2.4A",
    area_sf: 3000,
    detail: "~3,000 sf of K-13 found on Level 4 ceiling — a second Spray Insulations scope not included in this spray-foam run. Recommend running a full multi-scope review."
  },
  flags: [
    "All square footages are ROUGH — measured from marked-up drawings at scale. Confirm in Bluebeam or Edge before pricing.",
    "Level 25 foam is a tiny perimeter sliver (~30 sf). Decide whether to itemize or fold into Level 1 mob.",
    "Spec book not included in this permit set — thicknesses beyond 'min R-30 / 4\"' and any alternates would be in Division 07 specs if provided.",
    "K-13 acoustic (~3,000 sf, Level 4) found — out of scope for this run. Recommend a full multi-scope review."
  ],
  evidence: [
    { id:"A3.2", desc:"Building section — establishes the typical closed-cell SPF assembly at building scale. Keynote: 'MIN. R-30 CLOSED CELL FOAM-IN-PLACE INSULATION W/ CEMENTITIOUS COVER COAT'", confidence:"high" },
    { id:"A4.0", desc:"Wall sections — typical foam keynote under concrete floor slab with cementitious overcoat. References exterior details A5.3.", confidence:"high" },
    { id:"A4.13", desc:"4\" closed-cell foam under slab, Levels 1–4, trash room/residential conditions. Two overcoat variants noted.", confidence:"high" },
    { id:"A4.14", desc:"Foam at parking/heated plenum condition. References A5.7/3.", confidence:"high" },
    { id:"A4.15", desc:"4\" closed-cell foam at glazed window head/heated plenum. References A5.6/8.", confidence:"high" },
    { id:"A5.1", desc:"Exterior detail close-ups: foam at floor slab with cementitious overcoat against 6\" cold-formed steel framing.", confidence:"high" },
    { id:"A5.3", desc:"Grid of Section Detail close-ups at slab edge. Referenced by wall sections A4.0, A4.1, A4.6.", confidence:"high" },
    { id:"A5.8", desc:"Level 25/roof parapet: under-slab foam AND vertical-wall variant behind EIFS/weather barrier.", confidence:"high" },
  ],
  validation: { recall:"100%", precision:"80%", note:"Caught all foamed levels. One false positive (Level 2) corrected after benchmark comparison with Jack's marked takeoff." }
};

// ── SCOPE KEYWORD CONFIG ───────────────────────────────────────────────────
const SCOPE_PROMPTS = {
  spray_foam: {
    label: "Spray Foam (SPF)",
    keywords: ["spray foam", "SPF", "closed cell", "foamed-in-place", "R-30", "cementitious overcoat", "spray applied", "foam insulation"],
    plan_types: ["RCP", "reflected ceiling plan", "A2.x"],
    subsidiary: "Spray Insulations, Inc."
  },
  k13_acoustic: {
    label: "K-13 Acoustic",
    keywords: ["K-13", "sprayed acoustic", "acoustical", "spray applied acoustical", "noise control", "NRC"],
    plan_types: ["RCP", "A2.x", "ceiling plan"],
    subsidiary: "Spray Insulations, Inc."
  },
  intumescent: {
    label: "Intumescent",
    keywords: ["intumescent", "intumescent paint", "intumescent coating", "fire resistive", "thin film fireproofing"],
    plan_types: ["structural plans", "S-sheets"],
    subsidiary: "Spray Insulations, Inc."
  },
  terrazzo: {
    label: "Terrazzo / Floor Systems",
    keywords: ["terrazzo", "floor leveling", "EXP", "CON", "floor finish", "epoxy terrazzo", "cementitious terrazzo"],
    plan_types: ["floor finish plan", "A2.x", "finish schedule"],
    subsidiary: "Barrier Corp"
  },
  fireproofing: {
    label: "Structural Fireproofing",
    keywords: ["fireproofing", "SFRM", "spray applied fireproofing", "UL design", "hourly rating", "beams", "columns"],
    plan_types: ["structural plans", "S-sheets", "framing plans"],
    subsidiary: "Spray Insulations, Inc."
  },
  waterproofing: {
    label: "Waterproofing",
    keywords: ["waterproofing", "waterproof membrane", "below-grade waterproofing", "plaza waterproofing", "traffic coating"],
    plan_types: ["foundation plan", "plaza plan", "A1.x"],
    subsidiary: "Barrier Corp"
  }
};

// ── SCOPE SELECTOR ─────────────────────────────────────────────────────────
function selectScope(el) {
  document.querySelectorAll('.scope-btn').forEach(b => b.classList.remove('selected'));
  el.classList.add('selected');
  selectedScope = el.dataset.scope;
}

function updateModelBadge() {
  document.getElementById('modelBadge').textContent = document.getElementById('modelSelect').value;
}

// ── FILE UPLOAD ────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const fileInput = document.getElementById('fileInput');
  const uploadZone = document.getElementById('uploadZone');

  fileInput.addEventListener('change', e => {
    if (e.target.files[0]) {
      uploadedFile = e.target.files[0];
      document.getElementById('fileName').textContent = '📄 ' + uploadedFile.name;
      document.getElementById('fileName').style.display = 'block';
      uploadZone.classList.add('has-file');
      document.getElementById('demoNote').style.display = 'none';
    }
  });

  uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('dragover'); });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
  uploadZone.addEventListener('drop', e => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');
    const f = e.dataTransfer.files[0];
    if (f && f.type === 'application/pdf') {
      uploadedFile = f;
      document.getElementById('fileName').textContent = '📄 ' + f.name;
      document.getElementById('fileName').style.display = 'block';
      uploadZone.classList.add('has-file');
      document.getElementById('demoNote').style.display = 'none';
    }
  });

  // Restore saved API key
  const saved = localStorage.getItem('krez_api_key');
  if (saved) document.getElementById('apiKey').value = saved;
});

// ── PROGRESS STEPS ─────────────────────────────────────────────────────────
function setStep(n, status) {
  const el = document.getElementById('step' + n);
  if (!el) return;
  const icons = { waiting:'⏳', active:'<span class="spinner">⟳</span>', done:'✅', error:'❌' };
  el.querySelector('.step-icon').innerHTML = icons[status] || '⏳';
  el.className = status === 'done' ? 'done' : status === 'active' ? 'active' : '';
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ── PDF → BASE64 ───────────────────────────────────────────────────────────
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ── CALL ANTHROPIC API ─────────────────────────────────────────────────────
// Routes through /api/analyze proxy on Vercel; direct to Anthropic on localhost
const USE_PROXY = window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1' && window.location.protocol !== 'file:';

async function callAnthropic(apiKey, model, pdfBase64, scopeConfig, projectName) {
  const scopeLabel = scopeConfig.label;
  const keywords = scopeConfig.keywords.join(', ');
  const planTypes = scopeConfig.plan_types.join(', ');

  const systemPrompt = `You are an expert construction estimator specializing in specialty subcontractor takeoffs. You analyze architectural drawing sets (PDF) to identify scope locations for bidding.

Your task: Find all locations where "${scopeLabel}" scope exists in this drawing set.

Keywords to search for: ${keywords}
Plan types to locate scope on: ${planTypes}

OUTPUT FORMAT — respond with valid JSON only, no prose:
{
  "bid_call": "BID" | "PASS" | "REVIEW",
  "bid_headline": "one sentence summary",
  "bid_detail": "2-3 sentence description of the assembly/condition found",
  "subsidiary": "which company should bid this",
  "total_sf_rough": number or null,
  "total_lf_rough": number or null,
  "locations": [
    {
      "level": "Level X",
      "sheet": "sheet number",
      "location": "plain English description of where",
      "area_sf": number or 0,
      "confidence": "high" | "medium" | "low",
      "flag": "quantity_is_rough" | "manual_check" | "corrected_false_positive" | null,
      "evidence": "which detail/section establishes this"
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
  ],
  "validation": { "recall": "est %", "precision": "est %", "note": "..." }
}

Rules:
- Report scope locations on FLOOR PLANS or REFLECTED CEILING PLANS (not just detail sheets)
- Trace detail references backwards: detail sheet → where it's called out on plans
- If you find scope ONLY in detail sheets but can't land it on a plan, flag it as manual_check
- Square footages are rough estimates only — say so
- Ignore specifications unless they add critical context not in the drawings
- If no scope found, bid_call = "PASS" and locations = []`;

  const userMessage = `Project: ${projectName || 'Unknown'}
Scope requested: ${scopeLabel}

Please analyze the attached drawing set and identify all locations where this scope exists. Follow the detail-reference chain to locate scope on usable floor plans or RCPs.`;

  let result;

  if (USE_PROXY) {
    // On Vercel — route through serverless proxy
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey, model, pdfBase64, systemPrompt, userMessage })
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || `API error ${response.status}`);
    }
    result = await response.json();
  } else {
    // On localhost — call Anthropic directly (requires anthropic-dangerous-direct-browser-access)
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: model,
        max_tokens: 4096,
        system: systemPrompt,
        messages: [{
          role: 'user',
          content: [
            { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64 } },
            { type: 'text', text: userMessage }
          ]
        }]
      })
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error?.message || `API error ${response.status}`);
    }
    result = await response.json();
  }

  const text = result.content[0].text.trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Model returned non-JSON response');
  return JSON.parse(jsonMatch[0]);
}

// ── RENDER RESULTS ─────────────────────────────────────────────────────────
function renderResults(data) {
  // BID CARD
  const bidCard = document.getElementById('bidCard');
  const call = (data.bid_call || 'REVIEW').toUpperCase();
  bidCard.className = 'bid-card ' + (call === 'BID' ? 'bid' : call === 'PASS' ? 'pass' : 'review');
  document.getElementById('bidVerdict').textContent = call === 'REVIEW' ? '?' : call;
  document.getElementById('bidHeadline').textContent = data.bid_headline || '';
  document.getElementById('bidDetail').textContent = data.bid_detail || '';
  document.getElementById('bidSubsidiary').textContent = data.subsidiary || '';
  const totalSF = data.total_sf_rough;
  document.getElementById('bidSF').textContent = totalSF ? (totalSF >= 1000 ? '~' + Math.round(totalSF/1000) + 'K' : '~' + totalSF) : '—';

  // BONUS SCOPE
  const bonus = data.adjacent_scope;
  if (bonus && bonus.found) {
    document.getElementById('bonusBanner').style.display = 'flex';
    document.getElementById('bonusTitle').textContent = '💡 Adjacent scope found: ' + (bonus.product || '');
    document.getElementById('bonusDetail').textContent = bonus.detail || '';
  }

  // LOCATIONS TABLE
  const tbody = document.getElementById('locationsTable');
  tbody.innerHTML = '';
  (data.locations || []).forEach(loc => {
    const sfDisplay = loc.area_sf > 0
      ? `<div class="qty-cell">${loc.area_sf.toLocaleString()} sf</div><div class="qty-note">rough estimate</div>`
      : `<div style="color:#aaa">—</div>`;
    const confClass = 'confidence-' + (loc.confidence || 'medium');
    const confLabel = (loc.confidence || '').toUpperCase();
    let flagHtml = '';
    if (loc.flag === 'quantity_is_rough') flagHtml = '<span class="flag-badge flag-rough">rough qty</span>';
    else if (loc.flag === 'corrected_false_positive') flagHtml = '<span class="flag-badge flag-check">corrected</span>';
    else if (loc.flag === 'manual_check') flagHtml = '<span class="flag-badge flag-check">verify</span>';
    tbody.innerHTML += `<tr>
      <td><strong>${loc.level}</strong></td>
      <td><code style="font-size:12px; background:#f5f5f5; padding:2px 6px; border-radius:4px;">${loc.sheet}</code></td>
      <td>${loc.location}</td>
      <td>${sfDisplay}</td>
      <td><span class="${confClass}">${confLabel}</span></td>
      <td>${flagHtml}</td>
    </tr>`;
  });

  // FLAGS
  const flagsList = document.getElementById('flagsList');
  flagsList.innerHTML = '';
  (data.flags || []).forEach(f => {
    flagsList.innerHTML += `<li><span class="flag-icon">⚠️</span>${f}</li>`;
  });

  // EVIDENCE CHAIN
  const evList = document.getElementById('evidenceList');
  evList.innerHTML = '';
  (data.evidence_chain || []).forEach(ev => {
    evList.innerHTML += `<div style="background:#fafafa; border:1px solid var(--border); border-radius:8px; padding:14px;">
      <div style="font-weight:700; font-size:13px; color:var(--teal); margin-bottom:6px; font-family:monospace;">${ev.id}</div>
      <div style="font-size:12px; color:var(--muted); line-height:1.5;">${ev.desc}</div>
    </div>`;
  });

  // VALIDATION PANEL
  if (data.validation) {
    document.getElementById('accuracyPanel').style.display = 'block';
    document.getElementById('accuracyGrid').innerHTML = `
      <div style="text-align:center; padding:20px; background:#e8f5e9; border-radius:8px;">
        <div style="font-size:32px; font-weight:900; color:var(--green);">${data.validation.recall}</div>
        <div style="font-size:12px; color:#555; margin-top:4px; font-weight:600;">RECALL<br><span style="font-weight:400">(no missed scope)</span></div>
      </div>
      <div style="text-align:center; padding:20px; background:#fff3e0; border-radius:8px;">
        <div style="font-size:32px; font-weight:900; color:#e65100;">${data.validation.precision}</div>
        <div style="font-size:12px; color:#555; margin-top:4px; font-weight:600;">PRECISION<br><span style="font-weight:400">(no false bids)</span></div>
      </div>
      ${data.validation.note ? `<div style="grid-column:1/-1; font-size:12px; color:var(--muted); padding:10px 0;">${data.validation.note}</div>` : ''}
    `;
  }

  document.getElementById('results').style.display = 'block';
  document.getElementById('results').scrollIntoView({ behavior:'smooth', block:'start' });
}

// ── EXPORT CSV ─────────────────────────────────────────────────────────────
let lastData = null;
function exportToCSV() {
  if (!lastData) return;
  const rows = [['Level','Sheet','Location','Area (SF rough)','Confidence','Notes']];
  (lastData.locations || []).forEach(l => {
    rows.push([l.level, l.sheet, l.location, l.area_sf || 0, l.confidence, l.flag || '']);
  });
  const csv = rows.map(r => r.map(c => '"' + String(c).replace(/"/g,'""') + '"').join(',')).join('\n');
  const blob = new Blob([csv], { type:'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (lastData.project || 'takeoff') + '_' + selectedScope + '.csv';
  a.click();
}

// ── MAIN RUN ───────────────────────────────────────────────────────────────
async function runAnalysis() {
  const apiKey = document.getElementById('apiKey').value.trim();
  const model = document.getElementById('modelSelect').value;
  const projectName = document.getElementById('projectName').value.trim();
  const scopeConfig = SCOPE_PROMPTS[selectedScope];

  const runBtn = document.getElementById('runBtn');
  const progressArea = document.getElementById('progressArea');
  const errorBox = document.getElementById('errorBox');
  const resultsEl = document.getElementById('results');

  // Reset
  errorBox.style.display = 'none';
  resultsEl.style.display = 'none';
  document.getElementById('bonusBanner').style.display = 'none';
  document.getElementById('accuracyPanel').style.display = 'none';

  // DEMO MODE — no file, no key
  if (!uploadedFile && !apiKey) {
    progressArea.classList.add('active');
    runBtn.disabled = true;
    runBtn.textContent = '⟳ Analyzing...';
    for (let i = 1; i <= 6; i++) {
      setStep(i, 'active');
      await sleep(500);
      setStep(i, 'done');
    }
    await sleep(300);
    progressArea.classList.remove('active');
    runBtn.disabled = false;
    runBtn.textContent = '🚀 Run Takeoff Analysis';
    lastData = { ...DEMO_DATA, evidence_chain: DEMO_DATA.evidence };
    renderResults(lastData);
    return;
  }

  // VALIDATION
  if (!uploadedFile) { showError('Please upload a PDF drawing set first.'); return; }
  if (!apiKey) { showError('Please enter your Anthropic API key.'); return; }

  // Save key
  localStorage.setItem('krez_api_key', apiKey);

  runBtn.disabled = true;
  runBtn.textContent = '⟳ Analyzing...';
  progressArea.classList.add('active');
  for (let i = 1; i <= 6; i++) setStep(i, 'waiting');

  try {
    setStep(1, 'active');
    const pdfBase64 = await fileToBase64(uploadedFile);
    setStep(1, 'done');

    setStep(2, 'active');
    await sleep(200);
    setStep(2, 'active'); // stays active during API call

    // Real API call — steps 2-6 happen inside the model
    const simulateSteps = async () => {
      await sleep(3000); setStep(2, 'done'); setStep(3, 'active');
      await sleep(4000); setStep(3, 'done'); setStep(4, 'active');
      await sleep(4000); setStep(4, 'done'); setStep(5, 'active');
      await sleep(3000); setStep(5, 'done'); setStep(6, 'active');
    };

    const [data] = await Promise.all([
      callAnthropic(apiKey, model, pdfBase64, scopeConfig, projectName || uploadedFile.name),
      simulateSteps()
    ]);

    setStep(6, 'done');
    await sleep(400);
    progressArea.classList.remove('active');

    lastData = data;
    renderResults(data);

  } catch (err) {
    for (let i = 1; i <= 6; i++) setStep(i, 'waiting');
    progressArea.classList.remove('active');
    showError('Error: ' + err.message);
  } finally {
    runBtn.disabled = false;
    runBtn.textContent = '🚀 Run Takeoff Analysis';
  }
}

function showError(msg) {
  const box = document.getElementById('errorBox');
  box.textContent = msg;
  box.style.display = 'block';
}
