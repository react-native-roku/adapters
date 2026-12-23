"""Make private test copies of the remaining pinned previews for the new renderer."""
import base64
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys
import tarfile

from scripts.updates import CSS, ROOT, changed, metadata, download, patched_css


def digest(data):
    return "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()


def retarget(data, pin, old, new):
    if digest(data) != pin["previewIntegrity"]:
        raise ValueError("Preview integrity mismatch")
    buf = io.BytesIO()
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as src, \
            tarfile.open(fileobj=buf, mode="w") as out:
        for member in src:
            path = member.name
            if (not member.isfile() or not path.startswith("package/") or path in seen
                    or set(path.split("/")) & {"", ".", ".."} or "\\" in path):
                raise ValueError("Unexpected preview member " + path)
            seen.add(path)
            content = src.extractfile(member).read()
            if path == "package/package.json":
                pkg = json.loads(content)
                if (pkg["name"] != pin["preview"] or pkg["version"] != pin["version"]
                        or pkg["peerDependencies"]["react-native-roku"] != old):
                    raise ValueError("Unexpected preview identity or renderer peer")
                pkg["private"] = True
                pkg["version"] += "-local.1"
                pkg["peerDependencies"]["react-native-roku"] = new
                content = (json.dumps(pkg, indent=2) + "\n").encode()
            item = tarfile.TarInfo(path)
            item.size, item.mode = len(content), member.mode & 0o777
            out.addfile(item, io.BytesIO(content))
    if "package/package.json" not in seen:
        raise ValueError("Missing manifest")
    return gzip.compress(buf.getvalue(), mtime=0)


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
    old, new = catalog["renderer"]["version"], catalog["developmentRenderer"]["version"]
    builds = {}
    for name in names:
        if name != CSS:
            raise ValueError("Only CSS Interop has a reviewed source exception")
        pin = catalog["packages"][name]
        meta = metadata(pin["preview"], pin["version"])
        data = download(meta["dist"]["tarball"], 80 << 20)
        upstream = metadata(name, pin["upstream"])
        verify_css(download(upstream["dist"]["tarball"], 80 << 20), data, pin)
        packed = retarget(data, pin, old, new)
        file = name + ".tgz"
        (dest / file).write_bytes(packed)
        builds[name] = dict(name=pin["preview"], version=pin["version"] + "-local.1", file=file,
                            sourceIntegrity=pin["previewIntegrity"], integrity=digest(packed))
    return builds


if __name__ == "__main__":
    print(json.dumps(prepare(Path(sys.argv[1]), sys.argv[2:])))
