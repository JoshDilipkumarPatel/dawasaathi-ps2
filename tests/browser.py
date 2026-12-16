"""End-to-end smoke tests. Run python tests/browser.py after npm run build.
Requires Python Playwright and Chrome. Uses isolated browser contexts and synthetic data only."""
import os
import socket
import subprocess
from pathlib import Path
from time import sleep
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

def check(url):
    out = Path('test-results')
    out.mkdir(exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(viewport={"width": 1366, "height": 890})
        page.set_default_timeout(15000)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url,wait_until='networkidle')
        def button(name):
            return page.get_by_role("button", name=name, exact=True)
        def click(name):
            button(name).first.click()
        def screenshot(name):
            page.screenshot(path=out/(name+'.png'),full_page=True)
        click("Open sample patient")
        expect(page.locator('.alert')).to_have_count(3)
        screenshot("overview")
        click("View report")
        expect(page.get_by_role('dialog')).to_contain_text("4,100")
        page.pdf(path=out/'report.pdf',format='A4')
        click('Close')
        click('Switch to Hindi')
        expect(page.locator('h1')).to_contain_text('नमस्ते')
        click('Switch to English')
        page.locator('.listen').click()
        page.wait_for_timeout(1800)
        expect(page.locator('.listen')).to_contain_text('रोकें')
        page.locator('.listen').click()
        print("Report, Hindi and audio passed",flush=True)
        click('Caregiver')
        click('Create private link')
        link = page.get_by_label('Private link').input_value()
        remote = browser.new_page()
        remote.on('pageerror',lambda error: errors.append(str(error)))
        remote.goto(link)
        expect(remote.locator('.slot')).to_have_count(4)
        click('Schedule')
        click('Missed')
        expect(remote.get_by_role('alert')).to_contain_text('Shelcal 500',timeout=10000)
        expect(remote.get_by_role('button',name="Taken")).to_have_count(0)
        page.reload(wait_until="domcontentloaded",timeout=20000)
        click('Caregiver')
        expect(page.get_by_role('alert')).to_contain_text('Shelcal 500')
        click('Revoke link')
        expect(remote.locator('main')).to_contain_text('expired',timeout=10000)
        remote.close()
        print("Caregiver sync, persistence and revoke passed",flush=True)
        click("Overview")
        click("Check strip")
        click("Try sample strip")
        page.get_by_label('I checked the full name').check(timeout=25000)
        expect(page.get_by_role("dialog")).to_contain_text("Label matches schedule",timeout=25000)
        click('Close')
        print("Strip label passed", flush=True)
        click('Add prescriptions')
        click('Try 3 sample photos')
        click('Read prescriptions')
        page.locator('.line').first.wait_for(timeout=45000)
        for i,n in enumerate((4,3,2)):
            print('Photo',i+1, page.locator('.transcript').all_text_contents(),flush=True)
            screenshot('review'+str(i+1))
            expect(page.locator('.crop')).to_have_count(n)
            expect(button('Save & run checks')).to_be_disabled()
            if i==2:
                click("Read handwriting")
                click("Read selection")
                expect(button("Use draft")).to_be_enabled(timeout=30000)
                print("Handwriting retry",page.locator("dialog dialog .transcript").text_content(),flush=True)
                page.locator("dialog dialog").get_by_role("button",name="Close").click()
            for j in range(n):
                click('Confirm medicine and times')
            page.get_by_label('I checked the full page').check()
            if i < 2:
                click('Next photo →')
        click('Save & run checks')
        expect(page.locator('.alert')).to_have_count(3)
        expect(page.locator('.alertlist')).to_contain_text('4,100')
        expect(page.locator('.summary')).to_contain_text('9 medicines')
        click('Prescriptions')
        click('Look up a brand')
        search = page.get_by_role('searchbox')
        for query,ingredient in [('Janumet 50/500','Metformin 500 mg'), ('Aceto 650','Paracetamol 650 mg'), ('Combiflam','Ibuprofen 400 mg')]:
            search.fill(query)
            expect(page.get_by_role('dialog')).to_contain_text(ingredient)
        click('Close')
        click('Overview')
        click('Edit patient profile')
        page.get_by_label('Kidney condition').check()
        click('Save profile')
        expect(page.locator('.count')).not_to_have_text('3')
        click('Schedule')
        screenshot('schedule')
        page.pdf(path=out/'schedule.pdf',format='A4')
        click('Overview')
        click('Switch patient / reset')
        click('Load sample patient')
        for w in [320,375,412,768,1024,1366]:
            page.set_viewport_size({"width":w,"height":820})
            for lang in ['English','Hindi']:
                assert page.evaluate('document.body.scrollWidth<=window.innerWidth'),(w,lang)
                if w==375:screenshot('mobile-'+lang)
                click('Switch to Hindi' if lang=='English' else 'Switch to English')
        assert not errors,errors
        print('Confirmation flow, total, profile, reset and responsive layouts passed')
        browser.close()

if __name__ == '__main__':
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port = str(sock.getsockname()[1])
    process = subprocess.Popen(['node','server/start.mjs'],env={**os.environ,'HOST':'127.0.0.1','PORT':port})
    try:
        url = 'http://127.0.0.1:'+port
        for _ in range(50):
            try:
                with urlopen(url, timeout=1):
                    break
            except OSError:
                sleep(.1)
        check(url)
    finally:
        process.terminate()
        process.wait(timeout=10)


