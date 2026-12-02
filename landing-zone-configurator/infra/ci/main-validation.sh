#!/usr/bin/env bash
set -euo pipefail

[[ "$GITHUB_REF" == refs/heads/main && "$MAIN_VALIDATION_RUN" =~ ^[1-9][0-9]*$ ]]
endpoint="repos/$GITHUB_REPOSITORY/actions/runs/$MAIN_VALIDATION_RUN"
status() {
  gh api "$endpoint" | jq -er --arg sha "$GITHUB_SHA" --arg repo "$GITHUB_REPOSITORY" '
    select(.path == ".github/workflows/validate-configurator.yml" and .event == "push"
      and .head_branch == "main" and .head_sha == $sha and .head_repository.full_name == $repo)
    | if .status == "completed" then .conclusion else "pending" end'
}

result=$(status)
case "$1" in
  verify) [[ "$result" == pending || "$result" == success ]]; exit ;;
  wait) ;;
  *) exit 2 ;;
esac
deadline=$((SECONDS + 900))
while [[ "$result" == pending && $SECONDS -lt $deadline ]]; do
  sleep 15
  result=$(status)
done
if [[ "$result" != success ]]; then
  echo "Main validation $MAIN_VALIDATION_RUN ended with $result" >&2
  exit 1
fi
gh api "$endpoint/jobs?per_page=100" | jq -e '
  [.jobs[] | select(.conclusion == "success") | .name]
  | contains(["browser-desktop","browser-mobile","application","template-catalogue"])' >/dev/null
echo "Qualified by successful main validation $MAIN_VALIDATION_RUN"
