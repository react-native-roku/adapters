"""Produce one tested update for review, without editing the checkout."""
import argparse
import difflib
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from scripts.operations import removal_note, run_operations
from scripts.retarget import digest
from scripts.registry import check_registry, summary as registry_summary
from scripts.updates import ROOT, scan, patch_updates, LIBRARIES, DEVELOPMENT

OUTPUT = ROOT / "reports" / "weekly"
MATRIX = "compatibility/matrix.json"
FILES = [MATRIX, "fixtures/candidate/rn/pnpm-lock.yaml", "fixtures/candidate/tv/pnpm-lock.yaml"]


def review_diff(before, after):
    return "".join("".join(difflib.unified_diff(
        before[name].splitlines(True), after[name].splitlines(True),
        fromfile="a/" + name, tofile="b/" + name)) for name in FILES)


def validate(matrix, run=subprocess.run, renderer=None, scan_root=None, notes=None):
    before = {file: (ROOT / file).read_text() for file in FILES}
    with tempfile.TemporaryDirectory(prefix="roku-weekly-") as directory:
        scratch = Path(directory)
        if renderer:
            # Pack only tracked adapter sources from the reviewed checkout.
            subprocess.run(["git", "diff", "--quiet", "HEAD", "--"], cwd=ROOT, check=True)
            subprocess.run(["git", "clone", "--quiet", "--no-hardlinks", str(ROOT), str(scratch)], check=True)
            subprocess.run(["git", "remote", "remove", "origin"], cwd=scratch, check=True)
        else:
            for folder in ("compatibility", "scripts", "test", "adapters", "fixtures", "patches", "pilot"):
                shutil.copytree(ROOT / folder, scratch / folder, ignore=shutil.ignore_patterns("__pycache__"))
            for file in ("package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"):
                shutil.copyfile(ROOT / file, scratch / file)
        (scratch / MATRIX).write_text(json.dumps(matrix, indent=2) + "\n")

        def check(*args):
            print("Running", *args, flush=True)
            run(args, cwd=scratch, check=True, timeout=1200)

        check("pnpm", "install", "--frozen-lockfile", "--ignore-scripts")
        check("node", "scripts/fixture.mjs", "lock", "candidate")
        after = {file: (scratch / file).read_text() for file in FILES}
        check("pnpm", "test")
        check("node", "scripts/fixture.mjs", "audit", "candidate")
        for host in ("rn", "tv"):
            check("node", "scripts/fixture.mjs", "check", "candidate", host)
        if renderer:
            check("node", "scripts/fixture.mjs", "companion", str(renderer), "all", "candidate")
            if scan_root:
                receipts = list((scratch / "reports/companion").glob("*/verified.json"))
                if len(receipts) != 1 or json.loads(receipts[0].read_text())["profile"] != "candidate":
                    raise ValueError("Expected one freshly verified candidate pair")
                report = run_operations(scan_root, receipts[0].parent, OUTPUT / "operations")
                if notes is not None:
                    summary = json.loads((report / "summary.json").read_text())
                    if summary.get("unchanged"):
                        notes.append("Verified without a binding on both bundlers for the tested operation — " +
                                     ", ".join(summary["unchanged"]))
                    note = removal_note(summary)
                    if note:
                        notes.append(note)
        if after != {file: (scratch / file).read_text() for file in FILES}:
            raise ValueError("Candidate inputs changed during validation")
        return review_diff(before, after)


def dashboard(rows, changes, status):
    lines = ["# Roku adapter maintenance", "", status, "",
             "## Companion patches", ""]
    for row in changes:
        lines.append("- " + row["name"] + " → " + row["target"])
    if not changes:
        lines.append("No eligible patch changes.")
    findings = []
    handoffs = {}
    for row in changes + rows:
        signals = []
        if support := row.get("upstreamRoku"):
            if support["declarationChanged"]:
                signals.append("package declaration changed")
            if support["addedFiles"]:
                count = len(support["addedFiles"])
                signals.append(f"{count} new Roku source file" + ("s" if count != 1 else ""))
        if row.get("changedOverrides"):
            paths = ", ".join(f"`{path}`" for path in row["changedOverrides"])
            signals.append("changes to files we replace — " + paths)
        if signals:
            handoffs[(row["name"], row["target"])] = ", ".join(signals)
        for category, label in (("blockers", "Incompatible"), ("review", "Review")):
            for item in row.get("contract", {}).get(category, []):
                finding = f'- {label} — {row["name"]} {row["target"]} — {item}'
                if finding not in findings:
                    findings.append(finding)
    if handoffs:
        lines += ["", "## Review upstream Roku support", "",
                  "Inspect the archive before testing the same operation without the local replacement.",
                  "Keep rollback available. See `upstream.json` for paths.", ""]
        for (name, version), signals in handoffs.items():
            lines.append(f"- {name} {version} — {signals}")
    if findings:
        lines += ["", "## Upstream contract changes", "", *findings]
    lines += ["", "## Other upstream releases", "",
              "Review these when their features or fixes are needed. The published baseline stays pinned.",
              "", "| Group | Library | Tested input | Latest | Changes to inspect |",
              "|---|---|---|---|---|"]
    for r in rows:
        pin = r["base"]
        if r["target"] == pin or any(
                u["name"] == r["name"] and u["target"] == r["target"] for u in changes):
            continue
        fields = r["fields"] + [str(len(r["files"])) + " source or declaration files"]
        lines.append(f'| {r["group"]} | {r["name"]} | {pin} | {r["target"]} | {", ".join(fields)} |')
    lines += ["", "These checks cover builds and host behavior. Hardware qualification is separate.", ""]
    return "\n".join(lines)


def check_inputs(renderer, scan_root):
    if scan_root and (not renderer or not (scan_root / "scripts/library-scan.mjs").is_file()):
        raise ValueError("Use --scan-root with --companion and a reviewed renderer checkout")
    if not renderer:
        return
    pin = json.loads((ROOT / "compatibility/catalog.json").read_text())["developmentRenderer"]
    if not renderer.is_file() or digest(renderer.read_bytes()) != pin["integrity"]:
        raise ValueError("Provide the renderer archive pinned in compatibility/catalog.json")
    if scan_root:
        def git(*args):
            return subprocess.check_output(["git", *args], cwd=scan_root, text=True).strip()

        if git("rev-parse", "HEAD") != pin["commit"] or git("status", "--porcelain"):
            raise ValueError("Use a clean scanner checkout at the pinned renderer commit")


def main(renderer=None, scan_root=None):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name in ("review.patch", "summary.md", "upstream.json", "registry.json", "ownership.json"):
        (OUTPUT / name).unlink(missing_ok=True)
    rows, patches, releases = [], [], []
    matrix = json.loads((ROOT / MATRIX).read_text())
    current = dict(matrix["candidate"])
    status = "Could not verify local inputs. No patch was prepared."
    ownership = ""
    try:
        ownership = subprocess.check_output(
            ["node", "scripts/ownership.mjs", "--weekly", str(OUTPUT / "ownership.json")],
            cwd=ROOT, text=True)
        check_inputs(renderer, scan_root)
        status = "Registry comparison failed. No patch was prepared."
        try:
            releases = check_registry()
        except ValueError as error:
            status += " " + str(error)
            raise
        (OUTPUT / "registry.json").write_text(json.dumps(releases, indent=2) + "\n")
        status = "Upstream comparison failed. No patch was prepared."
        rows, patches = scan({}, expanded=bool(renderer))
        (OUTPUT / "upstream.json").write_text(json.dumps(
            {"latest": rows, "eligible": patches}, indent=2) + "\n")
        if any(r.get("patchApplies") is False for r in rows):
            status = "CSS Interop requires manual patch review."
            raise ValueError(status)
        if any(row.get("contract", {}).get("blockers") for row in patches):
            status = "A proposed patch changes a required API or file. No patch was prepared."
            raise ValueError(status)
        patch_updates(patches, matrix)
        if matrix["candidate"] == current:
            status = "No patch to review. The current candidate stays pinned."
        else:
            status = "Candidate checks failed. Keep the current pins and inspect the failing step."
            try:
                notes = []
                diff = validate(matrix, renderer=renderer, scan_root=scan_root, notes=notes)
            except ValueError as error:
                status += "\n\n" + str(error)
                raise
            subprocess.run(["git", "apply", "--check", "-"], input=diff, cwd=ROOT, text=True, check=True)
            (OUTPUT / "review.patch").write_text(diff)
            status = "Both hosts passed. Inspect `review.patch` before applying it to the candidate."
            if notes:
                status += "\n\n" + "\n".join(notes)
    finally:
        scope = (f"{len(LIBRARIES.keys() | DEVELOPMENT.keys())} companion targets with the local renderer" if renderer else
                 f"{len(LIBRARIES)} companion targets with the released preview")
        summary = dashboard(rows, patches, "Patch review covers " + scope + ".\n\n" + status)
        if releases:
            summary += "\n## Published packages\n\n" + registry_summary(releases) + " See `registry.json` for each tag.\n"
        if ownership:
            summary += "\n" + ownership
        (OUTPUT / "summary.md").write_text(summary)
        print(summary)
        if os.environ.get("GITHUB_STEP_SUMMARY"):
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
                out.write(summary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--companion", nargs="?", const="reports/renderer.tgz", type=Path)
    parser.add_argument("--scan-root", type=Path, help="Also run paired operation checks on a new candidate")
    args = parser.parse_args()
    main(args.companion.resolve() if args.companion else None, args.scan_root)
