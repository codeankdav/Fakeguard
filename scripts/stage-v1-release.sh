#!/usr/bin/env bash
set -euo pipefail

repo_root="$(git rev-parse --show-toplevel 2>/dev/null)" || {
  echo "Run this script from a Git worktree." >&2
  exit 1
}
cd "$repo_root"

if [[ "$(basename "$repo_root")" != "trustshield-v1" || ! -f package.json || ! -f pnpm-workspace.yaml ]]; then
  echo "Refusing to run outside the trustshield-v1 workspace." >&2
  exit 1
fi

expected_branch="release/v1-text-url"
actual_branch="$(git branch --show-current)"
if [[ "$actual_branch" != "$expected_branch" ]]; then
  echo "Refusing to stage on '$actual_branch'; expected '$expected_branch'." >&2
  exit 1
fi

manifest="scripts/v1-release-files.txt"
if [[ ! -f "$manifest" || ! -f scripts/stage-v1-release.sh ]]; then
  echo "Release allowlist or staging script is missing." >&2
  exit 1
fi

if ! git diff --cached --quiet; then
  echo "Refusing to run with staged changes. Unstage or review them first." >&2
  git diff --cached --name-status >&2
  exit 1
fi

declare -A allowed=()
paths=()
while IFS= read -r path || [[ -n "$path" ]]; do
  [[ -z "$path" ]] && continue
  [[ "$path" == \#* ]] && continue
  if [[ "$path" = /* || "$path" == *".."* || "$path" == *$'\t'* ]]; then
    echo "Invalid path in $manifest: $path" >&2
    exit 1
  fi
  if [[ -n "${allowed[$path]+yes}" ]]; then
    echo "Duplicate path in $manifest: $path" >&2
    exit 1
  fi
  allowed["$path"]=1
  paths+=("$path")
done < "$manifest"

for required in "$manifest" scripts/stage-v1-release.sh docs/release/V1_RELEASE_CHECKLIST.md artifacts/fakeguard/vite.config.ts artifacts/mockup-sandbox/vite.config.ts; do
  if [[ -z "${allowed[$required]+yes}" ]]; then
    echo "Required reviewed release path is absent from $manifest: $required" >&2
    exit 1
  fi
done

while IFS= read -r -d '' entry; do
  status="${entry:0:2}"
  path="${entry:3}"
  if [[ "$status" != "??" && "${status:0:1}" != " " ]]; then
    echo "Refusing to run with staged changes: $path" >&2
    exit 1
  fi
  if [[ -z "${allowed[$path]+yes}" ]]; then
    echo "Unexpected changed or untracked path outside the reviewed V1 allowlist: $path" >&2
    exit 1
  fi
done < <(git status --porcelain=v1 -z --untracked-files=all)

is_excluded_path() {
  case "$1" in
    .env|.env.*)
      case "$1" in
        .env.example|.env.production.example) return 1 ;;
        *) return 0 ;;
      esac
      ;;
  esac
  case "/$1/" in
    */.env/|*/.env.*/*|*/.aws/*|*/.ssh/*) return 0 ;;
    */playwright/.auth/*|*/storageState.json/*|*/private-evidence/*|*/local-evidence/*|*/browser-session/*|*/chrome-profile/*) return 0 ;;
    */node_modules/*|*/dist/*|*/coverage/*|*/.next/*|*/out-tsc/*|*/build/*) return 0 ;;
  esac
  case "$1" in
    *credentials*|*private-evidence*|*.pem|*.key|*.p12|*.pfx|*.safetensors|*.pt|*.pth|*.onnx|*.gguf|*.model|*.weights) return 0 ;;
  esac
  return 1
}

for path in "${paths[@]}"; do
  if is_excluded_path "$path"; then
    echo "Excluded credentials, private data, model, or build path appears in allowlist: $path" >&2
    exit 1
  fi
  if [[ ! -e "$path" ]] && ! git ls-files --error-unmatch -- "$path" >/dev/null 2>&1; then
    echo "Allowlisted path is neither present nor a tracked deletion: $path" >&2
    exit 1
  fi
done

# Add each path separately. This includes reviewed tracked deletions and never
# sweeps unrelated worktree content into the index.
for path in "${paths[@]}"; do
  git add -- "$path"
done

secret_pattern='-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{20,}|AIza[0-9A-Za-z_-]{35}|sk_(live|test)_[A-Za-z0-9_-]{24,}|gsk_[A-Za-z0-9_-]{24,}|Bearer[[:space:]]+[A-Za-z0-9._-]{40,}|(api[_-]?key|secret|token|password)[[:space:]]*[:=][[:space:]]*"?[A-Za-z0-9_./+=-]{24,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}'
while IFS= read -r -d '' path; do
  if is_excluded_path "$path"; then
    echo "Excluded path was staged: $path" >&2
    exit 1
  fi
  if git show ":$path" 2>/dev/null | grep -aEq "$secret_pattern"; then
    echo "Potential credential found in staged content: $path" >&2
    exit 1
  fi
done < <(git diff --cached --name-only --diff-filter=ACMR -z)

git diff --cached --check

echo "Staged V1 release files:"
git diff --cached --name-status
echo
echo "Staged summary:"
git diff --cached --stat
echo
echo "Staging complete. No commit or push was performed."
