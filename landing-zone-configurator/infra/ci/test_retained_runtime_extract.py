import importlib.util
import io
from pathlib import Path
import tarfile
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("extract", Path(__file__).with_name("retained-runtime-extract.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class InspectionExtractionTest(unittest.TestCase):
    def run_archive(self, entries):
        with tempfile.TemporaryDirectory() as temp:
            archive = Path(temp) / "droplet.tgz"
            with tarfile.open(archive, "w:gz") as target:
                for name, kind in entries:
                    item = tarfile.TarInfo(name)
                    item.type = kind
                    item.linkname = "/outside" if kind == tarfile.SYMTYPE else ""
                    data = b"fixture"
                    item.size = len(data) if kind == tarfile.REGTYPE else 0
                    target.addfile(item, io.BytesIO(data) if item.size else None)
            module.extract(str(archive), str(Path(temp) / "out"))
            yield Path(temp) / "out"

    def test_extracts_only_inspection_inputs(self):
        for root in self.run_archive([("./app/inspection/file", tarfile.REGTYPE), ("./app/credentials.json", tarfile.REGTYPE)]):
            self.assertEqual((root / "app/inspection/file").read_bytes(), b"fixture")
            self.assertFalse((root / "app/credentials.json").exists())

    def test_omits_only_the_known_unused_workspace_links(self):
        with tempfile.TemporaryDirectory() as temp:
            archive = Path(temp) / "droplet.tgz"
            with tarfile.open(archive, "w:gz") as target:
                item = tarfile.TarInfo("./app/inspection/file")
                item.size = 1
                target.addfile(item, io.BytesIO(b"x"))
                for name, link in [("contracts", "../../packages/contracts"), ("worker", "../../apps/worker")]:
                    item = tarfile.TarInfo("./app/inspection/node_modules/@lzc/" + name)
                    item.type = tarfile.SYMTYPE
                    item.linkname = link
                    target.addfile(item)
            output = Path(temp) / "out"
            module.extract(str(archive), str(output))
            self.assertTrue((output / "app/inspection/file").is_file())
            self.assertFalse((output / "app/inspection/node_modules/@lzc/contracts").exists())

    def test_rejects_traversal_and_inspection_links(self):
        for name, kind in [("../escape", tarfile.REGTYPE), ("/absolute", tarfile.REGTYPE), ("./app/inspection/link", tarfile.SYMTYPE), ("./app/inspection/hard", tarfile.LNKTYPE)]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                list(self.run_archive([(name, kind)]))


if __name__ == "__main__":
    unittest.main()
