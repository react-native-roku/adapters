"""Replay a reviewed additive library binding over pinned npm bytes for local QA."""
import argparse
from copy import deepcopy
import gzip
import io
import json
from pathlib import Path
import re
import subprocess
import tarfile

from scripts.retarget import digest
from scripts.updates import ROOT

CATALOG = json.loads((ROOT / "compatibility/catalog.json").read_text())
PEER = "react-native-roku"
VERSION = CATALOG["developmentRenderer"]["version"]


def apply_binding(pkg, binding, folder, files):
    result = deepcopy(pkg)
    if (PEER in pkg or PEER in pkg.get("dependencies", {}) or
            any(PEER in pkg.get(k, {}) for k in ("peerDependencies", "peerDependenciesMeta",
                                                  "optionalDependencies")) or
            any(p.rstrip("/") == "roku" for p in pkg["files"])):
        raise ValueError("Existing integration requires review")
    if not binding or set(binding) - {"nativeComponents", "nativeModules"}:
        raise ValueError("Only native contracts are eligible")
    available = {"./" + f for f in files}
    for table in binding.values():
        if not isinstance(table, dict) or not table or not set(table.values()) <= available:
            raise ValueError("Missing binding file")
    if folder not in ("roku", "roku/"):
        raise ValueError("Expected roku folder")
    result[PEER] = binding
    result.setdefault("peerDependencies", {})[PEER] = VERSION
    result.setdefault("peerDependenciesMeta", {})[PEER] = {"optional": True}
    result["files"].append(folder)
    return result


def review(directory):
    def git(*args):
        return subprocess.check_output(["git", "-C", directory, *args])

    prefix = git("rev-parse", "--show-prefix").decode().strip()
    head = git("rev-parse", "HEAD").decode().strip()
    pkg = json.loads(git("show", head + ":" + prefix + "package.json"))
    pin = CATALOG["packages"][pkg["name"]]
    base = CATALOG["sources"][pin["repo"]]["base"]
    git("merge-base", "--is-ancestor", base, head)
    before = json.loads(git("show", base + ":" + prefix + "package.json"))
    paths = git("diff", "--name-only", "--no-renames", "-z", base, head).decode().split("\0")[:-1]
    files = {}
    for path in paths:
        if path == prefix + "package.json":
            continue
        if path == "yarn.lock" and prefix:
            old = git("show", base + ":yarn.lock")
            new = git("show", head + ":yarn.lock")
            extra = (f"    {PEER}: {VERSION}\n  peerDependenciesMeta:\n"
                     f"    {PEER}:\n      optional: true\n").encode()
            stanza = f'"{pkg["name"]}@workspace:{prefix[:-1]}":\n'.encode()
            block = new.partition(stanza)[2].split(b"\n\n", 1)[0]
            if extra in block and new.replace(extra, b"", 1) == old:
                continue
        rel = path[len(prefix):]
        if (not path.startswith(prefix) or not re.fullmatch(r"roku/[\w.-]+\.[jt]sx?", rel)
                or git("ls-tree", "--full-tree", base, "--", path)
                or not git("ls-tree", "--full-tree", head, "--", path).startswith(b"100644 blob ")):
            raise ValueError("Unexpected fork delta " + path)
        files[rel] = git("show", head + ":" + path)
    folder, = [f for f in pkg["files"] if f not in before["files"]]
    expected = apply_binding(before, pkg[PEER], folder, files)
    actual = dict(pkg, files=[f for f in pkg["files"] if f != folder] + [folder])
    if actual != expected or pkg["version"] != pin["upstream"]:
        raise ValueError("Unexpected manifest delta")
    paths = git("ls-tree", "-rz", "--name-only", base, "--", "src/").decode().split("\0")[:-1]
    sources = {p: git("show", base + ":" + prefix + p) for p in paths}
    return pkg, base, head, folder, files, sources


def replay(data, integrity, name, version, sources, binding, folder, files):
    if digest(data) != integrity:
        raise ValueError("Upstream integrity mismatch")
    buf = io.BytesIO()
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as src, tarfile.open(fileobj=buf, mode="w") as out:
        def add(path, content, mode=0o644):
            item = tarfile.TarInfo("package/" + path)
            item.size, item.mode = len(content), mode & 0o777
            out.addfile(item, io.BytesIO(content))

        for item in src:
            path = item.name.removeprefix("package/")
            if (not item.isfile() or path == item.name or path in seen or "\\" in path
                    or set(path.split("/")) & {"", ".", ".."} or path.split("/")[0] == "roku"):
                raise ValueError("Unexpected upstream file " + path)
            seen.add(path)
            content = src.extractfile(item).read()
            if path == "package.json":
                pkg = json.loads(content)
                if (pkg["name"], pkg["version"]) != (name, version):
                    raise ValueError("Unexpected upstream identity")
                result = apply_binding(pkg, binding, folder, files)
                result["private"] = True
                content = (json.dumps(result, indent=2) + "\n").encode()
            if path.startswith("src/") and sources.get(path) != content:
                raise ValueError("Source changed, review " + path)
            add(path, content, item.mode)
        if not sources or not (set(sources) | {"package.json"}) <= seen:
            raise ValueError("Missing upstream source or manifest")
        for path, content in files.items():
            add(path, content)
    return gzip.compress(buf.getvalue(), mtime=0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("upstream", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--candidate", action="store_true")
    args = parser.parse_args()
    pkg, base, head, folder, files, sources = review(args.directory)
    name = pkg["name"]
    pin = CATALOG["packages"][name]
    version = pin["upstream"]
    if args.candidate:
        pin = json.loads((ROOT / "compatibility/matrix.json").read_text())["candidate"][name]
        version = pin["version"]
    data = replay(args.upstream.read_bytes(), pin["integrity"], name, version,
                  sources, pkg[PEER], folder, files)
    with args.output.open("xb") as output:
        output.write(data)
    print(json.dumps(dict(name=name, version=version, base=base, commit=head,
                          upstream=pin["integrity"], privateArchive=digest(data), binding=pkg[PEER],
                          lines={k: len(v.splitlines()) for k, v in files.items()}), indent=2))


if __name__ == "__main__":
    main()
