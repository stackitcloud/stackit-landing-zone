import importlib.util
import os
import io
from email.message import Message
from unittest.mock import patch
from types import SimpleNamespace
import shutil
import stat
import tempfile
import unittest
import zipfile
from pathlib import Path

spec = importlib.util.spec_from_file_location('upload', Path(__file__).with_name('upload-cf-package.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
APP='11111111-1111-4111-8111-111111111111'
SPACE='22222222-2222-4222-8222-222222222222'
PACKAGE='33333333-3333-4333-8333-333333333333'

class UploadTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)/'source'; self.root.mkdir()
        (self.root/'runtime').mkdir(); (self.root/'runtime/node').write_bytes(b'a'*(1024*1024))
        (self.root/'runtime/node').chmod(0o755)
        (self.root/'app.js').write_text('reviewed application')
        (self.root/'node-link').symlink_to('runtime/node')

    def test_upload_deadline_scales_with_size_and_keeps_absolute_limits(self):
        self.assertEqual(m.upload_deadline(1),900)
        self.assertEqual(m.upload_deadline(449823626),1800)
        self.assertEqual(m.upload_deadline(160*1024**2),1800)
        self.assertEqual(m.upload_deadline(126527596),1800)
        self.assertEqual(m.upload_deadline(64*1024**2),1144)
        self.assertEqual(m.upload_deadline(m.MAX_ZIP),1800)
        for size in [0,-1,True,1.5,m.MAX_ZIP+1]:
            with self.assertRaisesRegex(m.UploadError,'size'):m.upload_deadline(size)

    def test_large_delta_can_finish_after_fifteen_minutes_but_small_expired_upload_closes(self):
        class Connection:
            def __init__(_, *args, **kwargs):_.closed=False
            def putrequest(_, *args):pass
            def putheader(_, *args):pass
            def endheaders(_):pass
            def send(_, data):pass
            def getresponse(_):return SimpleNamespace(status=201,read=lambda limit:b'')
            def close(_):_.closed=True
        for size,success in [(449823626,True),(126527596,True),(1,False)]:
            connection=Connection()
            with patch.object(m.Path,'stat',return_value=SimpleNamespace(st_size=size)), \
                 patch.object(m.http.client,'HTTPSConnection',return_value=connection), \
                 patch.object(m.time,'monotonic',side_effect=[0,1550]), \
                 patch.object(m.sys,'stderr',new_callable=io.StringIO) as diagnostics:
                if success:m.upload_multipart(PACKAGE,self.root/'runtime/node',[],'Bearer test-only')
                else:
                    with self.assertRaisesRegex(m.UploadError,'deadline'):m.upload_multipart(PACKAGE,self.root/'runtime/node',[],'Bearer test-only')
                self.assertIn('cf_delta_upload_progress' if success else 'cf_delta_upload_expired',diagnostics.getvalue())
                self.assertNotIn('test-only',diagnostics.getvalue())
            self.assertTrue(connection.closed)

    def test_inventory_preserves_internal_link_and_modes(self):
        entries=m.inventory(self.root)
        self.assertEqual(entries['node-link']['link'],'runtime/node')
        self.assertEqual(entries['runtime/node']['mode'],0o755)

    def test_outside_and_absolute_links_are_rejected(self):
        for target in ['../private','/etc/passwd']:
            link=self.root/'escape'; link.symlink_to(target)
            with self.assertRaisesRegex(ValueError,'escapes'):m.inventory(self.root)
            link.unlink()

    def test_special_entries_are_rejected(self):
        os.mkfifo(self.root/'pipe')
        with self.assertRaisesRegex(ValueError,'Unsupported'):m.inventory(self.root)

    def test_cache_requires_exact_local_fingerprint(self):
        entries=m.inventory(self.root)
        def request(path,method,payload):
            value=payload['resources'][0].copy(); value['path']='../escape'
            return {'resources':[value]}
        with self.assertRaisesRegex(ValueError,'mismatch'):m.match_resources(entries,request)

    def test_only_large_files_are_matched_and_originals_stay_unchanged(self):
        entries=m.inventory(self.root)
        matches=m.match_resources(entries,lambda p,v,d:d)
        self.assertEqual(set(matches),{'runtime/node'})
        target=Path(self.temp.name)/'delta.zip';m.write_zip(self.root,entries,matches,target)
        with zipfile.ZipFile(target) as archive:
            self.assertEqual(set(archive.namelist()),{'app.js','node-link'})
        self.assertTrue((self.root/'runtime/node').exists())

    def test_full_roundtrip_preserves_every_content_and_executable(self):
        entries=m.inventory(self.root); target=Path(self.temp.name)/'all.zip'
        m.write_zip(self.root,entries,{},target);m.verify_zip(target,entries)

    def test_assembled_cache_corruption_is_detected_by_sha256(self):
        entries=m.inventory(self.root); target=Path(self.temp.name)/'all.zip'
        (self.root/'app.js').write_text('tampered application')
        with self.assertRaisesRegex(ValueError,'changed'):m.write_zip(self.root,entries,{},target)
        target.unlink();m.write_zip(self.root,m.inventory(self.root),{},target)
        with self.assertRaisesRegex(ValueError,'SHA-256'):m.verify_zip(target,entries)

    def test_missing_and_additional_entries_are_rejected(self):
        entries=m.inventory(self.root)
        for remove in [True,False]:
            target=Path(self.temp.name)/('missing.zip' if remove else 'extra.zip')
            if remove:m.write_zip(self.root,entries,{'runtime/node':{}},target)
            else:
                m.write_zip(self.root,entries,{},target)
                with zipfile.ZipFile(target,'a') as archive:archive.writestr('unexpected','x')
            with self.assertRaises(ValueError):m.verify_zip(target,entries)

    def test_cached_upload_is_verified_before_returning_without_staging(self):
        entries=m.inventory(self.root);calls=[]
        class Client:
            def json(_,path,method='GET',data=None):
                calls.append((path,method))
                if path=='/v3/apps/'+APP:return {'guid':APP,'relationships':{'space':{'data':{'guid':SPACE}}}}
                if path=='/v3/resource_matches':return data
                if path=='/v3/packages':return {'guid':PACKAGE}
                if path=='/v3/packages/'+PACKAGE:return {'state':'READY','relationships':{'app':{'data':{'guid':APP}}}}
                raise AssertionError('Unexpected CF mutation')
            def token(_):return 'bearer test-only'
        def upload(package,path,matched,token):
            self.assertEqual(package,PACKAGE)
            self.assertEqual([x['path'] for x in matched],['runtime/node'])
        def download(package,token,path):m.write_zip(self.root,entries,{},path)
        self.assertEqual(m.upload_bits(APP,self.root,SPACE,Client(),upload,download),PACKAGE)
        self.assertFalse(any('/builds' in p or '/actions/' in p or '/current_droplet' in p for p,_ in calls))

    def test_wrong_space_fails_before_any_upload(self):
        class Client:
            def json(_,path,method='GET',data=None):return {'guid':APP,'relationships':{'space':{'data':{'guid':APP}}}}
        with self.assertRaisesRegex(ValueError,'target mismatch'):m.upload_bits(APP,self.root,SPACE,Client())

    def test_signed_download_never_receives_cf_authorization(self):
        calls=[]
        class Opener:
            def open(_,request,timeout):
                calls.append(request)
                if len(calls)==1:
                    headers=Message();headers['Location']='https://object.storage.eu01.onstackit.cloud/public?signature=temporary'
                    raise m.urllib.error.HTTPError(request.full_url,302,'redirect',headers,None)
                return io.BytesIO(b'public package')
        target=Path(self.temp.name)/'download.zip'
        with patch.object(m.urllib.request,'build_opener',return_value=Opener()):
            m.download_package(PACKAGE,'Bearer private-test-token',target)
        self.assertEqual(calls[0].get_header('Authorization'),'Bearer private-test-token')
        self.assertIsNone(calls[1].get_header('Authorization'))
        self.assertEqual(target.read_bytes(),b'public package')

    def test_range_download_checks_offsets_size_and_complete_payload(self):
        data = b'0123456789abcdefghijk'
        case = 'valid'
        class Opener:
            def open(_, request, timeout):
                self.assertIsNone(request.get_header('Authorization'))
                start, end = map(int, request.get_header('Range').split('=')[1].split('-'))
                body = data[start:end+1]
                response = io.BytesIO(body[:-1] if case == 'short' and start else body)
                response.status = 206
                total = m.MAX_ZIP+1 if case == 'oversized' else len(data)
                offset = 0 if case == 'wrong' else start
                response.headers = {'Content-Range':f'bytes {offset}-{end}/{total}'}
                return response
        for case in ('valid', 'short', 'wrong', 'oversized'):
            target = Path(self.temp.name)/case
            with self.subTest(case=case):
                args = (Opener(), 'https://storage.invalid/test', target, 4)
                if case == 'valid':
                    self.assertEqual(m.download_verified_source(*args), len(data))
                    self.assertEqual(target.read_bytes(), data)
                else:
                    with self.assertRaises(m.UploadError):
                        m.download_verified_source(*args)

    def test_off_platform_redirect_fails_without_token_replay(self):
        calls=[]
        class Opener:
            def open(_,request,timeout):
                calls.append(request)
                headers=Message();headers['Location']='https://untrusted.invalid/package'
                raise m.urllib.error.HTTPError(request.full_url,302,'redirect',headers,None)
        with patch.object(m.urllib.request,'build_opener',return_value=Opener()):
            with self.assertRaisesRegex(ValueError,'origin'):
                m.download_package(PACKAGE,'Bearer private-test-token',Path(self.temp.name)/'download.zip')
        self.assertEqual(len(calls),1)

    def test_assembled_special_file_mode_is_rejected(self):
        entries=m.inventory(self.root);target=Path(self.temp.name)/'special.zip'
        with zipfile.ZipFile(target,'x') as archive:
            info=zipfile.ZipInfo('runtime/node');info.external_attr=(stat.S_IFCHR|0o755)<<16
            archive.writestr(info,(self.root/'runtime/node').read_bytes())
        with self.assertRaisesRegex(ValueError,'Unsafe assembled file mode'):
            m.verify_zip(target,entries)

if __name__=='__main__':unittest.main()
