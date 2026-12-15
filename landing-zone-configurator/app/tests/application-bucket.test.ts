import { expect, it } from "vitest";
import { applicationBucket } from "../apps/api/src/plans/service.js";

it("derives only the unique live EU01 bucket linked to the applied management project", () => {
  const project = "67ca145c-98b5-4321-889e-f8b9b840b52e";
  const name = "test-" + project + "-tfstate";
  const outputs = {
    management_bucket_name_tfstate: { value: name },
    management_project_id: { value: project },
  };
  const attributes = { project_id: project, name, region: "eu01" };
  const resource = {
    mode: "managed",
    module: "module.management",
    type: "stackit_objectstorage_bucket",
    name: "tfstate",
    instances: [{ attributes }],
  };
  expect(applicationBucket({ resources: [resource], outputs })).toBe(name);
  for (const resources of [
    [],
    [resource, resource],
    [{ ...resource, mode: "data" }],
    [{ ...resource, instances: [{ attributes, deposed: "old" }] }],
    [
      {
        ...resource,
        instances: [{ attributes: { ...attributes, region: "eu02" } }],
      },
    ],
    [
      {
        ...resource,
        instances: [{ attributes: { ...attributes, project_id: "different" } }],
      },
    ],
  ])
    expect(applicationBucket({ resources, outputs })).toBeUndefined();
});
