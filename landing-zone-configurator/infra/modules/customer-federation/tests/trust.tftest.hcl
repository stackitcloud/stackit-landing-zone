mock_provider "stackit" {}

variables {
  bootstrap_project_id  = "00000000-0000-4000-8000-000000000001"
  workspace_id          = "00000000-0000-4000-8000-000000000002"
  profile_id            = "00000000-0000-4000-8000-000000000003"
  issuer_url            = "https://issuer.example.org"
  service_account_email = "training@sa.stackit.cloud"
}

run "bind_customer_account_to_exact_workspace_and_profile" {
  command = plan
  assert {
    condition = (
      stackit_service_account_federated_identity_provider.configurator.service_account_email == var.service_account_email &&
      stackit_service_account_federated_identity_provider.configurator.project_id == var.bootstrap_project_id &&
      stackit_service_account_federated_identity_provider.configurator.issuer == var.issuer_url &&
      length(stackit_service_account_federated_identity_provider.configurator.assertions) == 2 &&
      alltrue([for rule in stackit_service_account_federated_identity_provider.configurator.assertions : rule.operator == "equals"]) &&
      { for rule in stackit_service_account_federated_identity_provider.configurator.assertions : rule.item => rule.value } == {
        aud = "sts.accounts.stackit.cloud"
        sub = "lzc:workspace:00000000-0000-4000-8000-000000000002:profile:00000000-0000-4000-8000-000000000003"
      }
    )
    error_message = "Trust must match the specific customer account, issuer, audience, workspace and profile."
  }
}

run "reject_wildcard_profile" {
  command = plan
  variables {
    profile_id = "*"
  }
  expect_failures = [var.profile_id]
}
