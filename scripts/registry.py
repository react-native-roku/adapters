"""Check published preview identities and tags without installing dependency code."""
from concurrent.futures import ThreadPoolExecutor
import json
from urllib.parse import quote

from scripts.updates import REGISTRY, ROOT, download


def inspect_preview(pin, renderer, document):
    name, version = pin["preview"], pin["version"]
    tags = document.get("dist-tags", {})
    versions = document.get("versions", {})
    package = versions.get(version, {})
    if (document.get("name") != name or package.get("name") != name or
            package.get("version") != version or package.get("deprecated") or
            package.get("dist", {}).get("integrity") != pin["previewIntegrity"]):
        raise ValueError(f"Review the registry identity, integrity or deprecation of {name}@{version}.")
    if package.get("peerDependencies", {}).get("react-native-roku") != renderer:
        raise ValueError(f"Review the renderer peer of {name}@{version}.")
    if tags.get("next") != version:
        raise ValueError(f"Review {name}@next. Expected {version}.")
    latest = tags.get("latest")
    if latest not in (version, "0.0.0-stage") or latest not in versions:
        raise ValueError(f"Review the default install of {name}. Its latest tag is outside the reviewed pair.")
    return {"name": name, "next": version, "latest": latest, "renderer": renderer}


def check_registry():
    catalog = json.loads((ROOT / "compatibility/catalog.json").read_text())
    renderer = catalog["renderer"]

    def fetch(name):
        return json.loads(download(REGISTRY + quote(name, safe="@"), 48 << 20))

    doc = fetch("react-native-roku")
    release = doc["versions"].get(renderer["version"], {})
    if (release.get("name") != "react-native-roku" or release.get("version") != renderer["version"] or
            release.get("deprecated") or release.get("dist", {}).get("integrity") != renderer["integrity"]):
        raise ValueError("Review the pinned renderer version and archive integrity.")

    def check(pin):
        return inspect_preview(pin, renderer["version"], fetch(pin["preview"]))

    with ThreadPoolExecutor(max_workers=3) as pool:
        return list(pool.map(check, catalog["packages"].values()))


def summary(rows):
    if not rows:
        return ""
    count = sum(row["latest"] == "0.0.0-stage" for row in rows)
    lines = [f'Checked {len(rows)} scoped releases on `next` against renderer {rows[0]["renderer"]}.']
    if count:
        lines.append(f"**{count} default installs select the staging placeholder.** Use exact npm aliases.")
    return "\n\n".join(lines)


if __name__ == "__main__":
    print(summary(check_registry()))
