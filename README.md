# DawaSaathi

A local Hindi and English prescription review prototype for Buildathon HealthTech PS-2. The included case, images and dose history are fictional. Use synthetic data for demonstrations. This prototype has not been clinically validated.

## Architecture

> **Interactive Architecture & 3D Codebase Atlas (Live)**: [Interactive Architecture Diagram](https://joshdilipkumarpatel.github.io/dawasaathi-ps2/) · [3D Atlas & Radial Dependency Map](https://joshdilipkumarpatel.github.io/dawasaathi-ps2/atlas.html) · [Pitch Deck](https://joshdilipkumarpatel.github.io/dawasaathi-ps2/pitch-deck.html)

![DawaSaathi Architecture](docs/architecture.svg)

- **Interactive diagram:** [docs/architecture.html](docs/architecture.html) (click components for source responsibilities, live flow toggle, zoom, and light/dark themes).
- **Live deployment:** https://dawasaathi-ps2.vercel.app/ *(note: `/api/*` caregiver relay & external lookups require the Node backend `server/start.mjs`; on-device OCR, safety checks, schedule, and Hindi voice run 100% client-side).*

All OCR, clinical salt/limit/allergy checks, IST scheduling, and Hindi neural voice synthesis run locally in the browser; only stripped AES-GCM ciphertext (`<= 180 KB`, decryption key in URL `#fragment`) or opt-in SSRF-guarded lookups touch the Node server.

## PS-2 Must-Haves & Stretch Goals

- [x] **2–4 prescriptions (printed + handwritten):** Upload 1–4 pages or capture via live camera; read with Tesseract.js, on-device PaddleOCR handwriting, or optional consent-gated Vision AI.
- [x] **Indian brand → salt mapping & duplicate salts:** Curated index + `brands.json` (753 brands) + `single.json` (28,453 entries) + generic salt search across prescriptions.
- [x] **Drug interactions & daily dose limits:** Severity-tagged plain-language warnings in English and Hindi with country-specific regulatory references (CDSCO / TGA / MHRA / FDA).
- [x] **Never guess:** Uncertain OCR rows display the source line crop and transcript for human verification before scheduling; single-source matches require pack confirmation.
- [x] **Bilingual schedule + Hindi voice:** Morning/Afternoon/Evening/Night IST schedule with ±1 hr safety lock, 30-min/due alarms, medicine strip thumbnails, and gender-matched neural Hindi speech.
- [x] **Stretch — Caregiver view:** AES-GCM encrypted read-only link (`#care/<id>/<key>`) polling every 4s with live missed-dose alerts (photos stripped locally via `stripPhotos()`).
- [x] **Stretch — Patient-specific checks:** Age, kidney/liver conditions, pregnancy, drug allergies, auto-extracted lab report conditions, doctor-approved alert overrides, and neutral doctor-consultation alignment notices.
- [x] **Stretch — Pill photo check & doctor directory:** Photograph a medicine strip (live camera capture/retake/proceed) to match or schedule with visual thumbnails, plus Family Doctor (`* Family doctor`) & `Add a doctor` callable directory.

## What works and what doesn't

- **Works:** End-to-end offline-first OCR, manual/catalog/generic lookup, clinical safety rules, ±1 hr schedule alarms, Hindi TTS (`hi.onnx` / `hi-female.onnx`), lab report condition extraction, encrypted caregiver sync, and JSON backup/restore (`45/45` unit tests + `browser.py` + `review_browser.py`).
- **Known limits:** Clinical rules cover selected adult oral tablets/capsules only (not liquids, injections, pediatrics, or variable PRN doses); real-world handwriting still requires human crop review; live external OpenFDA/DuckDuckGo/Vision APIs depend on network/credentials (tested locally via mocks).

## Run it

Double-click **Start DawaSaathi.cmd** on Windows and open [DawaSaathi](http://127.0.0.1:5194/). The launcher uses the existing build when present. Keep its window open while you use the app. It needs Node.js. Development and tests were run with Node 26 and Chrome.

For a fresh checkout, run the following in the project directory. The first install needs network access. The default app needs no cloud account, API key or paid service.

```sh
npm ci
npm run build
npm start
```

Use `npm run dev` for live editing. The Node server serves the front end and caregiver APIs. Opening index.html directly will not work. Set PORT to use another port. Browser data is specific to the address, port and browser profile.

## Five-minute walkthrough

1. **Overview** opens a fictional case with three clinics, nine medicines and three safety findings. Open **View report** to see why the flags appeared, inspect the ingredients per dose and follow the source links. Print the report or save a PDF from the browser.
2. **Add prescriptions → Try 3 sample photos → Read prescriptions** performs real OCR on two printed pages and one handwriting-style page. Sample files are in [public/samples](public/samples). The demo does not use the prefilled medication list to populate OCR fields. Try **Read handwriting** on a crop to compare a second, on-device model. Select one complete line by dragging over the image or moving the two sliders. Accepting a draft still requires verification.
3. Compare the crop with each field. Confirm brand, form, all strengths, quantity per dose, times, meals and last day of treatment. The clock times produced from shorthand are editable suggestions. Use **Add missed line** to recover omitted text. Only remove unrelated rows. Review the entire page before checking it off. Saving a new set replaces the previous set and log. **Reset demo** restores the prefilled example.
4. **Prescriptions → Look up a brand** searches the local catalog. Search for Dolo 650, Janumet 50/500 or Combiflam to inspect the salt breakdown. New brand entries can be transcribed from a pharmacist-verified label. A single-source suggestion needs separate confirmation. Unknown entries are never silently substituted.
5. **Schedule** gives the bilingual list. Tap **हिंदी में सुनें** for Hindi speech. The language switch changes the rest of the interface. Flagged drugs are listed separately for professional review and excluded from actionable tracking. This does not mean a medicine was discontinued. Check with a clinician before changing any treatment.
6. **Caregiver → Create private link → Open** starts a read-only view. Leave it open and mark an afternoon dose **Missed** in the patient's Schedule. The caregiver view polls every four seconds. Undo the dose event or revoke the link to demonstrate the change. A localhost link works only on this computer.
7. Use the avatar to adjust age and kidney, liver or pregnancy information. Flags update immediately. **Check strip → Try sample strip** compares the printed product name and strength against the list. Review the label before confirming the match.

## Catalog scope

The catalog has 43 curated products, 753 additional suggestions cross-checked against two datasets, and 28,453 single-source suggestions that require checking the pack. These are search entries for Indian brands and strengths. Coverage of the Indian market is incomplete. The set of clinical rules is much smaller. See [data provenance](DATA.md) and [rule references](SOURCES.md).

## What the checks cover

- Fixed daily oral tablets and capsules for adults. The schedule follows confirmed times in Indian Standard Time. The log resets at midnight IST. Set the final treatment date for short courses. Entries with a blank last date repeat daily. Some duration notations trigger a required date, but the reader can miss them.
- The app checks for shared ingredients across brands, adds compatible mass units and applies selected daily thresholds, interactions and condition-specific warnings. The sample produces a duplicate paracetamol warning, an above-limit total and a clopidogrel–omeprazole warning. [Safety references and coverage](SOURCES.md) and [catalog data and licensing](DATA.md) describe the underlying evidence.
- Coverage is incomplete. A clear screen does not establish safety. The app does not determine correct doses, timing intervals, renal adjustments, allergies, treatment duration, variable schedules, rescue doses, liquids, injections or pediatric treatment. Do not force an unsupported prescription into a daily pattern.
- Handwriting, decimals, suffixes and combinations are particularly error-prone. Both on-device readers target Latin-script medicine labels. The sample uses a handwriting font. It does not measure real-world clinical accuracy. All OCR fields require human review. Refer unreadable or conflicting information to a pharmacist or prescriber.
- Strip recognition accepts a limited set of unambiguous curated brand labels with strength on the same line. It cannot establish authenticity, pill identity, expiry or contents.

## Privacy and deployment boundaries

Photos are resized locally and kept with confirmed data in this browser's IndexedDB. This storage is not encrypted by the app and is available to someone using the same browser profile. Use **Reset demo** to replace the saved case. When no link or cloud reader is selected, the app does not send prescription contents to a remote service.

Sharing is opt-in. The browser encrypts the name, medication data, alerts and daily log with AES-GCM. Photos are excluded. The read key is in the URL fragment. Anyone with the link can read the information. The server stores the ciphertext in memory for up to 24 hours. A restart can interrupt sharing. The patient's browser must be connected to sync changes. Alerts appear in an open caregiver view. There are no background push, SMS or WhatsApp messages.

For a cross-device demonstration use a single Node server behind HTTPS with the original Host header and a stable origin. Bind HOST only to the intended interface. This project ships with loopback access and has no public deployment. Clinical deployment would require independent validation, access controls, consent handling, retention rules and operational safeguards.

## Optional cloud reading

The default readers are local. To enable an optional compatible vision endpoint, copy `.env.example` to `.env`, set VISION_API_KEY, VISION_MODEL and VISION_BASE_URL on the server, and restart. The model must accept image data URLs and JSON responses on the chat completions endpoint. Only an explicitly checked option sends the full image to the displayed provider. The provider might retain data or incur charges. Do not enable it for identifiable health information or on an unprotected public endpoint. The adapter is covered by a mock test. It was not tested with live credentials.

## Tests and code map

```sh
npm test
npm run build
python tests/browser.py
```

The browser test additionally needs Python Playwright and Google Chrome. It creates a separate loopback server and isolated browser contexts, exercises both readers, checks the caregiver view, prints the report and schedule, and checks Hindi and English layouts from 320 to 1366 pixels. Results go to the ignored test-results directory. The sample images can be regenerated with `python scripts/sample_photos.py`.

- [OCR and parsing](src/ocr.ts), [second reader](src/handwriting.ts), [confirmation flow](src/Review.tsx)
- [Clinical checks](src/safety.ts), [schedule and synthetic example](src/model.ts), [Hindi read-out](src/voice.ts)
- [Browser encryption](src/share.ts), [local server](server/start.mjs), [optional vision](server/vision.mjs)

The project uses React, TypeScript, Vite, Lucide, Fontsource, Tesseract.js, [PaddleOCR and ONNX Runtime](public/handwriting/NOTICE.txt), [Piper Hindi voices (`hi_IN-rohan-medium`, `hi_IN-priyamvada-medium`)](https://huggingface.co/rhasspy/piper-voices), and [Spellophone with eSpeak NG](https://github.com/Spelling-Creator/spellophone) for local Hindi speech. The speech package carries GPL-3.0-or-later terms and `hi_IN-priyamvada-medium` carries CC BY-NC-SA 4.0 terms. Its license is copied to public/voice/LICENSE during installation. Review dependency and [data licenses](public/data/credits.txt) before redistribution. The patient illustration was generated for this demo.
