"""Manual network audit. Run python scripts/check_directory_links.py with curl installed."""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


def links():
    for path in sorted((Path(__file__).resolve().parents[1] / "app").glob("schools_*.json")):
        for school in json.loads(path.read_text(encoding="utf-8")):
            for resource in school["resources"]:
                yield school["id"], resource["topic"], resource["url"]


def check(link):
    school, topic, url = link
    result = subprocess.run(
        ["curl", "--silent", "--location", "--proto", "=http,https",
         "--max-time", "25", "--retry", "1", "--output", "/dev/null",
         "--write-out", "%{http_code}", "--", url],
        capture_output=True, text=True,
    )
    if result.returncode or result.stdout != "200":
        return f"{school} {topic} HTTP {result.stdout} curl={result.returncode} {url}"


def main():
    entries = list(links())
    failures = 0
    with ThreadPoolExecutor(max_workers=10) as pool:
        for error in pool.map(check, entries):
            if error:
                failures += 1
                print(error, flush=True)
    print(f"{len(entries)} links checked, {failures} failed")
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
