"""Verify the published CSS Interop port without rewriting its renderer peer."""
import base64
import hashlib
import io
import json
from pathlib import Path
import sys
import tarfile

from scripts.updates import CSS, ROOT, changed, metadata, download, patched_css


def digest(data):
    return "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()


def check_preview(data, pin):
    if digest(data) != pin["previewIntegrity"]:
        raise ValueError("Preview integrity mismatch")
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as src:
        for member in src:
            path = member.name
            if (not member.isfile() or not path.startswith("package/") or path in seen
                    or set(path.split("/")) & {"", ".", ".."} or "\\" in path):
                raise ValueError("Unexpected preview member " + path)
            seen.add(path)
            if path == "package/package.json":
                pkg = json.load(src.extractfile(member))
                if pkg["name"] != pin["preview"] or pkg["version"] != pin["version"]:
                    raise ValueError("Unexpected preview identity")
    if "package/package.json" not in seen:
        raise ValueError("Missing manifest")


def css_sources(data, integrity):
    if digest(data) != integrity:
        raise ValueError("Unexpected CSS Interop archive")
    sources = {}
    with tarfile.open(fileobj=io.BytesIO(data), mode="r|gz") as archive:
        size = 0
        for member in archive:
            size += member.size
            if size > 80 << 20:
                raise ValueError("CSS Interop archive exceeds limit")
            if member.isdir() or not member.name.startswith("package/src/"):
                continue
            key = member.name.removeprefix("package/")
            if not member.isfile() or key in sources:
                raise ValueError("Unexpected CSS Interop source " + key)
            sources[key] = archive.extractfile(member).read()
    return sources


def verify_css(base, preview, pin):
    expected = css_sources(base, pin["integrity"])
    updates = patched_css(expected)
    if updates is None:
        raise ValueError("CSS Interop patch no longer applies")
    expected.update(updates)
    drift = changed(expected, css_sources(preview, pin["previewIntegrity"]))
    if drift:
        raise ValueError("Unreviewed CSS Interop source changes: " + ", ".join(drift))


def prepare(dest, names):
    catalog = json.loads((ROOT / "compatibility/catalog.json").read_text())
    builds = {}
    for name in names:
        if name != CSS:
            raise ValueError("Only CSS Interop has a reviewed source exception")
        pin = catalog["packages"][name]
        meta = metadata(pin["preview"], pin["version"])
        data = download(meta["dist"]["tarball"], 80 << 20)
        upstream = metadata(name, pin["upstream"])
        verify_css(download(upstream["dist"]["tarball"], 80 << 20), data, pin)
        check_preview(data, pin)
        file = name + ".tgz"
        (dest / file).write_bytes(data)
        builds[name] = dict(name=pin["preview"], version=pin["version"], file=file,
                            integrity=pin["previewIntegrity"])
    return builds


if __name__ == "__main__":
    print(json.dumps(prepare(Path(sys.argv[1]), sys.argv[2:])))
