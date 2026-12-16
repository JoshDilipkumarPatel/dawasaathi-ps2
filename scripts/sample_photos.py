"""Render fictional text fixtures with Python Playwright, Chrome and installed npm fonts.

Run from the project root with python scripts/sample_photos.py.
No uploaded prescription or network request is used.
"""
from base64 import b64encode
from json import loads
from pathlib import Path
from subprocess import check_output

from playwright.sync_api import sync_playwright

OUT = Path("public/samples")
OUT.mkdir(exist_ok=True, parents=True)
demo = loads(check_output([
    "node", "--input-type=module", "-e",
    "import {demo} from './src/model.ts'; console.log(JSON.stringify(demo()))",
]))
font = Path("node_modules/@fontsource/kalam/files/kalam-latin-400-normal.woff")
style = """
  @font-face {font-family:Pen;src:url(data:font/woff;base64,FONT);
              unicode-range:U+20-30,U+32-34,U+36-37,U+39-7F}
  * {box-sizing:border-box}
  body {margin:0; background:#fff; font-family:Arial,sans-serif; color:#182530}
  main {padding:72px 90px 52px}
  header {display:flex;align-items:center;justify-content:space-between;
          font-weight:700; font-size:56px; color:var(--accent)}
  aside {font-size:31px;letter-spacing:2px}
  p {font-size:36px; color:#455d69; margin:28px 0 55px;
     padding-bottom:39px; border-bottom:3px solid #dfebed}
  article {font-size:46px;line-height:112px;white-space:pre}
  .ink article {font:54px/126px Pen,"Segoe Print",Arial; color:#173789}
  footer {margin-top:50px;padding-top:36px;border-top:3px solid #dfebed;
          color:#526779;font-size:31px}
  section {padding:53px;background:#e1ebef}
  .foil {border:3px solid #afbfc5;border-radius:40px;padding:60px 70px;
         background:linear-gradient(126deg,#bdcad0,#f8f9fa 35%,#d2dee3 60%,#f8fafb);
         box-shadow:0 8px 20px #65777a38}
  strong {font-size:113px;color:#103762;letter-spacing:1px}
  span {font-size:39px;display:block;color:#294761;margin:18px 0 56px}
  .cells {display:flex;justify-content:space-between}
  .cells i {width:190px;height:190px;border-radius:50%;border:5px solid #c1cdd2;
            background:radial-gradient(circle at 35% 26%,white,#e3ecef 47%,#adbbc2 88%);
            box-shadow:inset 5px 6px 15px white,8px 12px 14px #94a2a955}
""".replace("FONT", b64encode(font.read_bytes()).decode())


def prescription(rx, index):
    accent = ["#006953", "#254b91", "#884528"][index]
    rows = []
    for item in rx["medicines"]:
        brand = item["brand"]
        parts = [brand["name"] + " mg", f"{item['dose']} {brand['form']}", ", ".join(item["times"])]
        if item["note"]:
            parts.append(item["note"].lower())
        rows.append("<article>" + "   ".join(parts) + "</article>")
    patient = demo["profile"]
    return f"""
        <main class="{'ink' if index == 2 else ''}" style="--accent:{accent}">
          <header>Clinic &nbsp;/&nbsp; {rx['name']}<aside>SAMPLE &nbsp; 0{index + 1}</aside></header>
          <p>Patient &nbsp; {patient['name']} &nbsp; / &nbsp; {patient['age']} years &nbsp; / &nbsp; {patient['city']}</p>
          {''.join(rows)}
          <footer>Prescription sample only. Fictional case. Do not use for treatment.</footer>
        </main>"""


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    page = browser.new_page(viewport={"width": 1600, "height": 600}, offline=True)
    sheets = {f"rx{i+1}": prescription(rx, i) for i, rx in enumerate(demo["prescriptions"])}
    sheets["strip"] = """
        <section><div class="foil">
          <strong>Telma 40 mg</strong>
          <span>Prescription tablet &nbsp; / &nbsp; SAMPLE ONLY</span>
          <div class="cells"><i></i><i></i><i></i><i></i><i></i></div>
        </div></section>"""
    for name, html in sheets.items():
        page.set_content(f"<!doctype html><style>{style}</style>{html}")
        page.evaluate("document.fonts.ready")
        page.locator("body").screenshot(path=OUT / f"{name}.png")
    browser.close()
