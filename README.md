# DawaSaathi — Bilingual Prescription & Medication Safety Companion

Offline-first Hindi & English prescription reader, Indian brand-to-salt safety checker, IST dose scheduler, and zero-knowledge caregiver relay for **Buildathon HealthTech PS-2**. Built so elderly patients and families can scan printed or handwritten prescriptions on-device, catch duplicate salts, daily-limit overdoses, and drug–condition conflicts before taking a pill, and hear their daily schedule in neural Hindi speech.

![DawaSaathi Architecture](docs/architecture.svg)

> **Live Web App**: [dawasaathi-ps2.vercel.app](https://dawasaathi-ps2.vercel.app/) *(client-side OCR, safety rules, schedule & Hindi voice run 100% in-browser; `/api/*` caregiver sync & external lookups require the Node backend `server/start.mjs`)*
>
> **Pitch Deck**: [Interactive HTML Deck (16:9)](https://joshdilipkumarpatel.github.io/dawasaathi-ps2/pitch-deck.html) · [`docs/pitch-deck.md`](docs/pitch-deck.md)
>
> **Interactive Architecture & 3D Codebase Atlas (Live)**: [Interactive Architecture Diagram](https://joshdilipkumarpatel.github.io/dawasaathi-ps2/) · [3D Atlas & Radial Dependency Map](https://joshdilipkumarpatel.github.io/dawasaathi-ps2/atlas.html)

## Key Engineering Highlights

- **On-Device Dual-Engine OCR & Never-Guess Verification ([`src/ocr.ts`](src/ocr.ts), [`src/handwriting.ts`](src/handwriting.ts), [`src/Review.tsx`](src/Review.tsx))**: Runs Tesseract.js (`public/ocr/`), on-device PaddleOCR ONNX (`public/handwriting/english.onnx`), and optional consent-gated Vision AI ([`server/vision.mjs`](server/vision.mjs)). Uncertain rows surface the exact source line crop and transcript for human confirmation before scheduling.
- **3-Tier Indian Brand → Salt Catalog ([`src/catalog.ts`](src/catalog.ts), [`src/extended.ts`](src/extended.ts), [`src/single.ts`](src/single.ts))**: Resolves Indian brands to generic salts across 43 curated products, 753 cross-checked brands (`data/brands.json`), and 28,453 single-source entries (`public/data/single.json`) plus generic salt search ([`src/generic.ts`](src/generic.ts)) and live-camera strip matching ([`src/Strip.tsx`](src/Strip.tsx)).
- **Deterministic Clinical Safety & Lab Alignment ([`src/safety.ts`](src/safety.ts))**: Checks duplicate salts, 24-hour cumulative dose limits (e.g. paracetamol > 4,000 mg), drug–drug interactions, drug allergies, age/kidney/liver/pregnancy rules, auto-extracted lab report conditions (`analyzeReport(..., true)`), country-localized regulatory references (CDSCO / TGA / MHRA / FDA), doctor-approved alert overrides, and neutral doctor-consultation alignment notices.
- **IST ±1 hr Schedule & Gender-Matched Hindi Voice ([`src/model.ts`](src/model.ts), [`src/voice.ts`](src/voice.ts), [`src/main.tsx`](src/main.tsx))**: Generates Morning/Afternoon/Evening/Night IST schedules with ±1 hr early-dose safety locks, 30-min/due alarms, medicine strip thumbnails, and offline Piper neural Hindi speech (`hi.onnx` / `hi-female.onnx`).
- **Zero-Knowledge AES-GCM Caregiver Sync ([`src/share.ts`](src/share.ts), [`server/start.mjs`](server/start.mjs))**: Encrypts medication state in-browser with AES-GCM (photos stripped locally via `stripPhotos()`, decryption key kept in the URL `#fragment`) and polls every 4s for live missed-dose alerts.

## PS-2 Must-Haves & Stretch Goals

| Requirement | Status | Implementation & Verification | Primary Modules |
| :--- | :--- | :--- | :--- |
| **2–4 prescriptions (printed + handwritten)** | Done | Upload 1–4 pages or live camera capture; Tesseract.js + ONNX handwriting + optional Vision AI | [`src/ocr.ts`](src/ocr.ts), [`src/handwriting.ts`](src/handwriting.ts), [`src/Review.tsx`](src/Review.tsx) |
| **Indian brand → salt & duplicate detection** | Done | 43 curated + 753 cross-checked + 28,453 single-source entries + generic salt lookup | [`src/catalog.ts`](src/catalog.ts), [`src/extended.ts`](src/extended.ts), [`src/single.ts`](src/single.ts) |
| **Interactions & daily dose limits** | Done | Cumulative mg checks, interactions, bilingual plain-language warnings & local regulatory links | [`src/safety.ts`](src/safety.ts), [`SOURCES.md`](SOURCES.md) |
| **Never guess on uncertain OCR** | Done | Crops each parsed line for human verification; single-source matches require pack confirmation | [`src/Review.tsx`](src/Review.tsx), [`src/verification.ts`](src/verification.ts) |
| **Bilingual IST schedule + Hindi voice** | Done | 4 IST slots, ±1 hr safety lock, 30-min/due alarms, strip thumbnails, Piper neural Hindi TTS | [`src/model.ts`](src/model.ts), [`src/voice.ts`](src/voice.ts) |
| **Stretch — Caregiver view** | Done | AES-GCM encrypted read-only `#care/<id>/<key>` link polling every 4s (`<= 180 KB` ciphertext) | [`src/share.ts`](src/share.ts), [`src/Caregiver.tsx`](src/Caregiver.tsx), [`src/useSharing.ts`](src/useSharing.ts) |
| **Stretch — Patient-specific checks** | Done | Age, kidney/liver/pregnancy flags, allergies, lab condition extraction, doctor alert overrides | [`src/safety.ts`](src/safety.ts), [`src/ProfileFields.tsx`](src/ProfileFields.tsx) |
| **Stretch — Pill strip photo & doctor directory** | Done | Live camera capture (Retake / Proceed), strip matching, callable Family & added doctors | [`src/Strip.tsx`](src/Strip.tsx), [`src/photos.tsx`](src/photos.tsx), [`src/main.tsx`](src/main.tsx) |

## Repository Structure

```text
├── data/                # Curated & cross-checked Indian brand catalog (brands.json)
├── docs/                # GitHub Pages site, interactive architecture, 3D atlas & pitch deck
│   ├── index.html       # Live Interactive Architecture Diagram (Archify)
│   ├── atlas.html       # Live 3D Codebase Atlas & Radial Dependency Map
│   ├── pitch-deck.html  # 10-slide interactive 16:9 HTML pitch deck (press N for notes)
│   ├── pitch-deck.md    # Markdown pitch deck & speaker notes
│   ├── architecture.svg # Static architecture diagram embedded in README.md
│   └── .nojekyll        # GitHub Pages static serving marker
├── public/              # Static PWA assets, ONNX models (handwriting/), OCR wasm, samples
├── scripts/             # Catalog builders (build_brand_index.py, build_single.py) & sample generator
├── server/              # Zero-dependency Node server: AES-GCM relay, SSRF-guarded lookups, Vision proxy
│   ├── start.mjs        # HTTP server, /api/share relay, static serving
│   ├── lookup.mjs       # SSRF-guarded external brand & hospital phone lookup
│   └── vision.mjs       # Opt-in OpenAI-compatible Vision OCR proxy
├── src/                 # React 19 + TypeScript client application (OCR, safety, IST schedule, TTS)
├── tests/               # 45 unit/integration tests (npm test) + Playwright E2E (browser.py, review_browser.py)
├── DATA.md              # Catalog provenance, licensing & dataset scope
├── SOURCES.md           # Clinical rules, daily limits & country-specific regulatory references
└── Start DawaSaathi.cmd # One-click Windows launcher
```

## Quickstart & Verification

### Run Locally (No Cloud Keys Required)

Double-click **[`Start DawaSaathi.cmd`](Start%20DawaSaathi.cmd)** on Windows and open `http://127.0.0.1:5194/`, or run:

```bash
npm ci
npm run build
npm start
```

For live development, run `npm run dev` alongside `npm start`.

### Run Test Suites

```bash
# Unit & server integration suite (45/45 tests)
npm test

# Production Vite build check
npm run build

# End-to-end Playwright browser suites (requires Python Playwright + Chrome)
python tests/browser.py
python tests/review_browser.py
```

### Optional Cloud Vision Setup

Default OCR runs 100% locally in-browser. To enable the optional cloud vision fallback, copy `.env.example` to `.env`, set `VISION_API_KEY`, `VISION_MODEL`, and `VISION_BASE_URL` on the server, and restart. Only an explicitly user-checked request sends an image to the configured provider.

## Five-Minute Walkthrough

1. **Overview & Patient Profile:** Opens a synthetic 3-clinic, 9-medicine case (or onboard a new patient with Family Doctor details). Open **View report** to inspect salt breakdowns, country-specific references, and printable PDF output.
2. **Add Prescriptions / Lab Reports:** Try **Try 3 sample photos → Read prescriptions** (real OCR on `public/samples/rx1.png`–`rx3.png`). Compare crops, inspect **Read handwriting** (`english.onnx`), verify uncertain rows, or upload a lab report for automatic condition extraction.
3. **Catalog & Strip Check:** Search brands (`Dolo 650`, `Janumet 50/500`, `Combiflam`) or generic salts in **Prescriptions → Look up a brand**, or test **Check strip → Try sample strip** / live camera capture.
4. **Bilingual Schedule & Hindi Voice:** Switch to **Schedule** and tap **हिंदी में सुनें** for neural Hindi speech. Test the ±1 hr early-dose safety lock and doctor-approved alert overrides.
5. **Caregiver Relay:** Open **Caregiver → Create private link → Open**, then mark a dose **Missed** in the patient Schedule to watch live 4-second encrypted polling.

## Clinical, Privacy & Deployment Boundaries

- **Synthetic Demo Data:** Included sample cases, images, and dose logs are fictional. This prototype has not been clinically validated.
- **Clinical Scope:** Covers selected adult oral tablets/capsules on fixed daily schedules in IST. Does not cover liquids, injections, pediatrics, variable PRN dosing, or clinical prescribing decisions. A clear screen does not guarantee safety — always consult a doctor or pharmacist. See [`SOURCES.md`](SOURCES.md) and [`DATA.md`](DATA.md).
- **Local Storage & Encryption:** Confirmed state and resized photos stay in browser IndexedDB (unencrypted on the local profile). Opt-in caregiver sharing encrypts state (excluding photos) with AES-GCM in-browser, keeps the key in the URL `#fragment`, and stores ciphertext in server memory for up to 24 hours.
