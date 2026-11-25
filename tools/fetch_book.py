#!/usr/bin/env python3
"""Build data/book.json from the published Rust Book.

Downloads the single-page edition (print.html) and the real table of contents
(toc.html), then derives one record per page: chapter/section number, title,
canonical URL, prose words, code lines and an estimated reading time.

The book text itself is not stored or redistributed - only structure and
measurements. Usage:  python3 tools/fetch_book.py [--offline]
"""

from __future__ import annotations

import argparse
import html as htmllib
import json
import os
import re
import sys
import urllib.request
from datetime import date
from html.parser import HTMLParser

BASE = "https://doc.rust-lang.org/book/"
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CACHE = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "data", "book.json")
UA = "rust-field-guide/1.0 (+https://github.com/dogebi/rust-field-guide)"


def fetch(name: str, offline: bool = False) -> str:
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if offline:
        if not os.path.exists(path):
            sys.exit(f"--offline but {path} is missing; run once online first")
        return open(path, encoding="utf-8", errors="replace").read()
    req = urllib.request.Request(BASE + name, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=120) as resp:
        body = resp.read().decode("utf-8", "replace")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(body)
    return body


class TocParser(HTMLParser):
    """Reads mdBook's sidebar and keeps the nesting depth of each link."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.items: list = []
        self._cap = None
        self._buf: list = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "ol":
            self.depth += 1
        elif tag == "a" and "href" in a:
            self._cap = (a["href"], self.depth)
            self._buf = []

    def handle_endtag(self, tag):
        if tag == "ol":
            self.depth -= 1
        elif tag == "a" and self._cap:
            href, depth = self._cap
            title = " ".join("".join(self._buf).split())
            self.items.append((depth, href, title))
            self._cap = None

    def handle_data(self, data):
        if self._cap:
            self._buf.append(data)


NUM_PREFIX = re.compile(r"^\s*(\d+\.(?:\d+\.)?|Appendix)\s*")
TAG_RE = re.compile(r"<[^>]+>")


def text_of(fragment: str) -> str:
    fragment = re.sub(r"<script.*?</script>", " ", fragment, flags=re.S | re.I)
    fragment = re.sub(r"<style.*?</style>", " ", fragment, flags=re.S | re.I)
    return htmllib.unescape(TAG_RE.sub(" ", fragment))


def clean_title(raw: str) -> tuple:
    """'4.1. What is Ownership?' -> ('4.1', 'What is Ownership?')."""
    title = " ".join(htmllib.unescape(TAG_RE.sub("", raw)).split())
    m = re.match(r"^(\d+\.\d+\.|\d+\.)\s*(.*)$", title)
    if m:
        num = m.group(1).rstrip(".")
        return num, m.group(2).strip()
    return "", title


def measure(page: str) -> dict:
    code_blocks = re.findall(r"<pre[^>]*>(.*?)</pre>", page, re.S | re.I)
    code_lines = 0
    code_words = 0
    for block in code_blocks:
        plain = htmllib.unescape(TAG_RE.sub(" ", block))
        lines = [ln for ln in plain.splitlines() if ln.strip()]
        code_lines += len(lines)
        code_words += len(plain.split())
    prose_source = re.sub(r"<pre[^>]*>.*?</pre>", " ", page, flags=re.S | re.I)
    prose = text_of(prose_source)
    prose_words = len(prose.split())
    # 220 wpm for prose, plus time to actually read code at ~6 lines/min.
    minutes = max(1, round(prose_words / 220 + code_lines / 6))
    return {
        "words": prose_words,
        "codeLines": code_lines,
        "codeBlocks": len(code_blocks),
        "minutes": minutes,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true")
    args = ap.parse_args()

    toc_raw = fetch("toc.html", args.offline)
    print_raw = fetch("print.html", args.offline)

    parser = TocParser()
    parser.feed(toc_raw)
    toc = [(d, h, t) for d, h, t in parser.items if h.endswith(".html")]
    if not toc:
        sys.exit("could not read the table of contents")

    pages = re.split(r'<div style="break-before: page;[^"]*"></div>', print_raw)
    pages = [p for p in pages if "<h1" in p]
    if len(pages) != len(toc):
        print(f"warning: {len(pages)} pages vs {len(toc)} toc entries; "
              "matching by order", file=sys.stderr)

    chapters: list = []
    current = None
    total_words = 0
    total_minutes = 0
    for idx, (depth, href, raw_title) in enumerate(toc):
        num, title = clean_title(raw_title)
        page = pages[idx] if idx < len(pages) else ""
        stats = measure(page)
        entry = {
            "num": num,
            "title": title,
            "href": href,
            "depth": depth,
            **stats,
        }
        total_words += stats["words"]
        total_minutes += stats["minutes"]
        if depth <= 1:
            current = {
                "num": num,
                "title": title,
                "href": href,
                "sections": [],
                **stats,
            }
            chapters.append(current)
        else:
            if current is None:
                current = {"num": "", "title": "Front matter", "href": href,
                           "sections": [], "words": 0, "codeLines": 0,
                           "codeBlocks": 0, "minutes": 0}
                chapters.append(current)
            current["sections"].append(entry)

    # Chapter number for appendix-like groups ("22. Appendix") stays as text.
    payload = {
        "source": {
            "title": "The Rust Programming Language",
            "url": BASE,
            "license": "MIT OR Apache-2.0",
            "fetched": date.today().isoformat(),
        },
        "stats": {
            "pages": len(toc),
            "chapters": len(chapters),
            "words": total_words,
            "minutes": total_minutes,
            "hours": round(total_minutes / 60, 1),
        },
        "chapters": chapters,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)
    print(f"wrote {OUT}: {payload['stats']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
