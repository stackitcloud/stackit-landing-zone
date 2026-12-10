import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { validInspectionIds } from "./manual-security-review.mjs";
import { verifyReleaseManifest, releaseMode } from "./release-artifact.mjs";

export function productionRelease(metadata, release, revision) {
  if (!/^v(?:[2-9]|[1-9][0-9]+)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(release?.tag_name ?? "") || release.draft || release.prerelease || !release.published_at) throw new Error("Production requires a published stable GitHub Release");
  if (metadata?.schemaVersion !== 1 || metadata.repository !== "stackitcloud/stackit-landing-zone" || metadata.tag !== release.tag_name || metadata.revision !== revision || !/^[a-f0-9]{40}$/.test(revision ?? "") || !/^[1-9][0-9]*$/.test(String(metadata.runId))) throw new Error("Published release source binding is invalid");
  if ((metadata.publisherRevision !== undefined || metadata.publisherRunId !== undefined) &&
      (!/^[a-f0-9]{40}$/.test(metadata.publisherRevision ?? '') || !/^[1-9][0-9]*$/.test(String(metadata.publisherRunId))))
    throw new Error('Published release publisher binding is invalid');
  const mode = releaseMode(metadata.mode);
  if (!["qualified", "skip", "accepted-assistant-limitations"].includes(mode)) throw new Error("Dev exception artifacts cannot enter production");
  if (metadata.manualSecurityReview !== undefined) {
    const review = metadata.manualSecurityReview;
    if (!review || Object.keys(review).sort().join() !== "expiresAt,policyRevision,receiptSha256,retainedInspectionIds" ||
        !/^[a-f0-9]{40}$/.test(review.policyRevision ?? "") || !/^[a-f0-9]{64}$/.test(review.receiptSha256 ?? "") ||
        !Number.isFinite(Date.parse(review.expiresAt)) || Date.parse(review.expiresAt) <= Date.now() ||
        Date.parse(review.expiresAt) > Date.parse(release.published_at) + 31 * 86400000 || !validInspectionIds(review.retainedInspectionIds))
      throw new Error("Manual security assessment is expired or invalid; obtain a fresh reviewed release");
  }
  return metadata;
}
export function verifyProductionPublisher(run, jobs, metadata, active = {}) {
  const sameRun=String(run.id)===active.runId && run.head_sha===active.revision;
  if (String(run.id)!==String(metadata.publisherRunId) || run.head_sha!==metadata.publisherRevision ||
      run.path!=='.github/workflows/configurator-production.yml' || run.head_branch!=='main' ||
      run.head_repository?.full_name!=='stackitcloud/stackit-landing-zone' || run.event!=='workflow_dispatch' || run.run_attempt!==1 ||
      !(run.status==='completed' && run.conclusion==='success' || sameRun && run.status==='in_progress' && run.conclusion===null) ||
      !['scan','publish'].every(name=>jobs.some(job=>job.name===name && job.conclusion==='success')))
    throw Error('Published assets do not originate from a successful trusted publisher');
  return metadata;
}
export function verifyProductionBuild(run, jobs, metadata, revision) {
  const mode = releaseMode(metadata.mode);
  if (!["qualified", "skip", "accepted-assistant-limitations"].includes(mode))
    throw new Error("Dev exception artifacts cannot enter production");
  const names = mode === "qualified"
    ? ["build", "assistant / assistant-live-qualification"]
    : mode === "skip" ? ["build-skip"] : ["build-accepted-assistant-limitations"];
  if (run.head_sha !== revision || run.path !== ".github/workflows/configurator-release.yml" ||
      run.head_branch !== "main" || run.event !== "workflow_dispatch" ||
      run.run_attempt !== 1 || run.conclusion !== "success" ||
      run.head_repository?.full_name !== "stackitcloud/stackit-landing-zone" ||
      !names.every(name => jobs.some(job => job.name === name && job.conclusion === "success")))
    throw new Error("Published assets do not originate from a successful trusted build");
  return metadata;
}
if (process.argv[2] === "metadata") {
  const tag = process.env.LZC_RELEASE_TAG;
  const value = {schemaVersion:1,repository:process.env.GITHUB_REPOSITORY,tag,revision:process.env.LZC_RELEASE_REVISION,runId:process.env.LZC_RELEASE_RUN_ID,mode:process.env.LZC_RELEASE_MODE};
  value.publisherRevision=process.env.GITHUB_SHA;
  value.publisherRunId=process.env.GITHUB_RUN_ID;
  if (process.env.LZC_MANUAL_SECURITY_REVIEW === "true") {
    const bytes = readFileSync(".local/security-review.json");
    const review = JSON.parse(bytes);
    value.manualSecurityReview = {policyRevision:review.policy_revision,
      receiptSha256:createHash("sha256").update(bytes).digest("hex"), expiresAt:review.assessment_expires_at,
      retainedInspectionIds:review.retained_inspection_ids};
  }
  productionRelease(value,{tag_name:tag,draft:false,prerelease:false,published_at:new Date().toISOString()},value.revision);
  verifyReleaseManifest(resolve(".local"),{revision:value.revision,runId:value.runId,mode:value.mode});
  writeFileSync(".local/production-release.json",JSON.stringify(value),{flag:"wx",mode:0o600});
} else if (process.argv[2] === "source") {
  const repo = process.env.GITHUB_REPOSITORY;
  if (repo !== "stackitcloud/stackit-landing-zone") throw new Error("Unexpected repository");
  const tag = process.env.LZC_RELEASE_TAG;
  if (!/^v(?:[2-9]|[1-9][0-9]+)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(tag ?? "")) throw new Error("Invalid release tag");
  const gh = args => execFileSync("gh",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"]});
  const release = JSON.parse(gh(["api",`repos/${repo}/releases/tags/${tag}`]));
  // gh release creates a lightweight tag; resolve annotated tags too without trusting target_commitish.
  let ref = JSON.parse(gh(["api",`repos/${repo}/git/ref/tags/${tag}`])).object;
  for(let depth=0;ref.type==="tag"&&depth<4;depth++) ref=JSON.parse(gh(["api",`repos/${repo}/git/tags/${ref.sha}`])).object;
  if (ref.type !== "commit") throw new Error("Release tag does not resolve to a commit");
  const metadata=JSON.parse(readFileSync(".local/production-release.json","utf8"));
  productionRelease(metadata,release,ref.sha);
  const publisher=metadata.publisherRevision??ref.sha;
  gh(["attestation","verify",".local/production-release.json","--repo",repo,"--signer-workflow",`${repo}/.github/workflows/configurator-production.yml`,"--source-ref","refs/heads/main","--source-digest",publisher,"--signer-digest",publisher,"--deny-self-hosted-runners"]);
  if(metadata.publisherRevision){
    const publication=JSON.parse(gh(['api',`repos/${repo}/actions/runs/${metadata.publisherRunId}`]));
    const publicationJobs=JSON.parse(gh(['api',`repos/${repo}/actions/runs/${metadata.publisherRunId}/jobs?per_page=100`]));
    verifyProductionPublisher(publication,publicationJobs.jobs,metadata,{runId:process.env.GITHUB_RUN_ID,revision:process.env.GITHUB_SHA});
  }
  const run=JSON.parse(gh(["api",`repos/${repo}/actions/runs/${metadata.runId}`]));
  const jobs=JSON.parse(gh(["api",`repos/${repo}/actions/runs/${metadata.runId}/jobs?per_page=100`]));
  verifyProductionBuild(run, jobs.jobs, metadata, ref.sha);
  appendFileSync(process.env.GITHUB_OUTPUT,`revision=${metadata.revision}\nrun_id=${metadata.runId}\nmode=${metadata.mode}\npublisher_revision=${publisher}\nmetadata_sha256=${createHash('sha256').update(readFileSync('.local/production-release.json')).digest('hex')}\n`);
}
