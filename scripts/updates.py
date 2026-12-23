"""Compare upstream releases without installing or executing candidate code."""
import argparse
import base64
import difflib
import hashlib
import io
import json
import os
import re
import subprocess
import tarfile
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
PACKAGES = json.loads((ROOT / "compatibility/catalog.json").read_text())["packages"]
LIBRARIES = json.loads((ROOT / "adapters/libraries.json").read_text())
DEVELOPMENT = json.loads((ROOT / "pilot/libraries.json").read_text())["libraries"]
CSS = "react-native-css-interop"
FIELDS = ("exports", "main", "react-native", "types", "peerDependencies",
          "peerDependenciesMeta", "dependencies", "engines", "codegenConfig")
REGISTRY = "https://registry.npmjs.org/"
PATCH_FILES = ["src/runtime/native/" + name + ".ts" for name in
               ("api", "appearance-observables", "native-interop", "platform")]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError("Unexpected registry redirect")


def download(url, limit):
    if not url.startswith(REGISTRY):
        raise ValueError("Unexpected registry")
    with urllib.request.build_opener(NoRedirect).open(url, timeout=60) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("Download exceeds limit")
    return data


def metadata(name, version):
    url = REGISTRY + quote(name, safe="@") + "/" + version
    data = json.loads(download(url, 8 << 20))
    if (data["name"] != name or not re.fullmatch(r"\d+\.\d+\.\d+", data["version"])
            or version not in ("latest", data["version"])):
        raise ValueError("Unexpected package identity " + name)
    return data


def patched_css(files):
    """Apply only the checked-in diff to a disposable copy of the known source files."""
    with tempfile.TemporaryDirectory() as tmp:
        for name in PATCH_FILES:
            if name in files:
                dest = Path(tmp, name)
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(files[name])
        env = {**os.environ, "GIT_CEILING_DIRECTORIES": str(Path(tmp).resolve().parent)}
        result = subprocess.run(["git", "apply", str(ROOT / "patches/css-interop.patch")],
                                capture_output=True, cwd=tmp, env=env)
        if result.returncode:
            return None
        paths = [p for p in Path(tmp).rglob("*") if p.is_symlink() or p.is_file()]
        if any(p.is_symlink() for p in paths) or {str(p.relative_to(tmp)) for p in paths} != set(PATCH_FILES):
            raise ValueError("Review the files touched by the CSS Interop patch")
        return {name: Path(tmp, name).read_bytes() for name in PATCH_FILES}


CONTRACT_FILES = {
    "react-native-video": {"src/Video.tsx", "src/index.ts",
                           "src/specs/NativeVideoManager.ts", "src/specs/VideoNativeComponent.ts",
                           "lib/index.d.ts"},
    "@react-native-async-storage/async-storage": {"src/NativeAsyncStorageModule.ts",
                                               "src/AsyncStorage.native.ts", "src/RCTAsyncStorage.ts"},
}


def contract_changes(name, before, after):
    run = subprocess.run(["node", "scripts/contracts.mjs"], cwd=ROOT,
                         input=json.dumps(dict(name=name, before=before, after=after)), text=True,
                         stdout=subprocess.PIPE, timeout=30, check=True)
    return json.loads(run.stdout)


def override_sources(name):
    """Watch the runtime files hidden by our file overrides, including the development pilot."""
    spec = LIBRARIES.get(name) or DEVELOPMENT.get(name, {})
    variants = ("", ".roku", ".tv") + ((".native",) if spec.get("nativeFiles", True) else ())
    return {key + variant + ext for key in spec.get("files", {})
            for variant in variants for ext in (".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs")}


def inspect_archive(meta, expected, contracts=None):
    data = download(meta["dist"]["tarball"], 80 << 20)
    if "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode() != expected:
        raise ValueError("Integrity mismatch " + meta["name"])
    files, hashes, size = {}, {}, 0
    roku_files = set()
    overrides = override_sources(meta["name"])
    with tarfile.open(fileobj=io.BytesIO(data), mode="r|gz") as archive:
        for i, member in enumerate(archive):
            size += member.size
            if i > 30000 or size > 512 << 20:
                raise ValueError("Archive exceeds limit")
            if not member.isfile() or not member.name.startswith("package/"):
                continue
            name = member.name[8:]
            if re.search(r"\.roku\.[cm]?[jt]sx?$", name):
                roku_files.add(name)
            content = None
            if contracts is not None and name in CONTRACT_FILES.get(meta["name"], ()):
                if name in contracts or member.size > 2 << 20:
                    raise ValueError("Unexpected contract file " + name)
                content = archive.extractfile(member).read()
                contracts[name] = content.decode()
            if name in PATCH_FILES or name == "package.json":
                files[name] = archive.extractfile(member).read()
            if name in overrides or name.endswith(".d.ts") or (name.startswith("src/") and
                    re.search(r"(?:Native|[Ss]pec|[Mm]odule).*\.[jt]sx?$", name)):
                hashes[name] = hashlib.sha256(content if content is not None else archive.extractfile(member).read()).hexdigest()
    pkg = json.loads(files["package.json"])
    if (pkg["name"], pkg["version"]) != (meta["name"], meta["version"]):
        raise ValueError("Archive identity mismatch")
    patch = patched_css(files) is not None if pkg["name"] == CSS else None
    return hashes, patch, pkg.get("react-native-roku"), roku_files


def changed(a, b):
    return sorted(k for k in a.keys() | b.keys() if a.get(k) != b.get(k))


def version_tuple(value):
    return tuple(map(int, value.split(".")))


def eligible_patch(history, current, now):
    """Track the supported minor even after npm latest moves to another line."""
    floor = version_tuple(current)
    choices = []
    for version, published in history.get("time", {}).items():
        if not re.fullmatch(r"\d+\.\d+\.\d+", version):
            continue
        key = version_tuple(version)
        if key[:2] != floor[:2] or key <= floor:
            continue
        if version not in history["versions"] or history["versions"][version].get("deprecated"):
            continue
        if datetime.fromisoformat(published.replace("Z", "+00:00")) <= now - timedelta(days=7):
            choices.append(version)
    return max(choices, key=version_tuple, default=None)


def patch_candidate(row, matrix):
    name = row["name"]
    current = matrix["candidate"].get(name, {}).get("version", row["base"])
    history = json.loads(download(REGISTRY + quote(name, safe="@"), 48 << 20))
    target = eligible_patch(history, current, datetime.now(timezone.utc))
    if not target:
        return None
    candidate = row if row["target"] == target else compare((name, target), matrix["candidate"].get(name))
    if candidate["integrity"] != history["versions"][target]["dist"]["integrity"]:
        raise ValueError("Registry digest changed for " + name)
    candidate["companion"] = row["companion"]
    return candidate


def compare(item, current=None):
    name, version = item
    pin = PACKAGES[name]
    if current:
        pin = dict(pin, upstream=current["version"], integrity=current["integrity"])
    old = metadata(name, pin["upstream"])
    if old["dist"]["integrity"] != pin["integrity"]:
        raise ValueError("Baseline integrity changed for " + name)
    new = metadata(name, version)
    group = {"expo": "Expo SDK", "react-native-reanimated": "Reanimated and Worklets",
             "nativewind": "NativeWind"}.get(pin["repo"], pin["repo"])
    row = dict(name=name, group=group, base=old["version"], target=new["version"],
               integrity=new["dist"]["integrity"], companion=name in LIBRARIES,
               fields=[k for k in FIELDS if old.get(k) != new.get(k)], files=[])
    if old["version"] != new["version"] or name == CSS:
        previous, proposed = {}, {}
        original = inspect_archive(old, pin["integrity"], previous)
        before, patch, declaration, platform_files = original
        if patch is False:
            raise ValueError("CSS Interop base patch no longer applies")
        updated = original if old["version"] == new["version"] else inspect_archive(new, row["integrity"], proposed)
        after, patch, next_declaration, next_files = updated
        # A platform file can be an example. Only operation checks can justify retiring a provider.
        if declaration != next_declaration or next_files - platform_files:
            row["upstreamRoku"] = {
                "declarationChanged": declaration != next_declaration,
                "addedFiles": sorted(next_files - platform_files),
            }
        row["files"] = changed(before, after)
        # A successful build can conceal changes in the original file we replaced.
        overridden = sorted(override_sources(name).intersection(row["files"]))
        if overridden:
            row["changedOverrides"] = overridden
        if name in CONTRACT_FILES:
            row["contract"] = contract_changes(name, previous, proposed)
        if patch is not None:
            row["patchApplies"] = patch
    return row


def patch_updates(rows, matrix):
    """Propose only forward patch bumps within the reviewed companion line."""
    for row in rows:
        if not row["companion"] or row.get("contract", {}).get("blockers"):
            continue
        name = row["name"]
        current = matrix["candidate"].get(name, {}).get("version", row["base"])
        before = tuple(map(int, current.split(".")))
        after = tuple(map(int, row["target"].split(".")))
        if before[:2] == after[:2] and after > before:
            matrix["candidate"][name] = {"version": row["target"], "integrity": row["integrity"]}


def candidate_patch(rows):
    path = "compatibility/matrix.json"
    original = (ROOT / path).read_text()
    matrix = json.loads(original)
    patch_updates(rows, matrix)
    updated = json.dumps(matrix, indent=2) + "\n"
    return "".join(difflib.unified_diff(original.splitlines(True), updated.splitlines(True),
                                        fromfile="a/" + path, tofile="b/" + path))


def scan(targets, expanded=False):
    matrix = json.loads((ROOT / "compatibility/matrix.json").read_text())
    # The released fixture uses scoped copies for the extra development peers.
    active = LIBRARIES.keys() | DEVELOPMENT.keys() if expanded else LIBRARIES.keys()

    def compare_input(item):
        name = item[0]
        return compare(item, matrix["candidate"].get(name) if name in active else None)

    with ThreadPoolExecutor(max_workers=3) as pool:
        rows = sorted(pool.map(compare_input, (targets or dict.fromkeys(PACKAGES, "latest")).items()),
                      key=lambda r: (r["group"], r["name"]))
        if expanded:
            for row in rows:
                if row["name"] in DEVELOPMENT:
                    row["companion"] = True
        if targets:
            return rows, rows
        patches = pool.map(lambda row: patch_candidate(row, matrix),
                           [row for row in rows if row["companion"]])
        return rows, [r for r in patches if r]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("targets", nargs="*", help="name@x.y.z, default all latest")
    args = parser.parse_args()
    targets = {}
    for spec in args.targets:
        name, _, version = spec.rpartition("@")
        if name not in PACKAGES or name in targets or not re.fullmatch(r"\d+\.\d+\.\d+", version):
            parser.error("Expected one exact version per known library")
        targets[name] = version
    report = ROOT / "reports"
    report.mkdir(exist_ok=True)
    for file in ("updates.json", "proposal.json", "candidate.patch"):
        (report / file).unlink(missing_ok=True)
    rows, patches = scan(targets)
    for row in rows:
        if row.get("changedOverrides"):
            print(row["name"], row["target"], "Review replaced upstream files", row["changedOverrides"])
        if row.get("upstreamRoku"):
            print(row["name"], row["target"], "Review upstream Roku support", row["upstreamRoku"])
        if row.get("contract"):
            print(row["name"], row["contract"])
        if row["base"] != row["target"] or "patchApplies" in row:
            print(row["group"], row["name"], row["base"], "->", row["target"],
                  "companion" if row["companion"] else "scoped", ", ".join(row["fields"]),
                  len(row["files"]), "changed declarations or native source files",
                  "patch=" + str(row.get("patchApplies", "n/a")))
    proposal = {r["name"]: dict(version=r["target"], integrity=r["integrity"])
                for r in patches if r["companion"] and r["base"] != r["target"]
                and not r.get("contract", {}).get("blockers")}
    (report / "updates.json").write_text(json.dumps(rows, indent=2) + "\n")
    (report / "proposal.json").write_text(json.dumps(proposal, indent=2) + "\n")
    (report / "candidate.patch").write_text(candidate_patch(patches))
    print("Compared", len(rows), "packages. Review proposals before changing the matrix.")
    if any(r.get("patchApplies") is False for r in rows):
        raise SystemExit("CSS Interop patch requires manual review")


if __name__ == "__main__":
    main()
