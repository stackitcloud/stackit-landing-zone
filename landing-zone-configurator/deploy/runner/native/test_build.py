import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
import zipfile

SPEC = importlib.util.spec_from_file_location("native_build", Path(__file__).with_name("build.py"))
builder = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(builder)


class NativeBuildTests(unittest.TestCase):
    def test_build_environment_does_not_inherit_operator_secrets(self):
        env = builder.environment(Path("/tools/go"), Path("/cache"))
        self.assertEqual(env["GOSUMDB"], "sum.golang.org")
        self.assertEqual(env["GOTOOLCHAIN"], "local")
        self.assertEqual(env["CGO_ENABLED"], "0")
        self.assertNotIn("GH_TOKEN", env)
        self.assertNotIn("CF_PASSWORD", env)
        self.assertNotIn("STACKIT_SERVICE_ACCOUNT_KEY", env)
        self.assertNotIn("GOPRIVATE", env)

    def test_cached_binary_is_checked_against_reviewed_hash(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            destination = output / "time-0.14.2"
            destination.mkdir()
            (destination / "binary").write_bytes(b"corrupt")
            recipe = {"name": "time", "version": "0.14.2", "binarySha256": "0" * 64}
            with self.assertRaisesRegex(ValueError, "cache checksum mismatch"):
                builder.build(recipe, Path("/not-executed"), output, output, {}, "1" * 64)

    def test_cached_license_is_not_trusted_just_because_binary_matches(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            destination = output / "time-0.14.2"
            destination.mkdir()
            (destination / "binary").write_bytes(b"reviewed")
            (destination / "LICENSE").write_bytes(b"changed")
            recipe = {"name": "time", "version": "0.14.2",
                      "binarySha256": hashlib.sha256(b"reviewed").hexdigest(),
                      "licenses": [{"name": "LICENSE", "sha256": "0" * 64}]}
            with self.assertRaisesRegex(ValueError, "license checksum mismatch"):
                builder.build(recipe, Path("/not-executed"), output, output, {}, "1" * 64)

    def test_source_archive_cannot_escape_private_build_directory(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            archive = root / "source.tar.gz"
            with tarfile.open(archive, "w:gz") as output:
                directory = tarfile.TarInfo("upstream")
                directory.type = tarfile.DIRTYPE
                output.addfile(directory)
                file = tarfile.TarInfo("upstream/../../escaped")
                file.size = 4
                output.addfile(file, io.BytesIO(b"test"))
            work = root / "work"
            work.mkdir()
            with self.assertRaises(tarfile.OutsideDestinationError):
                builder.extract(archive, work)
            self.assertFalse((root / "escaped").exists())

    def test_module_zip_rejects_traversal_and_links(self):
        for name, mode in [("module@v1/../escape", 0), ("module@v1/file", 0o120777 << 16)]:
            with tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                archive = root / "module.zip"
                with zipfile.ZipFile(archive, "w") as output:
                    info = zipfile.ZipInfo(name)
                    info.external_attr = mode
                    output.writestr(info, b"untrusted")
                with self.assertRaises(ValueError):
                    builder.extract_module(archive, root / "work", "module@v1/")
                self.assertFalse((root / "escape").exists())

    def test_recipes_bind_every_patch_and_source_lock(self):
        root = Path(__file__).parent
        recipes = json.loads((root / "recipes.json").read_text())["recipes"]
        identities = [(r["name"], r["version"]) for r in recipes]
        self.assertEqual(len(identities), len(set(identities)))
        for recipe in recipes:
            with self.subTest(component=recipe["name"], version=recipe["version"]):
                self.assertIn(recipe["commit"], recipe["url"])
                self.assertEqual(builder.sha(root / "patches" / recipe["patch"]), recipe["patchSha256"])
                for key in ("binarySha256", "goModSha256", "goSumSha256", "sha256"):
                    self.assertRegex(recipe[key], r"^[a-f0-9]{64}$")
                for overlay in recipe.get("overlays", []):
                    self.assertEqual(builder.sha(root / "patches" / overlay["patch"]), overlay["patchSha256"])
                    self.assertTrue(overlay["sum"].startswith("h1:"))
                    self.assertTrue(overlay["tests"])


if __name__ == "__main__":
    unittest.main()
