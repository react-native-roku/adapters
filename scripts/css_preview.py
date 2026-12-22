"""Prepare the one reviewed CSS Interop exception without running package code."""
import argparse
import gzip
import io
import json
from pathlib import Path
import tarfile

from scripts.retarget import digest
from scripts.updates import ROOT

PACKAGE = "react-native-css-interop"
VERSION = "0.2.7-roku.1"
RENDERER = "0.88.4-rc.1"


def prepare(data):
    catalog = json.loads((ROOT / "compatibility/catalog.json").read_text())
    pin = catalog["packages"][PACKAGE]
    if digest(data) != pin["previewIntegrity"]:
        raise ValueError("Expected the exact published CSS Interop preview")
    if (catalog["developmentRenderer"]["version"] != RENDERER
            or pin["version"] != "0.2.7" or pin["upstream"] != "0.2.7"):
        raise ValueError("Review the release version and inputs before advancing the preview")
    files = {}
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as src:
        for item in src:
            path = item.name
            if (not item.isfile() or not path.startswith("package/") or path in files
                    or "\\" in path or set(path.split("/")) & {"", ".", ".."}):
                raise ValueError("Unexpected archive entry: " + path)
            files[path] = (src.extractfile(item).read(), item.mode & 0o777)
    pkg = json.loads(files["package/package.json"][0])
    original = catalog["renderer"]["version"]
    if (pkg["name"] != pin["preview"] or pkg["version"] != pin["version"]
            or pkg["peerDependencies"]["react-native-roku"] != original
            or pkg["rokuSource"]["commit"] != catalog["sources"]["nativewind"]["commit"]
            or pkg["rokuSource"]["integrity"] != pin["integrity"]
            or pkg.get("private") or pkg.get("scripts")
            or pkg["publishConfig"] != {"access": "public", "tag": "next"}):
        raise ValueError("Unexpected CSS Interop release metadata")
    pkg["version"] = VERSION
    pkg["peerDependencies"]["react-native-roku"] = RENDERER
    pkg["description"] = f"Independent Roku preview of {PACKAGE} {pin['upstream']} for react-native-roku {RENDERER}"
    pkg["rokuSource"]["previousIntegrity"] = pin["previewIntegrity"]
    files["package/package.json"] = ((json.dumps(pkg, indent=2) + "\n").encode(), 0o644)
    readme = f"""# {pkg['name']}

This independent preview of [CSS Interop 0.2.7]({pkg['homepage']}) preserves
its Roku implementation. It targets react-native-roku {RENDERER}. The renderer
and companion must be available and verified separately.

Keep the original import name. Pin these dependencies and use the same
alias for transitive CSS Interop dependencies, including NativeWind.

```json
{json.dumps({"react-native-roku": RENDERER, PACKAGE: "npm:" + pkg['name'] + "@" + VERSION}, indent=2)}
```

Check the lockfile for a single CSS Interop instance so generated styles and
components share a registry. Review the Roku manifest before enabling any
build plugin. Apps that already compile styles can keep their existing build.
To roll back, restore the previous renderer, dependency aliases, configuration
and lockfile together. Include ROKU-NOTICES.txt and third-party notices when
redistributing. Verify every target independently.
"""
    files["package/README.md"] = (readme.encode(), 0o644)
    result = io.BytesIO()
    with gzip.GzipFile(fileobj=result, mode="wb", mtime=0) as gz, \
            tarfile.open(fileobj=gz, mode="w|", format=tarfile.PAX_FORMAT) as out:
        for path, (content, mode) in sorted(files.items()):
            item = tarfile.TarInfo(path)
            item.mode, item.size, item.mtime = mode, len(content), 499162500
            out.addfile(item, io.BytesIO(content))
    return result.getvalue()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("published", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    candidate = prepare(args.published.read_bytes())
    with args.output.open("xb") as stream:
        stream.write(candidate)
    print(json.dumps({"version": VERSION, "renderer": RENDERER, "integrity": digest(candidate)}))
