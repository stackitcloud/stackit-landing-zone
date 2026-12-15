import { test } from "node:test";
import assert from "node:assert/strict";
import { checkIdentity, expectedUid } from "./namespace-identity.mjs";
test("never adopt a namespace with a reused name or unrelated state", () => {
  const name="lza-demo";
  const state={version:4,resources:[{mode:"managed",type:"kubernetes_namespace_v1",name:"landing_zone",
    instances:[{attributes:{id:name,metadata:[{uid:"original"}]}}]}]};
  const uid=expectedUid(state,name);
  checkIdentity(uid,name,{metadata:{name,uid}});
  assert.throws(()=>checkIdentity(uid,name,{metadata:{name,uid:"recreated"}}));
  assert.throws(()=>checkIdentity(uid,name,{metadata:{name,uid,deletionTimestamp:"now"}}));
  assert.throws(()=>expectedUid(state,"lza-other"));
  assert.throws(()=>expectedUid({...state,resources:state.resources.concat(state.resources)},name));
});
