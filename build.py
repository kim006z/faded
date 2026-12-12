#!/usr/bin/env python3
"""Build Faded into one self-contained HTML file.

    python3 build.py

Source of truth:
    src/faded-core.js        pure decay engine (also tested directly)
    src/index.template.html  UI with a /*__CORE__*/ marker

Output:
    dist/index.html          the file that is deployed / opened
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent
CORE = ROOT / "src" / "faded-core.js"
TEMPLATE = ROOT / "src" / "index.template.html"
OUT = ROOT / "dist" / "index.html"
MARKER = "/*__CORE__*/"


def main() -> None:
    core = CORE.read_text(encoding="utf-8")
    template = TEMPLATE.read_text(encoding="utf-8")
    if MARKER not in template:
        raise SystemExit("template is missing the core marker")
    if "</script" in core:
        raise SystemExit("core must not contain a closing script tag")
    built = template.replace(MARKER, core)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(built, encoding="utf-8")
    size = len(built.encode("utf-8"))
    print(f"built {OUT.relative_to(ROOT)} ({size/1024:.1f} KB)")


if __name__ == "__main__":
    main()
