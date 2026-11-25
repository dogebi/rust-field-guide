#!/usr/bin/env python3
"""Publish index.html to the dogebi.github.io hub without cloning it.

The hub repository carries ~168 MB of other projects, so a clone is wasteful.
This walks the Git data API instead: blob -> tree (on top of the current
commit) -> commit -> ref update. Every step is checked, and the final ref is
verified to point at the new commit.

    python3 tools/deploy_pages.py --dry-run
    python3 tools/deploy_pages.py
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import subprocess
import sys
from typing import Optional

OWNER = "dogebi"
REPO = "dogebi.github.io"
BRANCH = "master"
FOLDER = "rust-field-guide"
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PAGE = os.path.join(ROOT, "index.html")
LIVE = f"https://{OWNER}.github.io/{FOLDER}/"


def gh(args: list, stdin: Optional[str] = None) -> str:
    proc = subprocess.run(["gh", *args], input=stdin, capture_output=True, text=True)
    if proc.returncode != 0:
        raise SystemExit(f"gh {' '.join(args)} failed:\n{proc.stderr.strip()}")
    return proc.stdout


def api(path: str, method: Optional[str] = None, payload: Optional[dict] = None):
    args = ["api", path]
    if method:
        args += ["-X", method]
    body = None
    if payload is not None:
        args += ["--input", "-"]
        body = json.dumps(payload)
    out = gh(args, body)
    return json.loads(out) if out.strip() else {}


def remote_digest() -> str:
    """SHA of the currently published file, or '' when it does not exist yet."""
    try:
        data = api(f"repos/{OWNER}/{REPO}/contents/{FOLDER}/index.html?ref={BRANCH}")
    except SystemExit:
        return ""
    return data.get("sha", "")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if not os.path.exists(PAGE):
        sys.exit("index.html missing - run tools/build.py first")
    raw = open(PAGE, "rb").read()
    if len(raw) < 10_000:
        sys.exit("index.html looks too small; refusing to publish")
    text = raw.decode("utf-8", "replace")
    if "Rust 필드 가이드" not in text:
        sys.exit("index.html does not look like this project; refusing to publish")

    local_sha = hashlib.sha1(raw).hexdigest()[:10]
    print(f"local: {len(raw) / 1024:.1f} KiB sha1:{local_sha}")

    current = remote_digest()
    print(f"remote: {FOLDER}/index.html " + (f"blob {current[:10]}" if current else "absent"))

    if args.dry_run:
        print("dry run: would commit and update "
              f"{OWNER}/{REPO}:{BRANCH} and publish {LIVE}")
        return 0

    ref = api(f"repos/{OWNER}/{REPO}/git/ref/heads/{BRANCH}")
    parent = ref["object"]["sha"]
    print(f"parent commit: {parent[:10]}")

    blob = api(f"repos/{OWNER}/{REPO}/git/blobs", "POST", {
        "content": base64.b64encode(raw).decode("ascii"),
        "encoding": "base64",
    })
    print(f"blob: {blob['sha'][:10]}")

    tree = api(f"repos/{OWNER}/{REPO}/git/trees", "POST", {
        "base_tree": parent,
        "tree": [{
            "path": f"{FOLDER}/index.html",
            "mode": "100644",
            "type": "blob",
            "sha": blob["sha"],
        }],
    })
    print(f"tree: {tree['sha'][:10]}")

    commit = api(f"repos/{OWNER}/{REPO}/git/commits", "POST", {
        "message": "rust-field-guide: publish study companion",
        "tree": tree["sha"],
        "parents": [parent],
    })
    print(f"commit: {commit['sha'][:10]}")

    api(f"repos/{OWNER}/{REPO}/git/refs/heads/{BRANCH}", "PATCH", {
        "sha": commit["sha"],
        "force": False,
    })

    # Verify the ref really moved and the blob is the one we built.
    check = api(f"repos/{OWNER}/{REPO}/git/ref/heads/{BRANCH}")
    if check["object"]["sha"] != commit["sha"]:
        sys.exit("ref update did not take effect")
    published = api(f"repos/{OWNER}/{REPO}/contents/{FOLDER}/index.html?ref={BRANCH}")
    if published.get("sha") != blob["sha"]:
        sys.exit("published file does not match the built blob")

    print(f"verified: {FOLDER}/index.html = {published['size']} bytes")
    print(f"live (Pages may take a minute): {LIVE}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
