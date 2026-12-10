import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

export function publicationTarget(revision, publisher, taggedRevision) {
  if (!/^[a-f0-9]{40}$/.test(revision ?? '') || !/^[a-f0-9]{40}$/.test(publisher ?? '')) throw Error('Invalid release revision');
  if (revision === publisher) return ['--target', revision];
  if (taggedRevision !== revision) throw Error('Reviewed historical build requires a pre-existing exact release tag');
  // Supplying target_commitish for an older workflow revision is rejected by
  // GITHUB_TOKEN even when the tag already exists. Never retarget that tag.
  return ['--verify-tag'];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo=process.env.GITHUB_REPOSITORY, tag=process.env.LZC_RELEASE_TAG;
  if (repo !== 'stackitcloud/stackit-landing-zone' || !/^v(?:[2-9]|[1-9][0-9]+)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(tag ?? '')) throw Error('Invalid release identity');
  const gh=args=>execFileSync('gh',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  const revision=process.env.REVISION, publisher=process.env.GITHUB_SHA;
  let taggedRevision;
  if (revision !== publisher) {
    let ref=JSON.parse(gh(['api',`repos/${repo}/git/ref/tags/${tag}`])).object;
    for (let depth=0;ref.type==='tag'&&depth<4;depth++) ref=JSON.parse(gh(['api',`repos/${repo}/git/tags/${ref.sha}`])).object;
    if(ref.type!=='commit') throw Error('Release tag does not resolve to a commit');
    taggedRevision=ref.sha;
  }
  const args=publicationTarget(revision,publisher,taggedRevision);
  gh(['release','create',tag,...process.argv.slice(2),...args,'--title',tag,'--notes-file',process.env.LZC_RELEASE_NOTES]);
}
