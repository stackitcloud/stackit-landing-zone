import importlib.util
import io
import os
import tarfile
import tempfile
import unittest
from pathlib import Path

script=Path(__file__).resolve().parents[2]/'app/apps/api/assets/retained-runtime.py'
spec=importlib.util.spec_from_file_location('archive_codec',script);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class ArchiveTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup);self.base=Path(self.temp.name)
  self.root=self.base/'runtime';self.root.mkdir(mode=0o700)
  (self.root/'tofu').write_bytes(b'qualified engine');(self.root/'tofu').chmod(0o755)
 def test_deterministic_archives_and_original_content_roundtrip(self):
  first=self.base/'first.tgz';sha=m.pack(self.root,first)
  os.utime(self.root/'tofu',(1000,1000));second=self.base/'second.tgz'
  self.assertEqual(m.pack(self.root,second),sha)
  out=self.base/'out';m.unpack(first,sha,out)
  self.assertEqual((out/'tofu').read_bytes(),b'qualified engine')
  self.assertEqual((out/'tofu').stat().st_mode&0o111,0o111)
  self.assertEqual(out.stat().st_mode&0o022,0)
 def test_xz_is_deterministic_and_readable_with_original_bytes(self):
  first=self.base/'first.tar.xz';sha=m.pack(self.root,first,'xz')
  os.utime(self.root/'tofu',(2000,2000));second=self.base/'second.tar.xz'
  self.assertEqual(m.pack(self.root,second,'xz'),sha)
  out=self.base/'xz-out';m.unpack(first,sha,out)
  self.assertEqual((out/'tofu').read_bytes(),b'qualified engine')
  self.assertEqual((out/'tofu').stat().st_mode&0o111,0o111)
  with self.assertRaisesRegex(ValueError,'encoding'):m.pack(self.root,self.base/'bad','unknown')
 def test_checksum_mismatch_precedes_any_extraction(self):
  archive=self.base/'root.tgz';m.pack(self.root,archive);out=self.base/'out'
  with self.assertRaisesRegex(ValueError,'checksum'):m.unpack(archive,'a'*64,out)
  self.assertFalse(out.exists())
 def test_links_and_traversal_are_rejected(self):
  for index,kind in enumerate(['../escape','/absolute','symbolic','hardlink','device']):
   archive=self.base/f'bad-{index}.tgz'
   with tarfile.open(archive,'w:gz') as tar:
    info=tarfile.TarInfo(kind)
    if kind=='symbolic':info.type=tarfile.SYMTYPE;info.linkname='outside'
    elif kind=='hardlink':info.type=tarfile.LNKTYPE;info.linkname='outside'
    elif kind=='device':info.type=tarfile.CHRTYPE
    tar.addfile(info)
   out=self.base/f'out-{index}'
   with self.assertRaisesRegex(ValueError,'Unsafe'):m.unpack(archive,m.digest(archive),out)
   self.assertFalse(out.exists())
 def test_extraction_budget_is_checked_before_writes(self):
  archive=self.base/'root.tgz';sha=m.pack(self.root,archive);out=self.base/'out'
  original=m.MAX_BYTES
  try:
   m.MAX_BYTES=2
   with self.assertRaisesRegex(ValueError,'budget'):m.unpack(archive,sha,out)
   self.assertFalse(out.exists())
  finally:m.MAX_BYTES=original
 def test_deduplicates_only_exact_regular_bytes_and_preserves_readonly_sources(self):
  shared=self.base/'current';shared.mkdir(mode=0o700)
  (shared/'tofu').write_bytes(b'qualified engine');(shared/'tofu').chmod(0o755)
  (self.root/'provider.zip').write_bytes(b'provider mirror');(self.root/'provider.zip').chmod(0o444)
  (shared/'provider.zip').write_bytes(b'provider mirror');(shared/'provider.zip').chmod(0o444)
  (self.root/'changed').write_bytes(b'old version');(shared/'changed').write_bytes(b'new version')
  archive=self.base/'shared.tar.xz';sha=m.pack(self.root,archive,'xz');out=self.base/'shared-out'
  m.unpack(archive,sha,out,shared)
  for name in ['tofu','provider.zip']:
   self.assertEqual((out/name).stat().st_ino,(shared/name).stat().st_ino)
  self.assertEqual((shared/'provider.zip').stat().st_mode&0o777,0o444)
  self.assertNotEqual((out/'changed').stat().st_ino,(shared/'changed').stat().st_ino)
  self.assertEqual((out/'changed').read_bytes(),b'old version')
 def test_deduplication_does_not_follow_donor_links_or_share_different_permissions(self):
  shared=self.base/'current';shared.mkdir(mode=0o700)
  outside=self.base/'outside';outside.write_bytes(b'qualified engine');outside.chmod(0o755)
  (shared/'tofu').symlink_to(outside)
  archive=self.base/'donor.tgz';sha=m.pack(self.root,archive)
  with self.assertRaisesRegex(ValueError,'Unsafe'):m.unpack(archive,sha,self.base/'bad-out',shared)
  (shared/'tofu').unlink();(shared/'tofu').write_bytes(b'qualified engine');(shared/'tofu').chmod(0o644)
  out=self.base/'different-mode';m.unpack(archive,sha,out,shared)
  self.assertNotEqual((out/'tofu').stat().st_ino,(shared/'tofu').stat().st_ino)
  self.assertEqual((out/'tofu').stat().st_mode&0o111,0o111)
 def test_pack_refuses_links_in_operator_source(self):
  (self.root/'escape').symlink_to('/etc/passwd')
  with self.assertRaisesRegex(ValueError,'forbidden'):m.pack(self.root,self.base/'bad.tgz')

if __name__=='__main__':unittest.main()
