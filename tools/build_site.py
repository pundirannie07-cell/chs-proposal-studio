#!/usr/bin/env python3
"""Build the free static website (GitHub Pages / Netlify / Cloudflare Pages) from the app.

app/index.html is written as a claude.ai Artifact fragment (no <html>/<head>). This script wraps it in a
standalone UTF-8 page and copies everything the page loads next to it.

usage: python3 tools/build_site.py <out_dir>
       (out_dir keeps any files already there, e.g. README.md, so it can be the git repo itself)
"""
import pathlib
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "site"
OUT.mkdir(parents=True, exist_ok=True)

frag = (APP / "index.html").read_text(encoding="utf-8")
head, sep, body = frag.partition("</style>")
if not sep:
    sys.exit("app/index.html has no </style>; can't split head from body")

DESC = ("Upload a SolarSquare design PDF and download the full housing-society proposal pack: proposal, "
        "pitch, comparison, loan and OPEX decks, ROI and CAPEX vs ZIP workbooks, PO, MoM and a PM Surya Ghar subsidy tracker.")
page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="{DESC}">
<meta property="og:title" content="CHS Proposal Studio">
<meta property="og:description" content="{DESC}">
<meta property="og:image" content="thumb.jpg">
<meta name="robots" content="noindex">
<link rel="icon" type="image/png" href="assets/deck/logo.png">
{head}{sep}
</head>
<body>
{body.strip()}
</body>
</html>
"""
(OUT / "index.html").write_text(page, encoding="utf-8")

for f in ("engine.js", "deck.js", "thumb.jpg"):
    shutil.copy2(APP / f, OUT / f)
for d in ("lib", "assets"):
    shutil.copytree(APP / d, OUT / d, dirs_exist_ok=True)
(OUT / ".nojekyll").write_text("", encoding="utf-8")  # serve files as-is, no Jekyll processing

size = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file() and ".git" not in p.parts)
print(f"site built in {OUT} ({size / 1048576:.1f} MB)")
