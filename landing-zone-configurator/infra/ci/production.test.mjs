import './publication-maintenance-tests.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,readFileSync,rmSync,mkdirSync,symlinkSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {productionRelease,verifyProductionBuild} from "./production-release.mjs";
import {productionBindings,validateProductionBindings,runtimeKeys} from "./production-bindings.mjs";
import {createReleaseManifest,verifyReleaseManifest,approvedReleaseSource} from "./release-artifact.mjs";
const id="11111111-2222-4333-8444-555555555555",runnerId="22222222-2222-4333-8444-555555555555";
function outputs(){
 const cf={api_url:"https://api.system.01.cf.eu01.stackit.cloud",org_id:id,username:"app-org-manager",password:"app-org-manager-secret"};
 const runner={...cf,org_id:runnerId,username:"runner-org-manager",password:"runner-org-manager-secret"};
 const values=Object.fromEntries(runtimeKeys.map(key=>[key,`synthetic-${key}`]));
 return [{cf_runtime:{value:cf},plan_runner_cf:{value:runner},database_migration:{value:{host:values.LZC_DATABASE_HOST,port:values.LZC_DATABASE_PORT,database:"configurator",username:"configurator_migration",password:"migration-only"}},assistant_test_model_serving_token:{value:"test-token-never-publish"}}, {space:{value:{id,name:"configurator"}},runner_space:{value:{id:runnerId,name:"plans",org_id:runnerId}},app_environment:{value:{...values,LZC_SERVICE_ACCOUNT_KEY:"no"}},release_credentials:{value:{username:"app-space-deployer",password:"app-space-only"}},dispatcher_credentials:{value:{credentials:{username:"runner-space-deployer",password:"runner-space-only"}}},public_endpoint:{value:{origin:"https://app.landing-zone.runs.onstackit.cloud"}}}];
}
test("redeploying an existing release runs deploy despite the skipped publication ancestor",()=>{
 const workflow=readFileSync(new URL("../../../.github/workflows/configurator-production.yml",import.meta.url),"utf8");
 const deployment=workflow.split("\n  deploy:\n")[1];
 assert.ok(deployment,"Production deployment job is required");
 const condition=deployment.match(/^    if: (.+)$/m)?.[1];
 assert.match(condition??"",/always\(\)/,"A skipped publish ancestor must not add implicit success() to deploy");
 assert.match(condition,/!cancelled\(\)/,"A cancelled workflow must not deploy");
 assert.match(condition,/needs\.source\.result == 'success'/,"Only a verified published source may deploy");
});
test("production project binding is available to every deployment phase",()=>{
 const workflow=readFileSync(new URL("../../../.github/workflows/configurator-production.yml",import.meta.url),"utf8");
 const deployment=workflow.split("\n  deploy:\n")[1];
 assert.ok(deployment,"Production deployment job is required");
 const jobEnvironment=deployment.split("\n    env:\n")[1]?.split("\n    steps:\n")[0];
 assert.match(jobEnvironment??"",/^      LZC_PROJECT_ID: \$\{\{ vars\.LZC_PROJECT_ID \}\}$/m,"The project ID must reach backend AND application preparation");
});
test("redeployment follows the selected release's warm capacity rather than forcing the newest capacity",()=>{
 const workflow=readFileSync(new URL("../../../.github/workflows/configurator-production.yml",import.meta.url),"utf8");
 const prepare=workflow.split("      - name: Prepare authenticated production runtime\n")[1]?.split("      - name:")[0];
 assert.ok(prepare);assert.doesNotMatch(prepare,/LZC_RUNNER_POOL_SIZE:/,"Let preparation use the checked-out release's reviewed stage");
 const script=workflow.match(/pool_size="\$\(node --input-type=module -e '([^']+)'\)"/)?.[1];
 assert.ok(script,"Runtime smoke must use the same selected release capacity");
 assert.match(workflow,/runner-evidence\.mjs "\$GITHUB_RUN_ID" "\$pool_size"/);
 const directory=mkdtempSync(join(tmpdir(),"lzc-source-capacity-"));
 try{
  mkdirSync(join(directory,"infra/ci"),{recursive:true});
  for(const size of [2,4,0,5,"4",null]){
   writeFileSync(join(directory,"infra/ci/stages.mjs"),`export function deploymentStage(name){if(name!=="lzc-prod")throw Error("Wrong stage");return {runnerPoolSize:${JSON.stringify(size)}};}`);
   const result=spawnSync(process.execPath,["--input-type=module","-e",script],{cwd:directory,encoding:"utf8"});
   if(size===2||size===4){assert.equal(result.status,0,result.stderr);assert.equal(result.stdout.trim(),String(size));}
   else assert.notEqual(result.status,0);
  }
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test("release publication excludes infrastructure identities and binds both spaces to the production project",()=>{
 const [platform,runtime]=outputs(),binding=productionBindings(platform,runtime,id);
 assert.equal(validateProductionBindings(binding,id),binding);
 for(const privateValue of ["app-org-manager-secret","runner-org-manager-secret","test-token-never-publish","LZC_SERVICE_ACCOUNT_KEY"])assert.ok(!JSON.stringify(binding).includes(privateValue));
 assert.throws(()=>validateProductionBindings({...binding,projectId:runnerId},id));
 assert.throws(()=>validateProductionBindings({...binding,stateKey:"no"},id));
 assert.throws(()=>validateProductionBindings({...binding,runner:{...binding.runner,org_id:id}},id));
 runtime.release_credentials.value=platform.cf_runtime.value;
 assert.throws(()=>productionBindings(platform,runtime,id),/managers/);
});
test("production consumes published stable source-bound releases and never Dev exception builds",()=>{
 const metadata={schemaVersion:1,repository:"stackitcloud/stackit-landing-zone",tag:"v2.0.0",revision:"a".repeat(40),runId:"123",mode:"accepted-assistant-limitations"};
 const release={tag_name:"v2.0.0",draft:false,prerelease:false,published_at:"2026-11-10T00:00:00Z"};
 assert.equal(productionRelease(metadata,release,metadata.revision),metadata);
 for(const change of [{draft:true},{prerelease:true},{tag_name:"v2.0.0-rc.1"},{published_at:null}])assert.throws(()=>productionRelease(metadata,{...release,...change},metadata.revision));
 assert.throws(()=>productionRelease({...metadata,mode:"dev-skip-assistant-qualification"},release,metadata.revision));
 assert.throws(()=>productionRelease(metadata,release,"b".repeat(40)));
 const run={id:123,run_attempt:1,path:".github/workflows/configurator-release.yml",head_sha:metadata.revision,head_repository:{full_name:metadata.repository},head_branch:"main",event:"workflow_dispatch"};
 const jobs=[{name:"build-accepted-assistant-limitations",status:"completed",conclusion:"success"}];
 const artifacts=[{id:456,name:"configurator-release-123",expired:false,workflow_run:{id:123,head_sha:metadata.revision}}];
 assert.equal(approvedReleaseSource(run,jobs,artifacts,"123",metadata.mode,"999").revision,metadata.revision);
 assert.throws(()=>approvedReleaseSource(run,jobs,artifacts,"123","qualified","999"));
 const directory=mkdtempSync(join(tmpdir(),"lzc-prod-artifact-"));
 try{
  for(const name of ["release.tar.gz","runner.tar.gz"])writeFileSync(join(directory,name),"synthetic-bundle");
  const source={revision:metadata.revision,runId:"123",mode:metadata.mode};
  const manifest=createReleaseManifest(directory,source);
  assert.equal(manifest.assistantQualified,false);
  assert.equal(manifest.target,"lzc-prod");
  assert.deepEqual(verifyReleaseManifest(directory,source),manifest);
  assert.throws(()=>verifyReleaseManifest(directory,{...source,mode:"qualified"}));
  writeFileSync(join(directory,"release-manifest.json"),JSON.stringify({...manifest,assistantQualified:true}));
  assert.throws(()=>verifyReleaseManifest(directory,source));
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test("a controlled security assessment expires for later production redeployments too",()=>{
 const revision="a".repeat(40), now=Date.now();
 const metadata={schemaVersion:1,repository:"stackitcloud/stackit-landing-zone",tag:"v2.6.0",revision,runId:"123",mode:"skip",
  manualSecurityReview:{policyRevision:"b".repeat(40),receiptSha256:"c".repeat(64),expiresAt:new Date(now+86400000).toISOString(),retainedInspectionIds:[]}};
 const release={tag_name:"v2.6.0",draft:false,prerelease:false,published_at:new Date(now).toISOString()};
 assert.equal(productionRelease(metadata,release,revision),metadata);
 for(const changes of [{expiresAt:new Date(now-1).toISOString()},{expiresAt:"invalid"},{expiresAt:new Date(now+32*86400000).toISOString()},{policyRevision:"invalid"},{receiptSha256:"invalid"},{approved:true}]){
  assert.throws(()=>productionRelease({...metadata,manualSecurityReview:{...metadata.manualSecurityReview,...changes}},release,revision),/security assessment/);
 }
});
for (const stage of ["lzc-dev","lzc-prod"]) test(stage+" rolling activation keeps existing replicas running and rejects unsuccessful deployments",()=>{
 const directory=mkdtempSync(join(tmpdir(),"lzc-prod-rolling-"));
 try{
  writeFileSync(join(directory,"app-vars.json"),"{}");
  writeFileSync(join(directory,"app-stage.json"),JSON.stringify({app:id,package:id,build:id,droplet:id}));
  for(const reason of ["DEPLOYED","CANCELED"]){
   const replies={
    [`/v3/apps/${id}`]:{name:"landing-zone-configurator",state:"STARTED",relationships:{space:{data:{guid:id}}}},
    [`/v3/builds/${id}`]:{state:"STAGED",package:{guid:id},droplet:{guid:id}},
    [`/v3/droplets/${id}`]:{state:"STAGED",relationships:{app:{data:{guid:id}}}},
    "/v3/deployments":{guid:id},
    [`/v3/deployments/${id}`]:{relationships:{app:{data:{guid:id}}},status:{value:"FINALIZED",reason}},
    [`/v3/apps/${id}/processes`]:{resources:[{guid:id,type:"web",instances:3}]},
    [`/v3/processes/${id}/stats`]:{resources:[{state:"RUNNING"},{state:"RUNNING"},{state:"RUNNING"}]},
   };
   writeFileSync(join(directory,"cf"),`#!/usr/bin/env node\nconst fs=require('node:fs'),args=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(join(directory,"calls"))},JSON.stringify(args)+'\\n');if(args[0]==='curl')console.log(JSON.stringify(${JSON.stringify(replies)}[args[1]]));\n`,{mode:0o700});
   const result=spawnSync(process.execPath,[new URL("./activate-release.mjs",import.meta.url).pathname],{env:{...process.env,PATH:`${directory}:${process.env.PATH}`,LZC_ENVIRONMENT:stage,LZC_PRIVATE:directory,LZC_CF_SPACE_ID:id},encoding:"utf8"});
   assert.equal(result.status===0,reason==="DEPLOYED",result.stderr);
  }
  const calls=readFileSync(join(directory,"calls"),"utf8").trim().split("\n").map(JSON.parse);
  assert.ok(!calls.some(call=>["stop","start","set-droplet"].includes(call[0])));
  const post=calls.find(call=>call[1]==="/v3/deployments");
  const body=JSON.parse(post[post.indexOf("-d")+1]);
  assert.equal(body.strategy,"rolling");assert.equal(body.droplet.guid,id);assert.equal(body.options.max_in_flight,1);
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test("production preparation uses scoped bindings, exact PKCE origin and independently managed scaling without state access",()=>{
 const directory=mkdtempSync(join(tmpdir(),"lzc-prod-prepare-"));
 const apiDist=new URL("../../app/apps/api/dist/",import.meta.url).pathname;
 try{
  const artifact=join(directory,".local/release/apps/api");mkdirSync(artifact,{recursive:true});symlinkSync(apiDist,join(artifact,"dist"),"dir");
  const [platform,runtime]=outputs();
  const env={...process.env,GITHUB_REPOSITORY:"stackitcloud/stackit-landing-zone",GITHUB_REF:"refs/heads/main",LZC_ENVIRONMENT:"lzc-prod",LZC_PUBLISHED_RELEASE:"true",LZC_RELEASE_MODE:"accepted-assistant-limitations",LZC_RELEASE_REVISION:"a".repeat(40),RUNNER_TEMP:directory,GITHUB_ENV:join(directory,"environment"),LZC_RELEASE_BINDINGS:JSON.stringify(productionBindings(platform,runtime,id)),LZC_PROJECT_ID:id,LZC_AUTH_ENABLED:"true",LZC_ASSISTANT_ENABLED:"true",LZC_STACKIT_DEVICE_ENABLED:"true",LZC_STACKIT_CLI_CLIENT_APPROVED:"false",LZC_STACKIT_AUTH_FLOW:"authorization-code",LZC_STACKIT_CLIENT_ID:"production-public-client",LZC_STACKIT_REDIRECT_URI:"https://app.landing-zone.runs.onstackit.cloud/auth/stackit/callback",LZC_EXECUTION_ENABLED:"true",LZC_APPLICATION_EXECUTION_ENABLED:"true",LZC_DEPLOYMENT_ARTIFACT_KEY:Buffer.alloc(32,5).toString("base64"),LZC_GITHUB_CLIENT_ID:"",LZC_GITHUB_CLIENT_SECRET:""};
  const run=mode=>spawnSync(process.execPath,[new URL("./prepare-release.mjs",import.meta.url).pathname,mode],{env,cwd:directory,encoding:"utf8"});
  assert.equal(run("backend").status,0);
  assert.match(run("application").stderr,/Production requires workload federation/);
  env.LZC_WORKLOAD_FEDERATION_REQUIRED="true";
  assert.match(run("application").stderr,/Incomplete workload federation configuration/);
  env.LZC_WORKLOAD_SIGNING_PEM="test-only";
  env.LZC_WORKLOAD_PUBLIC_JWKS='{"keys":[]}';
  const result=run("application");assert.equal(result.status,0,result.stderr);
  const prepared=JSON.parse(readFileSync(join(directory,"lzc-release/app-vars.json"),"utf8"));
  assert.equal(prepared.LZC_RUNNER_POOL_SIZE,"4");assert.equal(prepared.LZC_APP_INSTANCES,undefined);assert.equal(prepared.LZC_APP_ROUTE,"app.landing-zone.runs.onstackit.cloud");assert.equal(prepared.LZC_ASSISTANT_ENABLED,"true");assert.equal(prepared.LZC_RUNNER_CF_USERNAME,"runner-space-deployer");
  env.LZC_RUNNER_POOL_SIZE="2";assert.notEqual(run("application").status,0,"Stale capacity must not override reviewed production capacity");env.LZC_RUNNER_POOL_SIZE="4";
  assert.ok(!JSON.stringify(prepared).includes("org-manager"));assert.equal(existsSync(join(directory,"lzc-release/platform.backend.hcl")),false);
  const mailout={schemaVersion:1,projectId:id,domainId:id,senderId:runnerId,from:"notifications@landing-zone.runs.onstackit.cloud",host:"smtp.mailout.eu01.stackit.cloud",port:25,username:"synthetic-smtp-user",password:"synthetic-smtp-password"};
  env.LZC_MAILOUT_BINDINGS=JSON.stringify(mailout);
  assert.equal(run("application").status,0,"Production SMTP preparation must accept the bound project");
  const withMail=JSON.parse(readFileSync(join(directory,"lzc-release/app-vars.json"),"utf8"));
  assert.equal(withMail.LZC_MAILOUT_ENABLED,"true");assert.equal(withMail.LZC_MAILOUT_FROM,mailout.from);
  delete env.LZC_PROJECT_ID;
  assert.notEqual(run("application").status,0,"Missing production project must reject SMTP binding");
  env.LZC_PROJECT_ID=runnerId;
  assert.notEqual(run("application").status,0,"Another project must not accept the SMTP binding");
  env.LZC_PROJECT_ID=id;
  env.LZC_STACKIT_REDIRECT_URI="https://lzc-dev-configurator.apps.01.cf.eu01.stackit.cloud/auth/stackit/callback";assert.notEqual(run("application").status,0);
  env.LZC_STACKIT_REDIRECT_URI="https://app.landing-zone.runs.onstackit.cloud/auth/stackit/callback";
  env.LZC_RELEASE_MODE="skip";
  assert.equal(run("backend").status,0);
  assert.equal(run("application").status,0);
  assert.equal(JSON.parse(readFileSync(join(directory,"lzc-release/app-vars.json"),"utf8")).LZC_ASSISTANT_ENABLED,"true");
  env.LZC_PUBLISHED_RELEASE="false";assert.notEqual(run("backend").status,0);
  env.LZC_PUBLISHED_RELEASE="true";env.LZC_RELEASE_MODE="dev-skip-assistant-qualification";assert.notEqual(run("backend").status,0);
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test("space-scoped account creation waits for its provisioning principal's developer role",()=>{
 const hcl=readFileSync(new URL("../runtime/2-deployment-identities.tf",import.meta.url),"utf8");
 for(const [name,role] of [["release","deployer"],["dispatcher","runner_developer"]]){
  const resource=hcl.split(`resource "cloudfoundry_service_instance" "${name}" {`)[1]?.split('\n}')[0];
  assert.ok(resource,`missing ${name} service`);
  assert.match(resource,new RegExp(`depends_on\\s*=\\s*\\[cloudfoundry_space_role\\.${role}\\]`));
 }
});

test("patch release notes describe their changes and unknown versions require curation",()=>{
 const run=(tag,mode="accepted-assistant-limitations")=>spawnSync(process.execPath,[new URL("./release-notes.mjs",import.meta.url).pathname],{env:{...process.env,LZC_RELEASE_TAG:tag,LZC_RELEASE_MODE:mode},encoding:"utf8"});
 const handover=run("v2.7.0","skip");assert.equal(handover.status,0,handover.stderr);assert.match(handover.stdout,/unsaved draft/);assert.match(handover.stdout,/private runners/);assert.match(handover.stdout,/Assistant live qualification was skipped/);
 const firewall=run("v2.6.11","skip");assert.equal(firewall.status,0,firewall.stderr);assert.match(firewall.stdout,/signed OPNsense catalogue/);assert.match(firewall.stdout,/retain their current firmware/);
 const appliedForget=run("v2.6.10","skip");assert.equal(appliedForget.status,0,appliedForget.stderr);assert.match(appliedForget.stdout,/Plan\/Apply bindings/);assert.match(appliedForget.stdout,/diagnostic ID/);
 const patch=run("v2.0.1");assert.equal(patch.status,0,patch.stderr);assert.match(patch.stdout,/obsolete Development badge/);assert.match(patch.stdout,/all three API replicas/);assert.match(patch.stdout,/#225/);assert.doesNotMatch(patch.stdout,/First production release/);assert.ok(patch.stdout.split(/\s+/).length<150);
 assert.match(run("v2.0.0").stdout,/First production release/);
 const feature=run("v2.1.0","skip");assert.equal(feature.status,0,feature.stderr);assert.match(feature.stdout,/notification inbox/);assert.match(feature.stdout,/Build once/);assert.match(feature.stdout,/#225/);assert.ok(feature.stdout.split(/\s+/).length<180);
 assert.doesNotMatch(run("v2.1.0","qualified").stdout,/not fully qualified/);
 const services=run("v2.2.0","qualified");assert.equal(services.status,0,services.stderr);assert.match(services.stdout,/dedicated managed Git/);assert.match(services.stdout,/PostgreSQL/);assert.doesNotMatch(services.stdout,/#225|not fully qualified/);assert.ok(services.stdout.split(/\s+/).length<180);
 const capacity=run("v2.2.1","qualified");assert.equal(capacity.status,0,capacity.stderr);assert.match(capacity.stdout,/Git100.*80 developers/);assert.match(capacity.stdout,/access-setting replies/);assert.ok(capacity.stdout.split(/\s+/).length<160);
 const consultation=run("v2.2.5","skip");assert.equal(consultation.status,0,consultation.stderr);assert.match(consultation.stdout,/Retain displayed choices/);assert.match(consultation.stdout,/qualification remains incomplete/);assert.match(consultation.stdout,/#292.*#293.*#294.*#295/);assert.ok(consultation.stdout.split(/\s+/).length<180);
 const cleanup=run("v2.3.0","skip");assert.equal(cleanup.status,0,cleanup.stderr);assert.match(cleanup.stdout,/fresh Plan against the existing State/);assert.match(cleanup.stdout,/Delete saved configurations/);assert.match(cleanup.stdout,/Combined requests can still exceed/);assert.ok(cleanup.stdout.split(/\s+/).length<200);
 const forget=run("v2.6.9","skip");assert.equal(forget.status,0,forget.stderr);assert.match(forget.stdout,/without requiring cloud access/);assert.match(forget.stdout,/background cleanup/);assert.match(forget.stdout,/v2.6.9\/landing-zone-configurator\/docs\/production.md/);
 const future=run("v2.0.2");assert.notEqual(future.status,0);assert.match(future.stderr,/Curated release notes required/);
 const retirementProgress=run("v2.3.3","skip");assert.equal(retirementProgress.status,0,retirementProgress.stderr);assert.match(retirementProgress.stdout,/authoritative backend State/);assert.match(retirementProgress.stdout,/OpenTofu progress/);assert.ok(retirementProgress.stdout.split(/\s+/).length<180);
 const profile=run("v2.3.2","skip");assert.equal(profile.status,0,profile.stderr);assert.match(profile.stdout,/no manual project ID/);assert.match(profile.stdout,/Continue retirement/);assert.ok(profile.stdout.split(/\s+/).length<180);
 const retirement=run("v2.3.1","skip");assert.equal(retirement.status,0,retirement.stderr);assert.match(retirement.stdout,/without creating an Application platform binding/);assert.match(retirement.stdout,/completed S3 backend migrations/);assert.ok(retirement.stdout.split(/\s+/).length<180);
});


test("one stage-neutral skip build is promotable to Dev and Prod without qualifying legacy Dev artifacts",()=>{
 const source={revision:"a".repeat(40),runId:"123",mode:"skip"};
 const run={id:123,run_attempt:1,path:".github/workflows/configurator-release.yml",head_sha:source.revision,head_repository:{full_name:"stackitcloud/stackit-landing-zone"},head_branch:"main",event:"workflow_dispatch"};
 const jobs=[{name:"build-skip",status:"completed",conclusion:"success"},{name:"assistant",status:"completed",conclusion:"skipped"}];
 const artifacts=[{id:456,name:"configurator-release-123",expired:false,workflow_run:{id:123,head_sha:source.revision}}];
 for(const caller of ["123","999"]){
  assert.equal(approvedReleaseSource(run,jobs,artifacts,source.runId,"skip",caller).runId,"123");
 }
 const metadata={schemaVersion:1,repository:run.head_repository.full_name,tag:"v2.1.0",revision:source.revision,runId:source.runId,mode:"skip"};
 const release={tag_name:metadata.tag,draft:false,prerelease:false,published_at:"2026-11-16T00:00:00Z"};
 assert.equal(productionRelease(metadata,release,source.revision),metadata);
 const completed={...run,conclusion:"success"};
 assert.equal(verifyProductionBuild(completed,jobs,metadata,source.revision),metadata);
 for(const conclusion of [undefined,null,"failure","cancelled"]){
  assert.throws(()=>verifyProductionBuild({...completed,conclusion},jobs,metadata,source.revision));
 }
 for(const change of [{head_sha:"b".repeat(40)},{path:".github/workflows/foreign.yml"},{head_branch:"feature"},{event:"push"},{run_attempt:2},{head_repository:{full_name:"foreign/repository"}}]){
  assert.throws(()=>verifyProductionBuild({...completed,...change},jobs,metadata,source.revision));
 }
 assert.throws(()=>verifyProductionBuild(completed,[{...jobs[0],conclusion:"failure"}],metadata,source.revision));
 assert.throws(()=>verifyProductionBuild(completed,[{...jobs[0],name:"build-dev-skip-assistant-qualification"}],metadata,source.revision));
 assert.throws(()=>verifyProductionBuild(completed,jobs,{...metadata,mode:"qualified"},source.revision));
 assert.throws(()=>verifyProductionBuild(completed,jobs,{...metadata,mode:"dev-skip-assistant-qualification"},source.revision));
 for(const change of [{head_branch:"feature"},{event:"push"},{run_attempt:2},{head_repository:{full_name:"foreign/repository"}}]){
  assert.throws(()=>approvedReleaseSource({...run,...change},jobs,artifacts,"123","skip","999"));
 }
 for(const conclusion of ["failure","cancelled","success"]){
  assert.throws(()=>approvedReleaseSource(run,[jobs[0],{...jobs[1],conclusion}],artifacts,"123","skip","999"));
 }
 assert.throws(()=>approvedReleaseSource(run,[{...jobs[0],name:"build-dev-skip-assistant-qualification"},jobs[1]],artifacts,"123","skip","999"));
 assert.throws(()=>approvedReleaseSource(run,jobs,artifacts,"123","qualified","999"));
 assert.throws(()=>approvedReleaseSource(run,jobs,[{...artifacts[0],expired:true}],"123","skip","999"));
 const directory=mkdtempSync(join(tmpdir(),"lzc-skip-shared-artifact-"));
 try{
  for(const name of ["release.tar.gz","runner.tar.gz"])writeFileSync(join(directory,name),"same-immutable-bundle");
  const manifest=createReleaseManifest(directory,source);
  assert.equal(manifest.schemaVersion,4);assert.equal(manifest.target,"stage-neutral");assert.equal(manifest.assistantQualified,false);assert.equal(manifest.assistantQualification,"skipped");
  assert.deepEqual(verifyReleaseManifest(directory,source),manifest);
  assert.throws(()=>verifyReleaseManifest(directory,{...source,mode:"qualified"}));
  assert.throws(()=>verifyReleaseManifest(directory,{...source,mode:"dev-skip-assistant-qualification"}));
  for(const change of [{schemaVersion:1},{releaseMode:"qualified"},{target:"lzc-dev"},{assistantQualified:true},{assistantQualification:"passed"},{knownLimitations:[]},{releaseRunId:"456"}]){
   writeFileSync(join(directory,"release-manifest.json"),JSON.stringify({...manifest,...change}));
   assert.throws(()=>verifyReleaseManifest(directory,source));
  }
  writeFileSync(join(directory,"release-manifest.json"),JSON.stringify(manifest));
  writeFileSync(join(directory,"runner.tar.gz"),"tampered");
  assert.throws(()=>verifyReleaseManifest(directory,source),/checksum/);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
import './publish-release.test.mjs';
