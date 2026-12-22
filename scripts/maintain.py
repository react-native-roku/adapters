"""Produce one tested update for review, without editing the checkout."""
import difflib
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from scripts.updates import ROOT, scan, patch_updates

OUTPUT = ROOT / "reports" / "weekly"
MATRIX = "compatibility/matrix.json"
FILES = [MATRIX, "fixtures/candidate/rn/pnpm-lock.yaml", "fixtures/candidate/tv/pnpm-lock.yaml"]


def review_diff(before, after):
    return "".join("".join(difflib.unified_diff(
        before[name].splitlines(True), after[name].splitlines(True),
        fromfile="a/" + name, tofile="b/" + name)) for name in FILES)


def validate(matrix, run=subprocess.run):
    before = {file: (ROOT / file).read_text() for file in FILES}
    with tempfile.TemporaryDirectory(prefix="roku-weekly-") as directory:
        scratch = Path(directory)
        for folder in ("compatibility", "scripts", "test", "adapters", "fixtures", "patches", "pilot"):
            shutil.copytree(ROOT / folder, scratch / folder, ignore=shutil.ignore_patterns("__pycache__"))
        for file in ("package.json", "pnpm-lock.yaml"):
            shutil.copyfile(ROOT / file, scratch / file)
        (scratch / MATRIX).write_text(json.dumps(matrix, indent=2) + "\n")

        def check(*args):
            print("Running", *args, flush=True)
            run(args, cwd=scratch, check=True, timeout=1200)

        check("node", "scripts/fixture.mjs", "lock", "candidate")
        after = {file: (scratch / file).read_text() for file in FILES}
        check("pnpm", "test")
        check("node", "scripts/fixture.mjs", "audit", "candidate")
        for host in ("rn", "tv"):
            check("node", "scripts/fixture.mjs", "check", "candidate", host)
        if after != {file: (scratch / file).read_text() for file in FILES}:
            raise ValueError("Candidate inputs changed during validation")
        return review_diff(before, after)


def dashboard(rows, candidate, changes, status):
    lines = ["# Roku adapter maintenance", "", status, "",
             "## Companion patches", ""]
    for row in changes:
        lines.append("- " + row["name"] + " → " + row["target"])
    if not changes:
        lines.append("No eligible patch changes.")
    lines += ["", "## Other upstream releases", "",
              "Review these when their features or fixes are needed. The published baseline stays pinned.",
              "", "| Group | Library | Tested input | Latest | Changes to inspect |",
              "|---|---|---|---|---|"]
    for r in rows:
        pin = candidate.get(r["name"], {}).get("version", r["base"])
        if r["target"] in (pin, r["base"]) or any(
                u["name"] == r["name"] and u["target"] == r["target"] for u in changes):
            continue
        fields = r["fields"] + [str(len(r["files"])) + " source or declaration files"]
        lines.append(f'| {r["group"]} | {r["name"]} | {pin} | {r["target"]} | {", ".join(fields)} |')
    lines += ["", "These checks cover builds and host behavior. Hardware qualification is separate.", ""]
    return "\n".join(lines)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name in ("review.patch", "summary.md", "upstream.json"):
        (OUTPUT / name).unlink(missing_ok=True)
    rows, patches = [], []
    matrix = json.loads((ROOT / MATRIX).read_text())
    current = dict(matrix["candidate"])
    status = "Registry comparison failed. No patch was prepared."
    try:
        rows, patches = scan({})
        (OUTPUT / "upstream.json").write_text(json.dumps(
            {"latest": rows, "eligible": patches}, indent=2) + "\n")
        if any(r.get("patchApplies") is False for r in rows):
            status = "CSS Interop requires manual patch review."
            raise ValueError(status)
        patch_updates(patches, matrix)
        if matrix["candidate"] == current:
            status = "No patch to review. The current candidate stays pinned."
        else:
            status = "Candidate checks failed. Keep the current pins and inspect the failing step."
            diff = validate(matrix)
            subprocess.run(["git", "apply", "--check", "-"], input=diff, cwd=ROOT, text=True, check=True)
            (OUTPUT / "review.patch").write_text(diff)
            status = "Both hosts passed. Inspect `review.patch` before applying it to the candidate."
    finally:
        summary = dashboard(rows, current, patches, status)
        (OUTPUT / "summary.md").write_text(summary)
        print(summary)
        if os.environ.get("GITHUB_STEP_SUMMARY"):
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
                out.write(summary)


if __name__ == "__main__":
    main()
