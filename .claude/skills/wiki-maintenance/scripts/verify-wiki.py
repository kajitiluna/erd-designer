#!/usr/bin/env python3
"""Read-only consistency check of the ERD Designer wiki (EN/JP pages, links, images).

Usage: python3 verify-wiki.py <wiki-dir> [--stale <text> ...]

Checks:
  1. Every chapter N has exactly one EN-N and one JP-N page, and their headings
     (level and leading section number) match one to one.
  2. Image references (images/...) are identical between the EN and JP page.
  3. Every [[...|target]] link, every full wiki URL and every image reference resolves.
  4. Images in images/ that no page references.
  5. Optional stale strings (e.g. an old file name) that must no longer appear.
Exit code: 0 when nothing is wrong, 1 otherwise. Nothing is written.
"""
import argparse
import glob
import os
import re
import sys
import urllib.parse

HYPHEN = "‐"  # the dash after EN/JP in page file names is U+2010, not ASCII "-"


def main() -> int:
    args = parse_args()
    os.chdir(args.wiki_dir)
    pages = set(glob.glob("*.md"))
    problems = []
    problems += check_chapter_pairs(pages)
    problems += check_references(pages)
    problems += check_stale(pages, args.stale)
    for problem in problems:
        print(problem)
    print_unused_images(pages)
    print(f"problems: {len(problems)}")
    return 0 if len(problems) == 0 else 1


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Check the consistency of the wiki pages.")
    parser.add_argument("wiki_dir")
    parser.add_argument("--stale", action="append", default=[], help="text that must not appear in any page")
    return parser.parse_args()


def read(page: str) -> str:
    with open(page, encoding="utf-8") as handle:
        return handle.read()


def headings(page: str) -> list[tuple[str, str]]:
    result = []
    for line in read(page).splitlines():
        match = re.match(r"(#{1,3})\s+(\d+(?:\.\d+)?)?", line)
        if match is not None:
            result.append((match.group(1), match.group(2) or ""))
    return result


def image_refs(page: str) -> list[str]:
    return re.findall(r"images/([^)\s\"]+)", read(page))


def check_chapter_pairs(pages: set[str]) -> list[str]:
    problems = []
    numbers = sorted({int(m.group(1)) for page in pages for m in [re.match(rf"EN{HYPHEN}(\d+)\.-", page)] if m})
    for number in numbers:
        english = [page for page in pages if page.startswith(f"EN{HYPHEN}{number}.-")]
        japanese = [page for page in pages if page.startswith(f"JP{HYPHEN}{number}.-")]
        if (len(english) != 1) or (len(japanese) != 1):
            problems.append(f"PAIR      chapter {number}: EN={english} JP={japanese}")
            continue
        if headings(english[0]) != headings(japanese[0]):
            problems.append(f"HEADINGS  chapter {number}: EN {len(headings(english[0]))} vs JP {len(headings(japanese[0]))}")
        if image_refs(english[0]) != image_refs(japanese[0]):
            problems.append(f"IMAGES    chapter {number}: image references differ between EN and JP")
    return problems


def check_references(pages: set[str]) -> list[str]:
    problems = []
    stems = {page[:-3] for page in pages}
    for page in sorted(pages):
        text = read(page)
        for match in re.finditer(r"\[\[(?:[^\]|]*\|)?([^\]]+)\]\]", text):
            target = match.group(1).strip().split("#")[0]
            if (target not in stems) and (target != "Home"):
                problems.append(f"LINK      {page}: [[{target}]]")
        for match in re.finditer(r"wiki/([^)\s\"#]+)", text):
            decoded = urllib.parse.unquote(match.group(1))
            if (decoded + ".md" not in pages) and (decoded != "Home"):
                problems.append(f"URL       {page}: {decoded}")
        for name in image_refs(page):
            if os.path.exists(os.path.join("images", name)) is False:
                problems.append(f"IMAGE     {page}: images/{name} does not exist")
    return problems


def check_stale(pages: set[str], stale_texts: list[str]) -> list[str]:
    problems = []
    for page in sorted(pages):
        text = read(page)
        for stale in stale_texts:
            if stale in text:
                problems.append(f"STALE     {page}: {stale}")
    return problems


def print_unused_images(pages: set[str]) -> None:
    used = {name for page in pages for name in image_refs(page)}
    unused = sorted(set(os.listdir("images")) - used)
    print(f"unused images: {unused}")


if __name__ == "__main__":
    sys.exit(main())
