#!/usr/bin/env python3
"""Run the Faded core test suite without Node.

QuickJS is a 200 KB embeddable engine, so the JavaScript that ships in the
browser is the same code the tests exercise — no transpiling, no duplicate
Python port of the decay maths.

    python3 tests/run_tests.py
"""
import json
import pathlib
import sys

try:
    import quickjs
except ImportError:  # pragma: no cover
    sys.exit("quickjs is not installed: pip install quickjs")

ROOT = pathlib.Path(__file__).resolve().parent.parent
CORE = ROOT / "src" / "faded-core.js"
TESTS = ROOT / "tests" / "test_core.js"


def main() -> int:
    ctx = quickjs.Context()
    ctx.eval("var console = { log: function () {}, error: function () {} };")
    ctx.eval(str(CORE.read_text(encoding="utf-8")))
    ctx.eval(str(TESTS.read_text(encoding="utf-8")))
    report = json.loads(ctx.eval("JSON.stringify(globalThis.__fadedResults)"))
    for row in report["results"]:
        mark = "ok  " if row["ok"] else "FAIL"
        print(f"{mark} {row['name']}" + ("" if row["ok"] else f"\n     {row.get('error', '')}"))
    print(f"\n{report['passed']}/{report['total']} passed, {report['failed']} failed")
    return 0 if report["failed"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
