#!/usr/bin/env python3
"""Turns tools/admin.html (the admin panel page) into src/admin-page.js, which the Worker imports.

tools/publish.mjs does the work, so the page never goes out with comments in it.
Run it after editing tools/admin.html:  python3 tools/build-admin.py
"""
import subprocess
from pathlib import Path

subprocess.run(["node", str(Path(__file__).resolve().parent / "publish.mjs")], check=True)
