# DawaSaathi — Master Pitch Deck (Buildathon HealthTech PS-2)

> **10-slide Finale Deck + 5-Minute Live Demo Script + Rapid-Fire Jury Q&A**
> Live App: https://dawasaathi-ps2.vercel.app/
> GitHub: https://github.com/JoshDilipkumarPatel/dawasaathi-ps2

---

## Slide 1 — Title
# DawaSaathi
**Prescription safety net for Indian families.**

- Reads prescriptions, strips, and lab reports into a verified safety check, Hindi voice schedule, and encrypted caregiver alert.
- **Track:** Buildathon 1.0 Finale · **PS-2 (HealthTech)**

> **Speaker notes (15s):** "We're building DawaSaathi — a prescription safety net that turns photos of Indian prescriptions, medicine strips, and lab reports into a verified safety check, a Hindi voice schedule, and an encrypted alert for family caregivers."

---

## Slide 2 — The Problem (Real Story)
### Same salts, different brands, silent overdose.

- A 72-year-old patient in Indore sees **3 doctors** across **3 clinics**, buys at **3 pharmacies**, reads only **Hindi**, and his son lives in **Pune**.
- *Dolo 650* (`650 mg × 4/day = 2,600 mg`) + *Crocin 500* (`500 mg × 3/day = 1,500 mg`) = **4,100 mg/day Paracetamol** — silently above the **4,000 mg** adult liver limit.
- *Clopilet 75* (clot preventer) + *Omez 20* (acidity) reduces heart protection without anyone noticing.

> **Speaker notes (30s):** "In India, patients carry paper prescriptions from multiple specialists. Brands hide the active salt: Dolo 650 plus Crocin 500 quietly pushes Paracetamol past 4,000 mg/day, and Clopilet plus Omez weakens clot protection."

---

## Slide 3 — The Solution
### Scan → Verify Crop → Safety Alerts → Hindi Voice & Caregiver Sync

1. **Capture:** Upload 1–4 prescriptions, lab reports, or snap a strip with the live camera.
2. **Verify (Zero Silent Guessing):** Check each medicine against its cropped source image.
3. **Screen:** Detect duplicate salts, 24h daily limits, drug–drug interactions, allergies, and report mismatches.
4. **Take Safely:** Morning/Afternoon/Evening/Night IST schedule with strip thumbnails, ±1 hr lock, and Hindi voice.

> **Speaker notes (25s):** "DawaSaathi bridges four steps in under two minutes: scan pages or strips, verify uncertain crops manually, run deterministic salt-level checks, and read the daily schedule aloud in Hindi."

---

## Slide 4 — Core Insight: Why Not Just Ask ChatGPT?
### "I'm not sure" is a feature. A confident wrong answer is a bug.

- **LLMs guess** sloppy handwriting and hallucinate `500 mg` vs `650 mg`.
- **DawaSaathi refuses silent picks:**
  - Uncertain OCR lines show the **cropped image** + raw text for human confirmation.
  - `28,453` single-source catalog entries require explicit **pack verification**.
  - When a lab report conflicts with a prescription, DawaSaathi **never prescribes** — it tells the patient to talk to their doctor with both documents.

> **Speaker notes (30s):** "Chatbots invent answers on messy handwriting. DawaSaathi never puts an unverified medicine into the schedule—every uncertain crop demands confirmation, and report mismatches tell the patient to consult their doctor instead of giving medical advice."

---

## Slide 5 — Live Product Demo (5-Minute Script)
### Running live on `http://127.0.0.1:5194/`

1. **Patient Sign-in (30s):** Enter Name, Age, Sex, Kidney/Liver/Pregnancy flags, and Family Doctor (`* Family doctor` one-tap call).
2. **Safety Report & Doctor Overrides (60s):** Show 3 flagged risks (`4,100 mg` Paracetamol, duplicate salt, Clopilet–Omeprazole), country-aware links (`CDSCO`, `TGA`, `MHRA`, `FDA`), and **Doctor approved — add to schedule**.
3. **OCR + Handwriting Retry + Strip Camera (90s):** Run 3-photo OCR, retry handwritten *Crocin 500* with on-device PaddleOCR, and snap a strip via camera (Capture → Retake → Proceed).
4. **Hindi Schedule & Caregiver Alert (90s):** Show medicine strip thumbnails, ±1 hr early-taken lock, gender-matched Hindi voice (`हिंदी में सुनें`), and mark a dose **Missed** to trigger the live Caregiver view.

> **Speaker notes:** Keep browser open to `http://127.0.0.1:5194/` (or `cloudflared` HTTPS link) with a second tab ready for the `#care/...` caregiver link.

---

## Slide 6 — Clinical & Patient-Specific Depth
### Tailored to the patient's body, reports, and doctors.

- **29,249 Indian product records:** `43` curated + `753` cross-checked + `28,453` single-source packs + Indian generic salt search (`searchGenericSalts`).
- **Patient checks:** Age (`<18` / `60+` / `65+`), Kidney, Liver, Pregnancy, Drug Allergies (`Penicillin`, `Sulfa`, `NSAIDs`), Asthma/Ulcer/Hyperkalemia.
- **Auto-extracted lab reports:** Detects `Fatty liver`, `Creatinine / Dialysis`, `Antenatal` conditions automatically and populates callable hospital/doctor contacts.

> **Speaker notes (25s):** "Checks adapt immediately to age, pregnancy, allergies, and uploaded lab reports—even extracting liver, kidney, and pregnancy flags automatically when no checkboxes were clicked."

---

## Slide 7 — Built for Bharat: Offline-First & Zero-Knowledge Sharing
### Privacy by design + low-bandwidth resilience.

![DawaSaathi Architecture](architecture.svg)

- **On-device AI:** Tesseract.js OCR, PaddleOCR ONNX (`english.onnx`), and Piper Hindi male/female voice (`hi.onnx` / `hi-female.onnx`) run inside the browser (`sw.js` PWA cache).
- **Zero-knowledge Caregiver relay:** `stripPhotos()` drops images locally, WebCrypto **AES-GCM** encrypts the JSON (`<= 180 KB`), and the decryption `#key` stays in the URL fragment — the Node server only stores 24h ciphertext with instant revocation.

> **Speaker notes (30s):** "Photos never leave the patient's phone. Caregiver sharing strips photos, encrypts the schedule in the browser with AES-GCM, and keeps the key inside the URL hash so the relay server cannot read patient data."

---

## Slide 8 — Engineering Rigor & Verification
### Tested end-to-end, hardened at trust boundaries.

- **Automated Verification:** `45/45` unit tests (`ocr`, `safety`, `model`, `server`, `voice`, `vision`, `single`, `extended`) + `tsc --noEmit && vite build` + **2 Playwright browser suites** (`320px–1366px`, camera, alarms, Hindi audio, caregiver revocation).
- **Security & Edge Cases:**
  - SSRF protection (`isSafePublicUrl()`, `redirect: 'error'`, bounded stream reads) on medical & clinic lookups.
  - Chunk-safe UTF-8 body parsing for Devanagari payloads & SHA-256 writer-token revocation.
  - IST midnight rollover (`archiveDay`, 30-day adherence history) & JSON backup/restore.

> **Speaker notes (25s):** "This isn't a mock UI: 45 unit tests and two Playwright suites exercise real OCR, neural Hindi audio, responsive 320px layouts, SSRF redirect blocking, and AES-GCM caregiver revocation."

---

## Slide 9 — Honest Scope & Current Limitations
### Clear boundaries build clinical trust.

- **Supported today:** Fixed daily adult oral tablets & capsules (`1×–4×/day`, half-tablets, food timing, finite course end-dates).
- **Out of scope by design:** Pediatric dosing, liquids/syrups, injections, and variable PRN ("as needed") schedules.
- **Real-world gaps:** Not clinically validated; real handwritten prescriptions vary widely and require the built-in human crop check; external OpenFDA/DuckDuckGo/Vision endpoints require live network (verified in tests via mocks).

> **Speaker notes (20s):** "We're explicit about what doesn't work yet: no pediatric, liquid, or PRN dosing, and it's a screening aid that requires human verification on handwriting rather than a medical device."

---

## Slide 10 — Adoption Path & What's Next
### Start with families, scale through clinics & pharmacies.

- **Initial users (Bottom-up):** Adult children setting up prescriptions for elderly parents managing chronic conditions.
- **Distribution wedge:** Local diagnostic labs & pharmacies attaching a 1-tap QR / Caregiver setup to reports and medicine bags.
- **Next milestones:**
  1. 24/7 cloud Node deployment (`HOST=0.0.0.0`, HTTPS) + clinician usability validation.
  2. Regional Indian voice models beyond Hindi (Marathi, Tamil, Bengali, Telugu).
  3. ABDM / Health Locker record export.

> **Speaker notes (20s):** "Our wedge is simple: adult children managing parents' chronic prescriptions today, expanding with pharmacies and diagnostic labs tomorrow. Thank you — happy to take questions."

---

## Rapid-Fire Q&A Crib Sheet (1–2 Sentence Answers)

1. **"Why not just send the prescription photo to GPT/Gemini?"**
   > Generic LLMs hallucinate illegible strengths and miss salt overlaps across separate prescriptions; DawaSaathi pairs on-device OCR with deterministic salt/limit math and blocks any uncertain medicine until a human verifies the cropped image.
2. **"What if OCR reads the wrong medicine or strength?"**
   > Every OCR row stays blocked behind a mandatory checkbox showing the exact cropped image, and all 28,453 single-source matches require explicit pack confirmation before entering the schedule.
3. **"Does this give medical advice?"**
   > No—it surfaces documented screening risks with regulator links (CDSCO, TGA, MHRA, FDA), keeps flagged meds out of the active schedule unless doctor-approved, and tells users to talk to their doctor whenever reports and prescriptions don't align.
4. **"How do you keep patient health data private?"**
   > Photos and IndexedDB data stay on the patient's device; caregiver links strip images and encrypt only the schedule/log in-browser with AES-GCM, keeping the decryption key in the URL `#fragment`.
5. **"What if the elderly patient forgets the medicine name?"**
   > Each dose in the daily schedule and alarm modal shows the cropped strip/prescription photo thumbnail alongside the bilingual name, plus a one-tap Hindi neural voice read-out.
