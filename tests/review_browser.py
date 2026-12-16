"""Review regressions. Run python tests/review_browser.py after npm run build."""

import os
import subprocess
from playwright.sync_api import expect, sync_playwright


def check(url):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            channel="chrome",
            headless=True,
            args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
        )
        page = browser.new_page()
        page.set_default_timeout(15000)
        errors, workers = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("worker", lambda worker: workers.append(worker.url))
        page.goto(url)

        def click(name):
            page.get_by_role("button", name=name, exact=True).first.click()

        # Verify Patient Sign-In window captures sex, family doctor & profile before entering dashboard.
        page.get_by_label("Name", exact=True).fill("Priya Sharma")
        page.get_by_label("Age").fill("34")
        page.get_by_label("Sex").select_option("female")
        page.get_by_label("Family doctor name (optional)").fill("Dr. Sunita Joshi")
        page.get_by_label("Family doctor phone (optional)").fill("+91 98000 00103")
        click("Continue to dashboard")
        expect(page.locator("h1")).to_contain_text("Namaste, Priya")
        page.reload(wait_until="domcontentloaded", timeout=20000)
        expect(page.locator("h1")).to_contain_text("Namaste, Priya")
        expect(page.locator("a[href='tel:+919800000103']")).to_be_visible()
        expect(page.get_by_text("* Family doctor")).to_be_visible()

        # Verify lab report scanning extracts doctor, enriches hospital phone online when missing, and saves visibly.
        page.route(
            "**/api/hospital-phone",
            lambda r: r.fulfill(
                status=200,
                content_type="application/json",
                body='{"phone":"+91 79222 33445","website":"https://apollodiagnostics.in"}',
            ),
        )
        report_png = page.evaluate("""() => {
            const c = document.createElement('canvas');
            c.width = 900; c.height = 650;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
            ctx.fillStyle = '#000'; ctx.font = 'bold 28px Arial';
            const lines = [
                'Apollo Diagnostic Centre',
                'Name : PATEL KASHISH   Age/Sex : 28 Yrs/F',
                'Ref By : DR. ARUNSINH   Date 14/12/2026',
                'HAEMATOLOGY ANALYSIS',
                'Haemoglobin : 10.5 gm% (12.0 - 16.0)',
                'BIOCHEMISTRY ANALYSIS',
                'LIVER FUNCTION',
                'S.G.P.T. : 96.0 U/L (UPTO 40 U/L)',
                'END OF REPORT'
            ];
            lines.forEach((l, i) => ctx.fillText(l, 48, 64 + i * 52));
            return c.toDataURL('image/png').split(',')[1];
        }""")
        import base64, tempfile
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
            tf.write(base64.b64decode(report_png))
            report_path = tf.name
        try:
            click("Add lab report")
            page.locator("input[type='file']").first.set_input_files(report_path)
            click("Read lab report")
            page.locator(".report-review").wait_for(timeout=45000)
            expect(page.locator(".line")).to_have_count(0)
            expect(page.locator(".report-review").get_by_label("Liver condition")).to_be_checked()
            page.get_by_label("Label specific conditions").fill("Fatty liver review")
            page.locator(".report-review").get_by_role("button", name="Add condition", exact=True).click()
            page.get_by_label("I checked this lab report").check()
            click("Save & run checks")
            expect(page.locator(".hero-chips")).to_contain_text("Fatty liver review")
            expect(page.locator(".summary")).to_contain_text("0 medicines")
            # Hero shows View lab report (1) + plus button alongside, while keeping Add prescriptions available.
            expect(page.locator(".hero").get_by_role("button", name="View lab report (1)", exact=True)).to_be_visible()
            expect(page.locator(".hero").get_by_role("button", name="Add lab report", exact=True)).to_be_visible()
            expect(page.locator(".hero").get_by_role("button", name="Add prescriptions", exact=True)).to_be_visible()
            expect(page.locator(".report-cards")).to_contain_text("Lab report 1")
            expect(page.locator(".report-cards")).to_contain_text("Fatty liver review")
            page.locator(".report-cards").get_by_role("button", name="View", exact=True).first.click()
            expect(page.get_by_role("dialog")).to_contain_text("Report lines scanned")
            click("Close")
            # Hospital website lookup filled doctor's phone automatically right into Your doctors.
            expect(page.locator("a[href='tel:+917922233445']")).to_be_visible()
        finally:
            os.unlink(report_path)

        # Verify manual Add a doctor button works alongside * Family doctor and OCR-detected doctors.
        click("Add a doctor")
        page.get_by_label("Doctor name").fill("Dr. Arvind Sharma")
        page.get_by_label("Clinic / specialty (optional)").fill("Pathology follow-up")
        page.get_by_label("Phone number").fill("+91 98111 22334")
        click("Save doctor")
        expect(page.locator("a[href='tel:+919811122334']")).to_be_visible()

        # Verify noisy single medicine pack photo in Add prescriptions yields ONE medicine row (not boilerplate clutter).
        pack_png = page.evaluate("""() => {
            const c = document.createElement('canvas');
            c.width = 860; c.height = 460;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
            ctx.fillStyle = '#000'; ctx.font = 'bold 28px Arial';
            [
                'Dolo-650',
                'Composition: Each uncoated tablet contains:',
                'Paracetamol IP 650 mg',
                'Dosage: As directed by the Physician',
                'Keep out of reach of children',
                'Mfg. Lic. No. MNB/09/712  Batch AB12'
            ].forEach((l, i) => ctx.fillText(l, 42, 68 + i * 58));
            return c.toDataURL('image/png').split(',')[1];
        }""")
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tfp:
            tfp.write(base64.b64decode(pack_png))
            pack_path = tfp.name
        try:
            click("Add prescriptions")
            page.locator("input[type='file']").first.set_input_files(pack_path)
            click("Read prescriptions")
            page.locator(".line").first.wait_for(timeout=45000)
            expect(page.locator(".line")).to_have_count(1)
            expect(page.locator(".doc-kind .active")).to_contain_text("Single medicine / strip")
            click("Close")
        finally:
            os.unlink(pack_path)

        # Verify Check Strip handles (1) live camera + Retake/Proceed, (2) strip schedule prompt, and (3) full Rx sorting.
        strip_png = page.evaluate("""() => {
            const c = document.createElement('canvas');
            c.width = 760; c.height = 240;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
            ctx.fillStyle = '#000'; ctx.font = 'bold 38px Arial';
            ctx.fillText('Telma 40 mg', 48, 92);
            ctx.fillText('Telmisartan Tablets IP', 48, 158);
            return c.toDataURL('image/png').split(',')[1];
        }""")
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf2:
            tf2.write(base64.b64decode(strip_png))
            strip_path = tf2.name
        try:
            click("Check strip")
            # Live camera capture -> Retake -> Proceed ahead
            click("Take photo")
            cam_dialog = page.locator("dialog dialog")
            expect(cam_dialog.locator("video")).to_be_visible()
            expect(cam_dialog.get_by_role("button", name="Capture photo", exact=True)).to_be_enabled(timeout=15000)
            cam_dialog.get_by_role("button", name="Capture photo", exact=True).click()
            expect(cam_dialog.get_by_role("button", name="Retake", exact=True)).to_be_visible()
            cam_dialog.get_by_role("button", name="Retake", exact=True).click()
            expect(cam_dialog.locator("video")).to_be_visible()
            expect(cam_dialog.get_by_role("button", name="Capture photo", exact=True)).to_be_enabled(timeout=15000)
            cam_dialog.get_by_role("button", name="Capture photo", exact=True).click()
            cam_dialog.get_by_role("button", name="Proceed ahead", exact=True).click()
            expect(cam_dialog).to_have_count(0)
            page.locator(".transcript").wait_for(timeout=45000)

            # New medicine strip -> identifies brand, asks daily frequency, adds to schedule.
            page.locator("input[type='file']").first.set_input_files(strip_path)
            expect(page.get_by_role("dialog")).to_contain_text("Telma 40", timeout=45000)
            expect(page.get_by_role("dialog")).to_contain_text("How many times a day")
            page.get_by_role("button", name="2× daily", exact=True).click()
            # Route online alignment check when prescription & lab report coexist.
            page.route(
                "**/api/check-alignment",
                lambda r: r.fulfill(
                    status=200,
                    content_type="application/json",
                    body='{"findings":[{"id":"online-align-telmisartan","kind":"profile","severity":"high","medicineIds":["x"],"source":"https://open.fda.gov/","title":"Prescription and report may not align (Telmisartan)","titleHi":"पर्चा और रिपोर्ट मेल नहीं खा सकते (Telmisartan)","reason":"Your uploaded report and this prescription with Telmisartan appear to point to different health needs. Please talk to your doctor with both your report and prescription before taking it.","reasonHi":"कृपया अपनी रिपोर्ट और पर्चा दोनों लेकर डॉक्टर से बात करें।"}]}',
                ),
            )
            click("Add to schedule & run checks")
            expect(page.locator(".summary")).to_contain_text("1 medicines")
            expect(page.locator(".hero").get_by_role("button", name="View prescriptions (1)", exact=True)).to_be_visible()
            expect(page.locator(".alertlist")).to_contain_text("Prescription and report may not align (Telmisartan)")

            # Generic Indian strip (e.g. Jan Aushadhi Pantoprazole 40) auto-suggests generic + brand matches.
            generic_png = page.evaluate("""() => {
                const c = document.createElement('canvas');
                c.width = 860; c.height = 300;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
                ctx.fillStyle = '#000'; ctx.font = 'bold 30px Arial';
                ctx.fillText('Pantoprazole Gastro-Resistant Tablets IP', 40, 82);
                ctx.fillText('40 mg   Keep out of reach of children', 40, 148);
                return c.toDataURL('image/png').split(',')[1];
            }""")
            with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tfg:
                tfg.write(base64.b64decode(generic_png))
                generic_path = tfg.name
            try:
                click("Check strip")
                page.locator("input[type='file']").first.set_input_files(generic_path)
                expect(page.get_by_role("dialog")).to_contain_text("Pantoprazole 40 mg (Generic)", timeout=45000)
                click("Close")
            finally:
                os.unlink(generic_path)

            # Online medicine lookup identifies unfamiliar medicine when local catalogs miss it.
            page.route(
                "**/api/medicine-lookup",
                lambda r: r.fulfill(
                    status=200,
                    content_type="application/json",
                    body='{"results":[{"name":"Empagliflozin 10 mg","form":"tablet","salts":[{"name":"Empagliflozin","amount":10,"unit":"mg"}],"source":"https://clinicaltables.nlm.nih.gov/"}]}',
                ),
            )
            exotic_png = page.evaluate("""() => {
                const c = document.createElement('canvas');
                c.width = 760; c.height = 240;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
                ctx.fillStyle = '#000'; ctx.font = 'bold 36px Arial';
                ctx.fillText('Jardiance 10 mg', 48, 120);
                return c.toDataURL('image/png').split(',')[1];
            }""")
            with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tfe:
                tfe.write(base64.b64decode(exotic_png))
                exotic_path = tfe.name
            try:
                click("Check strip")
                page.locator("input[type='file']").first.set_input_files(exotic_path)
                expect(page.get_by_role("dialog")).to_contain_text("Empagliflozin 10 mg", timeout=45000)
                click("Close")
            finally:
                os.unlink(exotic_path)

            # Full prescription dropped into Check strip -> detects Rx and opens sorter directly.
            click("Check strip")
            page.locator("input[type='file']").first.set_input_files("public/samples/rx1.png")
            expect(page.get_by_role("dialog")).to_contain_text("Full prescription detected", timeout=45000)
            click("Sort all medicines into prescriptions")
            page.locator(".line").first.wait_for(timeout=15000)
            expect(page.locator(".line")).to_have_count(4)
            click("Close")
        finally:
            os.unlink(strip_path)

        click("Switch patient / reset")
        click("Load sample patient")
        expect(page.locator("a[href='tel:+919800000101']")).to_be_visible()

        page.locator(".rx").first.click()
        click("Edit prescription")
        click("Add missed line")
        line = page.locator(".line").last
        expect(line.locator(".missing-prompt")).to_contain_text("Daily frequency not found")
        line.get_by_role("button", name="2×", exact=True).click()
        expect(line.get_by_label("Dose time")).to_have_count(2)
        line.get_by_label("Remove time").first.click()
        line.get_by_label("Remove time").first.click()
        name = line.get_by_label("Brand / variant")
        name.fill("Examplee")
        click("+ Enter salts from label")
        line.get_by_label("Salt (English)").fill("Levothyroxine")
        amount = line.get_by_label("Amount")
        dose = line.get_by_label("Units per dose")
        confirm = line.get_by_role("button", name="Confirm medicine and times")
        click("Add time")
        line.get_by_label("Dose time").fill("15:15")
        # Individual keystrokes reproduce the lost decimal point that fill() masks.
        dose.press_sequentially("0.5")
        expect(dose).to_have_value("0.5")
        for value in ["0", "0.", "-5", "1e2", "0,05"]:
            amount.fill(value)
            expect(confirm).to_be_disabled()
        for value in ["0.005", "0.05"]:
            amount.clear()
            amount.press_sequentially(value)
            expect(amount).to_have_value(value)
            expect(confirm).to_be_enabled()
        click("+ Another salt")
        line.get_by_label("Salt (English)").last.fill("Test ingredient")
        amount.last.press_sequentially("0.005")
        name.fill("Example")
        line.get_by_label("Strength on pack").press_sequentially("0.05 mg")
        expect(amount.first).to_have_value("0.05")
        expect(amount.last).to_have_value("0.005")
        confirm.click()
        page.get_by_label("I checked the full page").check()
        click("Save & run checks")
        page.locator(".rx").first.click()
        saved = page.locator("article.detail").last
        for text in ("Example 0.05 mg", "Levothyroxine 0.05 mg", "Test ingredient 0.005 mg", "0.5 tablet"):
            expect(saved).to_contain_text(text)
        click("Edit prescription")
        line.get_by_role("button", name="Edit", exact=True).click()
        name.fill("Renamed")
        expect(amount.last).to_have_value("0.005")
        name.fill("Janumet 50/500")
        line.get_by_role("button", name="Search catalog", exact=True).click()
        expect(line.locator(".options")).to_contain_text("Metformin 500 mg")
        click("Close")
        print("Decimal typing, manual rename, save and re-edit passed", flush=True)

        click("Check strip")
        page.route("**/samples/strip.png", lambda route: route.abort(), times=1)
        click("Try sample strip")
        expect(page.get_by_role("alert")).to_contain_text("Photo could not be read")
        click("Close")

        before_batch = sum("/ocr/worker" in path for path in workers)
        click("Add prescriptions")
        click("Try 3 sample photos")
        click("Read prescriptions")
        page.locator(".line").first.wait_for(timeout=45000)
        assert sum("/ocr/worker" in path for path in workers) - before_batch == 1, workers
        click("Photo 3")
        click("Read handwriting")
        modal = page.locator("dialog dialog")
        original = modal.locator(".cropper img").get_attribute("src")
        top, bottom = modal.get_by_label("Top edge"), modal.get_by_label("Bottom edge")
        top.fill("1")
        bottom.fill("99")
        page.route("**/handwriting/alphabet.json", lambda route: route.fulfill(status=503), times=1)
        click("Read selection")
        expect(modal).to_contain_text("Could not read this line", timeout=30000)
        click("Read selection")
        use = modal.get_by_role("button", name="Use draft")
        expect(use).to_be_enabled(timeout=30000)
        use.click()
        expect(modal).to_have_count(0)
        assert page.locator(".crop img").first.get_attribute("src") != original
        click("Read handwriting")
        assert modal.locator(".cropper img").get_attribute("src") == original
        expect(top).to_have_value("0")
        expect(bottom).to_have_value("100")
        expect(modal.get_by_alt_text("Selected line")).to_have_count(0)
        top.fill("20")
        modal.get_by_role("button", name="Close").click()
        click("Read handwriting")
        expect(top).to_have_value("0")
        modal.get_by_role("button", name="Close").click()
        click("Close")
        click("Edit patient profile")
        page.get_by_label("Sex").select_option("female")
        page.get_by_label("Country").select_option("AU")
        page.get_by_role("button", name="+ Paracetamol", exact=True).click()
        with page.expect_download() as dl:
            click("Export backup")
        assert dl.value.suggested_filename.endswith(".json")
        click("Save profile")
        voice_reqs = []
        page.on("response", lambda r: voice_reqs.append((r.url.split("/")[-1], r.status)) if "/voice/" in r.url else None)
        page.locator(".listen").click()
        page.wait_for_timeout(3000)
        expect(page.locator(".listen")).to_contain_text("रोकें")
        page.locator(".listen").click()
        assert ("hi-female.onnx", 200) in voice_reqs, voice_reqs
        click("View report")
        report = page.get_by_role("dialog")
        expect(report).to_contain_text("Female")
        expect(report).to_contain_text("Australia regulator (TGA)")
        expect(report).to_contain_text("India regulator (CDSCO)")
        expect(report).to_contain_text("Dolo 650 · Product source")
        expect(report).to_contain_text("Allergy alert: Paracetamol")
        expect(report.locator(".listen")).to_be_visible()
        # Approve a flagged medicine right from the Safety report so user can schedule doctor-confirmed medicines.
        report.get_by_role("button", name="Doctor approved — add to schedule", exact=True).first.click()
        expect(report).to_contain_text("In schedule (Doctor approved)")
        report.get_by_role("button", name="Remove", exact=True).first.click()
        click("Close")
        click("Schedule")
        click("Reminders")
        if page.get_by_role("dialog").count():
            page.get_by_role("button", name="Stop alarm", exact=True).click()
        expect(page.get_by_role("button", name="Alarms on", exact=True)).to_be_visible()
        # Verify early lock (>1 hr before), 30-min pre-reminder, AlarmModal, snooze and mark taken.
        clock_page = browser.new_page()
        clock_page.clock.install(time="2026-12-16T10:30:00Z")  # 16:00 IST
        clock_page.goto(url)
        clock_page.get_by_role("button", name="Open sample patient", exact=True).click()
        clock_page.get_by_role("button", name="Schedule", exact=True).click()
        slot_20 = clock_page.locator("#time20\\:00")
        expect(clock_page.locator(".next-dose")).to_contain_text("Next upcoming · 8:00 PM")
        expect(slot_20.locator(".med-thumb").first).to_be_visible()
        slot_20.locator(".thumb-btn").first.click()
        expect(clock_page.get_by_role("dialog").locator("img.photo")).to_be_visible()
        clock_page.get_by_role("button", name="Close", exact=True).click()
        expect(slot_20.get_by_role("button", name="Taken", exact=True)).to_be_disabled()
        expect(slot_20).to_contain_text("Opens 7:00 PM")
        # Alerted medicines appear inside Schedule review card and can be confirmed by user if doctor-approved.
        expect(clock_page.locator(".held-list")).to_contain_text("Dolo 650")
        clock_page.locator(".held-list").get_by_role("button", name="Doctor approved — include in schedule", exact=True).first.click()
        expect(clock_page.locator(".times")).to_contain_text("Safety alert · Doctor confirmed")
        clock_page.clock.set_fixed_time("2026-12-16T14:00:00Z")  # 19:30 IST (30 min before 20:00)
        clock_page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(slot_20.get_by_role("button", name="Taken", exact=True)).to_be_enabled()
        reminder_20 = clock_page.locator(".reminder .spread", has_text="8:00 PM")
        expect(reminder_20).to_contain_text("In 30 min")
        reminder_20.get_by_role("button", name="Dismiss", exact=True).click()
        expect(reminder_20).to_have_count(0)
        clock_page.clock.set_fixed_time("2026-12-16T14:30:00Z")  # 20:00 IST follow-up after pre-reminder dismissed
        clock_page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(reminder_20).to_contain_text("Due now")
        clock_page.get_by_role("button", name="Reminders", exact=True).click()
        # Mark 13:00 if already due first, or handle alarms sequentially until 8:00 PM alarm appears.
        while clock_page.get_by_role("dialog").count():
            dialog = clock_page.get_by_role("dialog")
            if "8:00 PM" in dialog.inner_text():
                break
            dialog.get_by_role("button", name="Stop alarm", exact=True).click()
        alarm = clock_page.get_by_role("dialog")
        expect(alarm).to_contain_text("Medicine alarm · 8:00 PM")
        alarm.get_by_role("button", name="Snooze 10 min", exact=True).click()
        expect(alarm).to_have_count(0)
        clock_page.clock.set_fixed_time("2026-12-16T14:40:00Z")  # 20:10 IST snooze expires
        clock_page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(alarm).to_contain_text("Medicine alarm · 8:00 PM")
        alarm.get_by_role("button", name="Mark taken", exact=True).click()
        expect(alarm).to_have_count(0)
        expect(slot_20).to_contain_text("Taken")
        clock_page.close()
        assert not errors, errors
        print("Strip fetch failure, batch worker reuse, handwriting retry, female voice, reminders and locality refs passed", flush=True)
        browser.close()


if __name__ == "__main__":
    server = subprocess.Popen(
        ["node", "server/start.mjs"],
        env={**os.environ, "PORT": "0", "HOST": "127.0.0.1"},
        stdout=subprocess.PIPE, text=True,
    )
    try:
        check(server.stdout.readline().strip().split()[-1])
    finally:
        server.terminate()
        server.wait(timeout=10)
