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
I18N_DIR = os.path.join(ROOT, "data", "i18n")
LANGS = ["ko", "en", "zh", "ja"]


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


def load_i18n():
    """Load the four locales and refuse to build when they drift."""
    packs = {}
    for code in LANGS:
        path = os.path.join(I18N_DIR, f"{code}.json")
        if not os.path.exists(path):
            sys.exit(f"missing {path}")
        with open(path, encoding="utf-8") as fh:
            packs[code] = json.load(fh)

    ko = packs["ko"]
    problems = []
    for code, pack in packs.items():
        if set(pack) != {"meta", "ui", "lab", "quiz"}:
            problems.append(f"{code}: top-level keys {sorted(pack)}")
            continue
        if set(pack["ui"]) != set(ko["ui"]):
            missing = sorted(set(ko["ui"]) - set(pack["ui"]))
            extra = sorted(set(pack["ui"]) - set(ko["ui"]))
            problems.append(f"{code}: ui keys missing={missing[:4]} extra={extra[:4]}")
        if len(pack["lab"]) != len(ko["lab"]):
            problems.append(f"{code}: {len(pack['lab'])} lab scenarios")
        else:
            for a, b in zip(ko["lab"], pack["lab"]):
                if a["id"] != b["id"] or len(a["steps"]) != len(b["steps"]):
                    problems.append(f"{code}: lab {a['id']} shape")
                    continue
                if a["code"] != b["code"]:
                    problems.append(f"{code}: lab {a['id']} code changed")
                for i, (sa, sb) in enumerate(zip(a["steps"], b["steps"])):
                    if len(sa.get("vars", [])) != len(sb.get("vars", [])):
                        problems.append(f"{code}: lab {a['id']} step {i} vars")
                    if ("error" in sa) != ("error" in sb) or sa.get("error") != sb.get("error"):
                        problems.append(f"{code}: lab {a['id']} step {i} rustc text changed")
        if len(pack["quiz"]) != len(ko["quiz"]):
            problems.append(f"{code}: {len(pack['quiz'])} quiz items")
        else:
            for i, (a, b) in enumerate(zip(ko["quiz"], pack["quiz"])):
                if a["a"] != b["a"]:
                    problems.append(f"{code}: quiz {i} answer index changed")
                if len(a["opts"]) != len(b["opts"]):
                    problems.append(f"{code}: quiz {i} option count")
        if code != "ko" and re.search(r"[\uac00-\ud7a3]", json.dumps(pack, ensure_ascii=False)):
            problems.append(f"{code}: Hangul left in the dictionary")

    if problems:
        for line in problems[:15]:
            print("  -", line, file=sys.stderr)
        sys.exit("i18n validation failed; not writing index.html")
    return packs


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

    packs = load_i18n()
    i18n_payload = json.dumps(packs, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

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
        i18n_payload = i18n_payload.replace(key, str(value))

    start, end = "/*I18N_START*/", "/*I18N_END*/"
    if start not in page or end not in page:
        sys.exit("i18n markers missing from the template")
    head, rest = page.split(start, 1)
    _, tail = rest.split(end, 1)
    page = f"{head}{start}{i18n_payload}{end}{tail}" 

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
