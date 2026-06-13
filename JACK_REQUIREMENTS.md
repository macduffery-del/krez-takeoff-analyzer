# Jack & Joe — Takeoff Tool Requirements
## From Pilot 2 meeting transcript — June 12, 2026

---

## What Jack Validated ✅
- Dashboard output looks right — correct scope, correct areas
- Green = spray foam, Pink = K-13 → "100% the right scopes, the right areas"
- Detail→plan tracing approach is correct ("keys to the kingdom")
- 85% accuracy is still a massive win — replaces hours of manual work
- Joe (foam expert) confirmed: this is the right direction

---

## What They Want Built — Priority Order

### 1. Full Detail Chain / Evidence Tree (Jack's #1 ask)
**The "chain of command" — this is the killer feature.**

Jack wants a complete traceable chain for every foam location:
- Detail A5.1, Detail 4 → referenced on Detail A4.2, Detail 6 → referenced on Plan A3
- If a detail has foam but is NOT referenced anywhere on the plans → flag it as unverified
- Format: spreadsheet/table showing the full chain so estimators can manually verify any location
- "Keys to the kingdom" — this is what they can't easily do manually

### 2. Foam Type Discrimination (Critical for accuracy)
**Not all foam is Krez's scope. Must distinguish:**

**IN SCOPE ("big rig foam"):**
- Full walls, full ceilings — large area applications
- "Foam in place" / "spray foam" — sprayed, not rigid
- K-13 (always in scope — very specific product name)
- Between heated/conditioned and unconditioned spaces
- Under elevated slabs, at wall assemblies

**OUT OF SCOPE — explicitly exclude:**
- Gap fill — small amounts around windows, doors, penetrations, frames
- Rigid foam / rigid insulation — they DON'T do rigid
- Geofoam — not their scope
- Roof penetration foam — usually gap fill
- Sauna foam, specialty small applications
- Non-heated areas where insulation makes no sense (parking garages, etc.)

**Key rule:** Context matters. Foam in a heated lobby wall = yes. Foam filling a window frame = no.

### 3. Wall Foam Quantity Method (Joe's technical input)
**How they actually calculate wall foam SF:**

Step 1: Find wall foam locations on floor plan (overhead view)
Step 2: Measure lineal footage of foam walls on plan
Step 3: Multiply by floor-to-floor height = gross wall SF
Step 4: Find elevation plans for same building face
Step 5: Take off window/door square footage from elevation
Step 6: Subtract windows from gross wall SF = NET foam SF

**The tool needs to:**
- Identify wall foam vs. ceiling/under-slab foam separately
- Cross-reference elevation plans to find window areas
- Output: lineal footage × height − window deductions = net SF per wall

### 4. Multiple Test Jobs / Answer Keys
Jack will provide additional drawing sets with known scopes ("answer keys") for testing:
- Amberley School (mentioned on call — good typical school example)
- NCH (already uploaded to the site)
- 1-2 more jobs TBD
- Need to verify tool against these before going live

### 5. Highlighted Floor Plan Output (Phase 2)
- Color-coded overlay on actual floor plan pages
- Green = spray foam zones, Pink = K-13 zones
- One clean PDF output, not just a data table
- "Connect the two things" — dashboard data + visual markup

### 6. Multi-Scope in One Run
- Don't just run spray foam — run all applicable Krez scopes at once
- Spray foam + K-13 + floor work (Terrazzo/Barrier Corp) in single analysis
- Output organized by scope/subsidiary

---

## What's Off the Table (for now)
- **Fireproofing** — too complex. Requires reading structural members, scaling, UL tables. Jack tried with Opus — couldn't get member lengths. Not feasible yet.
- Pixel-level measurement / scale takeoff — not reliable enough yet

---

## Sharing / Access
- Jack wants to share the tool URL with his team to start testing
- Need clean shareable link (Vercel URL works once API key is baked in)
- Jack uploading additional test jobs to the same location as 1022 W. Jackson

---

## Key Insight from Joe (foam expert)
Foam reasoning rule: **"You only put it between hot and cold."**
- Conditioned vs. unconditioned space boundary = foam is likely there
- Non-heated parking garage = foam makes no sense → skip or flag
- This thermal logic can be built into the system prompt as a reasoning heuristic

---

## Build Priority
1. Detail chain table (evidence tree) — Jack's #1
2. Foam type discrimination (gap fill vs big rig) — accuracy
3. Wall foam + elevation plan cross-reference — quantity method
4. Highlighted floor plan PDF output — Phase 2
5. Multi-scope single run — Phase 3
