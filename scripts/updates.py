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
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
PACKAGES = json.loads((ROOT / "compatibility/catalog.json").read_text())["packages"]
LIBRARIES = json.loads((ROOT / "adapters/libraries.json").read_text())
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


def patch_applies(files):
    with tempfile.TemporaryDirectory() as tmp:
        for name in PATCH_FILES:
            if name in files:
                dest = Path(tmp, name)
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(files[name])
        env = {**os.environ, "GIT_CEILING_DIRECTORIES": str(Path(tmp).resolve().parent)}
        result = subprocess.run(["git", "apply", "--check", str(ROOT / "patches/css-interop.patch")],
                                capture_output=True, cwd=tmp, env=env)
        return result.returncode == 0


def inspect_archive(meta, expected):
    data = download(meta["dist"]["tarball"], 80 << 20)
    if "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode() != expected:
        raise ValueError("Integrity mismatch " + meta["name"])
    files, hashes, size = {}, {}, 0
    with tarfile.open(fileobj=io.BytesIO(data), mode="r|gz") as archive:
        for i, member in enumerate(archive):
            size += member.size
            if i > 30000 or size > 512 << 20:
                raise ValueError("Archive exceeds limit")
            if not member.isfile() or not member.name.startswith("package/"):
                continue
            name = member.name[8:]
            if name in PATCH_FILES or name == "package.json":
                files[name] = archive.extractfile(member).read()
            if name.endswith(".d.ts") or (name.startswith("src/") and
                    re.search(r"(?:Native|[Ss]pec|[Mm]odule).*\.[jt]sx?$", name)):
                hashes[name] = hashlib.sha256(archive.extractfile(member).read()).hexdigest()
    pkg = json.loads(files["package.json"])
    if (pkg["name"], pkg["version"]) != (meta["name"], meta["version"]):
        raise ValueError("Archive identity mismatch")
    return hashes, patch_applies(files) if pkg["name"] == CSS else None


def changed(a, b):
    return sorted(k for k in a.keys() | b.keys() if a.get(k) != b.get(k))


def compare(item):
    name, version = item
    pin = PACKAGES[name]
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
        before, patch = inspect_archive(old, pin["integrity"])
        if patch is False:
            raise ValueError("CSS Interop base patch no longer applies")
        after, patch = (before, patch) if old["version"] == new["version"] else inspect_archive(new, row["integrity"])
        row["files"] = changed(before, after)
        if patch is not None:
            row["patchApplies"] = patch
    return row


def patch_updates(rows, matrix):
    """Propose only forward patch bumps within the reviewed companion line."""
    for row in rows:
        if not row["companion"]:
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
    if not targets:
        targets = dict.fromkeys(PACKAGES, "latest")
    with ThreadPoolExecutor(max_workers=3) as pool:
        rows = sorted(pool.map(compare, targets.items()), key=lambda r: (r["group"], r["name"]))
    report = ROOT / "reports"
    report.mkdir(exist_ok=True)
    for row in rows:
        if row["base"] != row["target"] or "patchApplies" in row:
            print(row["group"], row["name"], row["base"], "->", row["target"],
                  "companion" if row["companion"] else "scoped", ", ".join(row["fields"]),
                  len(row["files"]), "changed declarations or native source files",
                  "patch=" + str(row.get("patchApplies", "n/a")))
    proposal = {r["name"]: dict(version=r["target"], integrity=r["integrity"])
                for r in rows if r["companion"] and r["base"] != r["target"]}
    (report / "updates.json").write_text(json.dumps(rows, indent=2) + "\n")
    (report / "proposal.json").write_text(json.dumps(proposal, indent=2) + "\n")
    (report / "candidate.patch").write_text(candidate_patch(rows))
    print("Compared", len(rows), "packages. Review proposals before changing the matrix.")
    if any(r.get("patchApplies") is False for r in rows):
        raise SystemExit("CSS Interop patch requires manual review")


if __name__ == "__main__":
    main()
