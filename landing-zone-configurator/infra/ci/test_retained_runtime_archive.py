import importlib.util
import io
import json
import os
import tarfile
import tempfile
import unittest
from unittest.mock import patch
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
 def test_delta_omits_shared_payload_but_reconstructs_complete_original(self):
  donor=self.base/'current';donor.mkdir(mode=0o700)
  payload=os.urandom(2*1024**2)
  for directory in (self.root,donor):
   (directory/'provider').write_bytes(payload);(directory/'provider').chmod(0o444)
  (donor/'tofu').write_bytes(b'new engine');(donor/'tofu').chmod(0o755)
  archive=self.base/'delta.tar.xz';sha=m.pack(self.root,archive,'xz',donor)
  self.assertLess(archive.stat().st_size,4096)
  second=self.base/'second-delta.tar.xz';self.assertEqual(m.pack(self.root,second,'xz',donor),sha)
  out=self.base/'delta-out';m.unpack(archive,sha,out,donor)
  self.assertEqual((out/'provider').read_bytes(),payload)
  self.assertEqual((out/'provider').stat().st_ino,(donor/'provider').stat().st_ino)
  self.assertEqual((out/'provider').stat().st_mode&0o777,0o444)
  self.assertEqual((out/'tofu').read_bytes(),b'qualified engine')
  self.assertFalse((out/m.SHARED_MANIFEST).exists())
 def test_delta_changed_members_are_read_once_even_for_equal_sizes(self):
  donor=self.base/'current';donor.mkdir(mode=0o700)
  (donor/'tofu').write_bytes(b'qualified engine');(donor/'tofu').chmod(0o755)
  (donor/'source').write_bytes(b'current')
  (self.root/'source').write_bytes(b'earlier')
  archive=self.base/'delta.tar.xz';sha=m.pack(self.root,archive,'xz',donor)
  out=self.base/'restored'
  with patch.object(m,'matching_donor',side_effect=AssertionError('unexpected second pass')):
   m.unpack(archive,sha,out,donor)
  self.assertEqual((out/'source').read_bytes(),b'earlier')
  self.assertTrue(os.path.samefile(out/'tofu',donor/'tofu'))

 def test_delta_requires_exact_regular_donor_before_any_writes(self):
  donor=self.base/'current';donor.mkdir(mode=0o700)
  (donor/'tofu').write_bytes(b'qualified engine');(donor/'tofu').chmod(0o755)
  archive=self.base/'delta.tgz';sha=m.pack(self.root,archive,'gzip',donor)
  with self.assertRaisesRegex(ValueError,'donor'):m.unpack(archive,sha,self.base/'absent')
  self.assertFalse((self.base/'absent').exists())
  for mode in ('bytes','permissions','link'):
   path=donor/'tofu';path.unlink()
   if mode=='link':path.symlink_to(self.root/'tofu')
   else:path.write_bytes(b'changed' if mode=='bytes' else b'qualified engine');path.chmod(0o644 if mode=='permissions' else 0o755)
   out=self.base/mode
   with self.assertRaises(ValueError):m.unpack(archive,sha,out,donor)
   self.assertFalse(out.exists())
 def test_delta_is_rebased_against_new_release_without_changing_old_bytes(self):
  donor=self.base/'first-current';donor.mkdir(mode=0o700)
  (donor/'tofu').write_bytes(b'qualified engine');(donor/'tofu').chmod(0o755)
  first=self.base/'first-delta.tar.xz';sha=m.pack(self.root,first,'xz',donor)
  restored=self.base/'old-restored';m.unpack(first,sha,restored,donor)
  newer=self.base/'new-current';newer.mkdir(mode=0o700)
  (newer/'tofu').write_bytes(b'a different engine');(newer/'tofu').chmod(0o755)
  second=self.base/'rebased.tar.xz';newsha=m.pack(restored,second,'xz',newer)
  out=self.base/'rebased-out';m.unpack(second,newsha,out,newer)
  self.assertEqual((out/'tofu').read_bytes(),b'qualified engine')
  self.assertNotEqual((out/'tofu').stat().st_ino,(newer/'tofu').stat().st_ino)
 def test_forged_shared_manifests_and_expanded_budget_fail_before_writes(self):
  donor=self.base/'current';donor.mkdir(mode=0o700)
  (donor/'tofu').write_bytes(b'qualified engine');(donor/'tofu').chmod(0o755)
  entry={'path':'tofu','size':len(b'qualified engine'),'mode':0o755,'sha256':m.digest(donor/'tofu')}
  invalid=[{**entry,'path':'../escape'},{**entry,'path':'/absolute'},
           {**entry,'path':'.'},
           {**entry,'path':'nested/../escape'},{**entry,'mode':0o777},
           {**entry,'size':True},{**entry,'sha256':'a'*64},
           {**entry,'path':m.SHARED_MANIFEST}]
  for index,entries in enumerate([[e] for e in invalid]+[[entry,entry]]):
   archive=self.base/f'forged-{index}.tgz'
   payload=json.dumps({'version':1,'files':entries}).encode()
   with tarfile.open(archive,'w:gz') as tar:
    info=tarfile.TarInfo(m.SHARED_MANIFEST);info.size=len(payload);tar.addfile(info,io.BytesIO(payload))
   out=self.base/f'forged-out-{index}'
   with self.assertRaises(ValueError):m.unpack(archive,m.digest(archive),out,donor)
   self.assertFalse(out.exists())
  archive=self.base/'budget-delta.tgz';sha=m.pack(self.root,archive,'gzip',donor)
  original=m.MAX_BYTES
  try:
   m.MAX_BYTES=2
   with self.assertRaisesRegex(ValueError,'budget'):m.unpack(archive,sha,self.base/'budget-out',donor)
   self.assertFalse((self.base/'budget-out').exists())
  finally:m.MAX_BYTES=original

if __name__=='__main__':unittest.main()
