#!/usr/bin/env python3
"""Inline data, CSS and JS into a single index.html.

    python3 tools/fetch_book.py     # once (network), produces data/book.json
    python3 tools/build.py          # produces index.html

The output is the deployable artifact: one file, no requests at runtime.
"""

from __future__ import annotations

import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, "data", "book.json")
TEMPLATE = os.path.join(ROOT, "src", "template.html")
CSS = os.path.join(ROOT, "src", "style.css")
JS = os.path.join(ROOT, "src", "app.js")
OUT = os.path.join(ROOT, "index.html")


def compact(data: dict) -> dict:
    """Flatten chapters to the shape app.js expects (one entry per unit)."""
    chapters = []
    for chapter in data["chapters"]:
        if chapter["href"] == "title-page.html":
            continue  # cover page: no reading unit
        sections = chapter.get("sections") or []
        if sections:
            units = [{
                "num": s["num"],
                "title": s["title"],
                "href": s["href"],
                "minutes": s["minutes"],
                "words": s["words"],
            } for s in sections]
        else:
            units = [{
                "num": chapter["num"],
                "title": chapter["title"],
                "href": chapter["href"],
                "minutes": chapter["minutes"],
                "words": chapter["words"],
            }]
        chapters.append({
            "num": chapter["num"],
            "title": chapter["title"],
            "href": chapter["href"],
            "units": units,
        })
    return {
        "source": data["source"],
        "chapters": chapters,
    }


def main() -> int:
    if not os.path.exists(DATA):
        sys.exit("data/book.json missing - run tools/fetch_book.py first")

    with open(DATA, encoding="utf-8") as fh:
        raw = json.load(fh)
    book = compact(raw)

    units = [u for ch in book["chapters"] for u in ch["units"]]
    total_min = sum(u["minutes"] for u in units)
    total_words = sum(u["words"] for u in units)
    numbered = [ch for ch in book["chapters"] if ch["num"]]

    stats = {
        "pages": raw["stats"]["pages"],
        "units": len(units),
        "chapters": len(numbered),
        "words": total_words,
        "minutes": total_min,
        "hours": round(total_min / 60, 1),
    }

    with open(TEMPLATE, encoding="utf-8") as fh:
        page = fh.read()
    with open(CSS, encoding="utf-8") as fh:
        css = fh.read()
    with open(JS, encoding="utf-8") as fh:
        js = fh.read()

    payload = json.dumps(book, ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("</", "<\\/")

    page = page.replace("/*__CSS__*/", css)
    page = page.replace("/*__JS__*/", js)
    page = page.replace("__BOOK_DATA__", payload)
    for key, value in (
        ("__PAGES__", stats["pages"]),
        ("__UNITS__", stats["units"]),
        ("__CHAPTERS__", stats["chapters"]),
        ("__WORDS__", f"{stats['words']:,}"),
        ("__MINUTES__", stats["minutes"]),
        ("__HOURS__", stats["hours"]),
    ):
        page = page.replace(key, str(value))

    leftover = [p for p in re.findall(r"__[A-Z_]{3,}__", page) if p != "__BOOK__"]
    if leftover:
        sys.exit(f"unreplaced placeholders: {sorted(set(leftover))}")
    if "</script>" in payload:
        sys.exit("data payload would close the script tag")

    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(page)
    print(f"wrote {OUT} ({os.path.getsize(OUT) / 1024:.1f} KiB) "
          f"units={stats['units']} chapters={stats['chapters']} "
          f"minutes={stats['minutes']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
