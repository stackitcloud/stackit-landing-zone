#!/usr/bin/env python3
"""Install reviewed native security builds after upstream mirror verification."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parent


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def install(runner, builds, engine):
    metadata = json.loads((ROOT / "recipes.json").read_text())
    recipe_sha = sha(ROOT / "recipes.json")
    recipes = {(r["name"], r["version"]): r for r in metadata["recipes"]}
    def native(name, version):
        recipe = recipes[(name, version)]
        path = builds / (name + "-" + version) / "binary"
        if sha(path) != recipe["binarySha256"]:
            raise ValueError("Unreviewed native security build")
        return path, recipe
    binary, engine_recipe = native("tofu", engine)
    shutil.copyfile(binary, runner / "tools/tofu")
    (runner / "tools/tofu").chmod(0o500)
    manifest = {"schemaVersion": 1, "toolchain": metadata["toolchain"], "recipeSha256": recipe_sha,
                "engine": {"version": engine, "sha256": sha(binary)}, "providers": []}
    # Keep both corrected semantic engine versions available for retained profiles.
    for version in ("1.12.5", "1.12.6"):
        candidate, _ = native("tofu", version)
        path = runner / "tools" / ("tofu-" + version)
        shutil.copyfile(candidate, path)
        path.chmod(0o500)
    provenance = list(metadata["recipes"])
    mirror = runner / "providers"
    for directory in [mirror, *[p for p in mirror.rglob("*") if p.is_dir()]]:
        if directory.is_symlink():
            raise ValueError("Linked provider mirror directory")
        directory.chmod(0o700)
    for recipe in metadata["recipes"]:
        if recipe["name"] == "tofu":
            continue
        namespace = recipe["repository"].split("/")[0]
        (mirror / "registry.opentofu.org" / namespace / recipe["name"] / recipe["version"] / "linux_amd64").mkdir(parents=True, exist_ok=True)
    for platform in sorted(mirror.glob("*/*/*/*/linux_amd64")):
        address = "/".join(platform.relative_to(mirror).parts[:3])
        _, _, name, version, _ = platform.relative_to(mirror).parts
        binary, recipe = native(name, version)
        platform.chmod(0o700)
        for path in platform.iterdir():
            if not path.is_file() or path.is_symlink():
                raise ValueError("Invalid upstream provider mirror")
            path.unlink()
        output = platform / ("terraform-provider-" + name)
        shutil.copyfile(binary, output)
        output.chmod(0o500)
        for license in recipe["licenses"]:
            source = binary.parent / license["name"]
            if sha(source) != license["sha256"]:
                raise ValueError("Native provider license checksum mismatch")
            shutil.copyfile(source, platform / license["name"])
        files = [{"name": p.name, "sha256": sha(p)} for p in sorted(platform.iterdir())]
        manifest["providers"].append({"address": address, "version": version, "files": files})
        platform.chmod(0o500)
    if not manifest["providers"]:
        raise ValueError("Empty provider security build")
    for directory in [p for p in mirror.rglob("*") if p.is_dir()]:
        directory.chmod(0o500)
    mirror.chmod(0o500)
    for name, value in (("native-runtime.json", manifest), ("native-builds.json", {
        "schemaVersion": 1, "toolchain": metadata["toolchain"], "recipeSha256": recipe_sha,
        "builds": provenance,
    })):
        path = runner / "tools" / name
        with path.open("x") as output:
            json.dump(value, output, sort_keys=True)
            output.write("\n")
        path.chmod(0o400)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runner", type=Path)
    parser.add_argument("builds", type=Path)
    parser.add_argument("engine", choices=["1.12.5", "1.12.6"])
    args = parser.parse_args()
    install(args.runner.resolve(), args.builds.resolve(), args.engine)
