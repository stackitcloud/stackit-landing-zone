#!/usr/bin/env python3
"""Build reviewed native sources with pinned patches, modules and toolchain.

These are Configurator security builds, not signed upstream release binaries.
The standalone Accelerator continues to use its original upstream provider locks.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def download(url, path, expected):
    if not url.startswith("https://codeload.github.com/"):
        raise ValueError("Unreviewed source origin")
    if not path.exists():
        with urllib.request.urlopen(url, timeout=60) as response, path.open("xb") as output:
            shutil.copyfileobj(response, output)
    if sha(path) != expected:
        raise ValueError("Native source checksum mismatch")


def extract(archive, directory):
    with tarfile.open(archive, "r:gz") as source:
        members = source.getmembers()
        prefix = members[0].name.split("/")[0] + "/"
        for member in members:
            if not member.name.startswith(prefix):
                if member.name.rstrip("/") != prefix.rstrip("/"):
                    raise ValueError("Invalid source archive root")
                continue
            member.name = member.name[len(prefix):]
            if member.name:
                source.extract(member, directory, filter="data")


def environment(go, cache):
    # Do not expose GitHub/CF/customer credentials to third-party build/test code.
    return {
        "PATH": str(go.parent) + ":/usr/bin:/bin",
        "HOME": str(cache / "home"),
        "TMPDIR": str(cache / "tmp"),
        "GOCACHE": str(cache / "build"),
        "GOMODCACHE": str(cache / "modules"),
        "GOPATH": str(cache / "gopath"),
        "GOTELEMETRY": "off", "GOTOOLCHAIN": "local",
        "GOSUMDB": "sum.golang.org", "GOPROXY": "https://proxy.golang.org",
        "CGO_ENABLED": "0", "GOOS": "linux", "GOARCH": "amd64",
        "GOAMD64": "v1", "GOEXPERIMENT": "", "GOFLAGS": "",
        "GOMAXPROCS": "4", "LC_ALL": "C", "TZ": "UTC",
    }


def extract_module(archive, directory, prefix):
    # Read the independently hashed module ZIP, not mutable expanded cache files.
    with zipfile.ZipFile(archive) as source:
        for item in source.infolist():
            if not item.filename.startswith(prefix):
                raise ValueError("Invalid module archive root")
            relative = item.filename[len(prefix):]
            path = Path(relative)
            if not relative or path.is_absolute() or ".." in path.parts:
                raise ValueError("Invalid module archive path")
            if (item.external_attr >> 16) & 0o170000 == 0o120000:
                raise ValueError("Linked module archive file")
            target = directory / path
            if item.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                with source.open(item) as stream, target.open("xb") as output:
                    shutil.copyfileobj(stream, output)


def patch(directory, path, expected, env):
    if sha(path) != expected:
        raise ValueError("Native source patch checksum mismatch")
    for mode in (["--check"], []):
        subprocess.run(["git", "apply", "--no-index", *mode, str(path)], cwd=directory,
                       env=env, check=True, timeout=30)


def build(recipe, go, cache, output, env, recipe_sha):
    key = recipe["name"] + "-" + recipe["version"]
    destination = output / key
    # Cached builds must match independently reviewed reproducible binary hashes.
    if destination.exists():
        if sha(destination / "binary") != recipe["binarySha256"]:
            raise ValueError("Native build cache checksum mismatch")
        for license in recipe["licenses"]:
            if sha(destination / license["name"]) != license["sha256"]:
                raise ValueError("Native build cache license checksum mismatch")
        return
    archive = cache / (key + ".tar.gz")
    download(recipe["url"], archive, recipe["sha256"])
    with tempfile.TemporaryDirectory(prefix=key + "-", dir=cache / "tmp") as temporary:
        source = Path(temporary)
        extract(archive, source)
        for overlay in recipe.get("overlays", []):
            result = json.loads(subprocess.check_output(
                [str(go), "mod", "download", "-json", overlay["module"] + "@" + overlay["version"]],
                cwd=cache, env=env, timeout=180, text=True))
            if result.get("Sum") != overlay["sum"]:
                raise ValueError("Native overlay source checksum mismatch")
            target = source / "native-overlays" / overlay["name"]
            archive_path = Path(result["Zip"])
            if sha(archive_path) != overlay["zipSha256"]:
                raise ValueError("Native overlay archive checksum mismatch")
            extract_module(archive_path, target, overlay["module"] + "@" + overlay["version"] + "/")
            patch(target, ROOT / "patches" / overlay["patch"], overlay["patchSha256"], env)
        patch(source, ROOT / "patches" / recipe["patch"], recipe["patchSha256"], env)
        for name in ("go.mod", "go.sum"):
            key_name = {"go.mod": "goModSha256", "go.sum": "goSumSha256"}[name]
            if sha(source / name) != recipe[key_name]:
                raise ValueError("Resolved native module lock mismatch")
        subprocess.run([str(go), "mod", "verify"], cwd=source, env=env, check=True, timeout=300)
        flags = "-s -w " + ("-X github.com/opentofu/opentofu/version.dev=no" if recipe["name"] == "tofu" else
                            "-X main.version=" + recipe["version"] + "+lzc.1 -X main.commit=" + recipe["commit"])
        binary = source / "lzc-native-binary"
        subprocess.run([str(go), "build", "-mod=readonly", "-p=4", "-trimpath", "-buildvcs=false",
                        "-ldflags", flags, "-o", str(binary), recipe["target"]],
                       cwd=source, env=env, check=True, timeout=1200)
        if sha(binary) != recipe["binarySha256"]:
            raise ValueError("Native build is not reproducible")
        for packages in recipe.get("tests", []):
            subprocess.run([str(go), "test", "-mod=readonly", "-p=4", *packages],
                           cwd=source, env=env, check=True, timeout=600)
        for overlay in recipe.get("overlays", []):
            for packages in overlay.get("tests", []):
                subprocess.run([str(go), "test", "-mod=readonly", "-p=4", *packages],
                               cwd=source / "native-overlays" / overlay["name"],
                               env=env, check=True, timeout=600)
        if sha(binary) != recipe["binarySha256"]:
            raise ValueError("Native executable changed during qualification")
        destination.mkdir()
        shutil.copyfile(binary, destination / "binary")
        os.chmod(destination / "binary", 0o500)
        for license in recipe["licenses"]:
            if sha(source / license["name"]) != license["sha256"]:
                raise ValueError("Native source license checksum mismatch")
            shutil.copyfile(source / license["name"], destination / license["name"])
        (destination / "provenance.json").write_text(json.dumps({
            "schemaVersion": 1, "recipeSha256": recipe_sha, "recipe": recipe,
        }, sort_keys=True) + "\n")
    print(key + ": verified security build", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--go", required=True, type=Path)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--only", help="One reviewed name-version, for targeted qualification")
    args = parser.parse_args()
    metadata = json.loads((ROOT / "recipes.json").read_text())
    go = args.go.resolve()
    cache, output = args.cache.resolve(), args.output.resolve()
    for path in (cache, output, cache / "home", cache / "tmp"):
        path.mkdir(parents=True, exist_ok=True)
    env = environment(go, cache)
    actual = subprocess.check_output([str(go), "version"], env=env, text=True).split()[2]
    if actual != metadata["toolchain"]:
        raise ValueError("Native security toolchain mismatch")
    selected = [r for r in metadata["recipes"] if not args.only or r["name"] + "-" + r["version"] == args.only]
    if not selected:
        raise ValueError("Unreviewed native recipe")
    for recipe in selected:
        build(recipe, go, cache, output, env, sha(ROOT / "recipes.json"))


if __name__ == "__main__":
    main()
