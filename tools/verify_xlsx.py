#!/usr/bin/env python3
"""Compare the cached values the app writes into each workbook against an
independent LibreOffice recalculation of the same formulas.
usage: verify_xlsx.py file.xlsx [...]"""
import re, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path
import openpyxl


def strip_cached(src: Path, dst: Path):
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
        for it in zin.infolist():
            data = zin.read(it.filename)
            if it.filename.startswith("xl/worksheets/sheet"):
                x = data.decode("utf-8")
                # drop <v> after any formula so LibreOffice must compute it
                x = re.sub(r"(<f[^>]*/>|<f[^>]*>.*?</f>)<v>.*?</v>", r"\1", x, flags=re.S)
                data = x.encode("utf-8")
            if it.filename == "xl/calcChain.xml":
                continue
            zout.writestr(it, data)


def main(paths):
    bad_total = 0
    for p in map(Path, paths):
        with tempfile.TemporaryDirectory() as tmp:
            t = Path(tmp)
            stripped = t / ("s_" + p.name)
            strip_cached(p, stripped)
            subprocess.run(["soffice", "--headless", "--calc", "--convert-to", "xlsx", "--outdir", str(t / "o"), str(stripped)],
                           check=True, capture_output=True, timeout=180)
            ref = openpyxl.load_workbook(t / "o" / stripped.name, data_only=True)
        mine = openpyxl.load_workbook(p, data_only=True)
        forms = openpyxl.load_workbook(p, data_only=False)
        n = bad = 0
        for ws in forms:
            for row in ws.iter_rows():
                for c in row:
                    if isinstance(c.value, str) and c.value.startswith("="):
                        n += 1
                        a = mine[ws.title][c.coordinate].value
                        b = ref[ws.title][c.coordinate].value
                        if hasattr(a, "toordinal") or hasattr(b, "toordinal"):
                            ok = str(a)[:10] == str(b)[:10]
                        elif isinstance(a, (int, float)) and isinstance(b, (int, float)):
                            ok = abs(a - b) <= max(1e-6, 1e-7 * abs(b))
                        else:
                            ok = (a in (None, "") and b in (None, "", 0)) or a == b
                        if not ok:
                            bad += 1
                            if bad <= 12:
                                print(f"  MISMATCH {p.name} {ws.title}!{c.coordinate} {c.value[:60]!r}: app={a!r} libreoffice={b!r}")
        print(f"{p.name}: {n} formula cells checked, {bad} mismatches")
        bad_total += bad
    sys.exit(1 if bad_total else 0)


if __name__ == "__main__":
    main(sys.argv[1:])
