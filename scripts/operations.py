"""Compare isolated apps without and with a reviewed development companion."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import tempfile

from scripts.updates import ROOT

BUNDLERS = ("esbuild", "metro")
TARGETS = {"zustand", "react-native-video", "@react-native-async-storage/async-storage"}


def inspect_report(data, bundler, receipt):
    meta, rows = data["meta"], data["results"]
    if (meta.get("pair") != receipt or meta.get("bundler") != bundler or
            not meta.get("complete") or not meta.get("operations") or
            len(rows) != len(TARGETS) or {r["name"] for r in rows} != TARGETS):
        raise ValueError("Incomplete operation matrix or different package pair")
    failures = []
    pins = {}
    portable = set()
    for row in rows:
        name, control = row["name"], row["control"]
        pins[name] = row["version"]
        if (not pins[name] or control["name"] != name or control["version"] != pins[name]
                or control["operation"]["status"] not in ("passed", "failed")):
            raise ValueError("Unmatched control for " + name)
        if row["issues"]:
            failures.append(name + " — " + ", ".join(row["issues"]))
        elif (row["operation"]["status"] != "passed" or
              any(item["operation"]["cleanup"] != "passed" for item in (row, control))):
            failures.append(name + " — incomplete operation or cleanup")
        elif (receipt.get("name") and "provider" in row and row["provider"] in (None, receipt["name"])
              and control["provider"] is None and control["operation"]["status"] == "passed"):
            steps = row["operation"]["steps"]
            if steps and control["operation"]["steps"] == steps:
                portable.add((name, pins[name], tuple(steps), row["provider"]))
    return pins, failures, portable


def removal_note(summary):
    candidates = summary["reviewRemoval"]
    if not candidates:
        return ""
    return ("Review whether the companion is still needed for " + ", ".join(candidates) +
            ". The same operation and cleanup passed without it in both bundlers. "
            "Check other consumers and device behavior before removing a binding.")


def run_operations(scanner, pair, output=ROOT / "reports" / "operations"):
    scanner, pair = scanner.resolve(), pair.resolve()
    receipt = json.loads((pair / "verified.json").read_text())
    output.mkdir(parents=True, exist_ok=True)
    report = Path(tempfile.mkdtemp(prefix="run-", dir=output))
    print("Operation reports in", report, flush=True)

    def check(bundler):
        folder = report / bundler
        folder.mkdir()
        command = ["node", "scripts/library-scan.mjs", "--operations", "--pair=" + str(pair),
                   "--bundler=" + bundler, "--out=" + str(folder), "--work=" + str(folder / "work")]
        if os.environ.get("ROKU_STORE"):
            command.append("--store=" + str(Path(os.environ["ROKU_STORE"]).resolve()))
        try:
            with (folder / "scan.log").open("w") as log:
                result = subprocess.run(command, cwd=scanner, stdout=log, stderr=subprocess.STDOUT,
                                        timeout=1200)
            data = json.loads((folder / "results.json").read_text())
            pins, failures, portable = inspect_report(data, bundler, receipt)
            if result.returncode and not failures:
                failures.append("Scanner exited with code " + str(result.returncode))
            return pins, failures, portable
        except (OSError, KeyError, TypeError, ValueError, subprocess.TimeoutExpired) as error:
            return {}, ["Could not validate the scan. See scan.log (" + str(error) + ")"], set()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = dict(zip(BUNDLERS, pool.map(check, BUNDLERS)))
    failures = [f"{b} — {msg}" for b, (_, issues, _) in results.items() for msg in issues]
    pins = results["esbuild"][0]
    if pins != results["metro"][0]:
        failures.append("The two bundlers did not verify the same library versions.")
    matched = set() if failures else results["esbuild"][2] & results["metro"][2]
    summary = {"pair": receipt, "versions": {b: pins for b, (pins, _, _) in results.items()},
               "unchanged": sorted(name for name, _, _, provider in matched if provider is None),
               "reviewRemoval": sorted(name for name, _, _, provider in matched if provider is not None),
               "failures": failures, "deviceQualified": False}
    (report / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    lines = ["# Library operation checks", "", "Development pair `" + receipt["version"] + "`.",
             "", "Recording host only. Playback, audio and persistence still need device checks.", ""]
    lines.extend(["- " + issue for issue in failures] or [
        "Both bundlers passed the paired checks, including the expected control behavior."])
    if summary["unchanged"]:
        lines.extend(["", "Both bundlers ran the tested operation and cleanup without a provider for " +
                      ", ".join(summary["unchanged"]) + "."])
    if note := removal_note(summary):
        lines.extend(["", note])
        print(note)
    for b in BUNDLERS:
        target = "REPORT.md" if (report / b / "REPORT.md").exists() else "scan.log"
        lines.append(f"\n[{b} details]({b}/{target})")
    (report / "summary.md").write_text("\n".join(lines) + "\n")
    if failures:
        raise ValueError("\n".join(failures))
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scanner", type=Path, help="Reviewed renderer checkout with operation probes")
    parser.add_argument("pair", type=Path, help="Directory containing verified.json and both archives")
    args = parser.parse_args()
    print(run_operations(args.scanner, args.pair) / "summary.md")
