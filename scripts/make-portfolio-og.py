"""Render the 1200x630 link-preview (og:image) cards for the homepage, /portfolio/ and each case study.

    python3 scripts/make-portfolio-og.py            # all cards
    python3 scripts/make-portfolio-og.py tia        # one slug ("index" for /portfolio/, "home" for /)

Cards are built from HTML with headless Chrome so they use the site's fonts and the
real product screenshots. Output: public/images/og/home.png, public/images/og/portfolio.png and
public/images/og/portfolio-<slug>.png. Re-run after adding a project or screenshot.
"""
import html, json, os, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public/images/og")
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
os.makedirs(OUT, exist_ok=True)

projects = json.loads(subprocess.check_output(
    ["bun", "-e", 'import {PORTFOLIO} from "./src/data/portfolio.ts"; console.log(JSON.stringify(PORTFOLIO.map(p=>({slug:p.slug,name:p.name,group:p.group||"factory",tagline:p.tagline,image:p.image}))))'],
    cwd=ROOT))

def img(p): return "file://" + os.path.join(ROOT, p["image"].lstrip("/"))

HEAD = """<html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=Manrope:wght@500;600;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1200px;height:630px;overflow:hidden}
body{background:#FAFAFA;font-family:Manrope,Arial,sans-serif;color:#0F172A;position:relative}
.mesh{position:absolute;inset:0;background:radial-gradient(circle at 8% 12%,rgba(99,102,241,.16),transparent 42%),radial-gradient(circle at 92% 0%,rgba(236,72,153,.12),transparent 38%)}
.logo{position:absolute;left:64px;top:52px;display:flex;align-items:center;gap:12px;font-family:Sora,Arial,sans-serif;font-weight:800;font-size:26px;letter-spacing:-.5px}
.logo i{width:38px;height:38px;border-radius:10px;background:#4f46e5;display:flex;align-items:center;justify-content:center}
.eyebrow{font-weight:700;font-size:18px;letter-spacing:3px;text-transform:uppercase;color:#4f46e5}
h1{font-family:Sora,Arial,sans-serif;font-weight:800;letter-spacing:-2px;line-height:1.02;color:#0F172A}
.sub{color:#475569;font-weight:600;line-height:1.35}
.url{position:absolute;left:64px;bottom:48px;font-weight:700;font-size:20px;color:#64748B}
.shot{border-radius:14px;overflow:hidden;background:#fff;box-shadow:0 24px 60px rgba(15,23,42,.18),0 0 0 1px rgba(15,23,42,.06)}
.shot div{width:100%;height:100%;background-size:cover;background-position:top left;background-repeat:no-repeat}
</style></head><body><div class="mesh"></div>
<div class="logo"><i><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg></i>LFG</div>"""

def index_card():
    pick = ["tia", "accounts-payable-automation", "ringdesk", "screenline", "kitereach", "easylogs"]
    by = {p["slug"]: p for p in projects}
    tiles = "".join(
        f'<div style="position:absolute;left:{560 + (i % 2) * 300}px;top:{58 + (i // 2) * 178}px;width:280px">'
        f'<div class="shot" style="height:150px"><div style="background-image:url(\'{img(by[s])}\')"></div></div></div>'
        for i, s in enumerate(pick) if s in by)
    return HEAD + f"""
<div style="position:absolute;left:64px;top:170px;width:450px">
  <div class="eyebrow">Portfolio</div>
  <h1 style="font-size:64px;margin-top:18px">Client work and products</h1>
  <div class="sub" style="font-size:24px;margin-top:22px">Production systems built on the LFG Software Factory.</div>
</div>
{tiles}
<div class="url">lfg.run/portfolio</div></body></html>"""

def home_card():
    shot = "file://" + os.path.join(ROOT, "public/images/screenshots/app/chat-tickets-light.webp")
    stages = "".join(
        f'<span style="padding:7px 13px;border-radius:999px;background:#EEF2FF;color:#4338CA;border:1px solid #E0E7FF;font-weight:700;font-size:16px">{s}</span>'
        for s in ["Scope", "Plan", "Ticket", "Implement", "Test"])
    return HEAD + f"""
<div style="position:absolute;left:64px;top:132px;width:480px">
  <h1 style="font-size:56px">Your own <span style="color:#4F46E5">AI software factory.</span></h1>
  <div class="sub" style="font-size:24px;margin-top:22px">Open source, on your infrastructure, set up by our engineers.</div>
  <div style="display:flex;gap:8px;margin-top:28px">{stages}</div>
</div>
<div class="shot" style="position:absolute;left:590px;top:64px;width:760px;height:502px"><div style="background-image:url('{shot}')"></div></div>
<div class="url">lfg.run</div></body></html>"""

LABEL = {"client": "Client build", "own": "Our product", "factory": "Our core product"}

def project_card(p):
    size = 62 if len(p["name"]) <= 14 else 50
    return HEAD + f"""
<div style="position:absolute;left:64px;top:160px;width:440px">
  <div class="eyebrow">{html.escape(LABEL.get(p["group"], "Portfolio"))}</div>
  <h1 style="font-size:{size}px;margin-top:18px">{html.escape(p["name"])}</h1>
  <div class="sub" style="font-size:26px;margin-top:22px">{html.escape(p["tagline"])}</div>
</div>
<div class="shot" style="position:absolute;left:560px;top:64px;width:760px;height:502px"><div style="background-image:url('{img(p)}')"></div></div>
<div class="url">lfg.run/portfolio</div></body></html>"""

def render(name, page):
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, dir=OUT) as f:
        f.write(page)
    try:
        subprocess.run([CHROME, "--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1",
                        "--allow-file-access-from-files", "--virtual-time-budget=8000", "--window-size=1200,630",
                        f"--screenshot={os.path.join(OUT, name)}", "file://" + f.name], capture_output=True, check=True)
    finally:
        os.unlink(f.name)
    print("wrote", name)

only = sys.argv[1:]
if not only or "home" in only:
    render("home.png", home_card())
if not only or "index" in only:
    render("portfolio.png", index_card())
for p in projects:
    if not only or p["slug"] in only:
        render(f"portfolio-{p['slug']}.png", project_card(p))
