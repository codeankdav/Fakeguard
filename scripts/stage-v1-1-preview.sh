#!/usr/bin/env bash
set -euo pipefail

root="$(git rev-parse --show-toplevel)"; cd "$root"
branch="$(git branch --show-current)"
[[ "$branch" == "feature/v1.1-verification" ]] || { echo "Refusing: wrong branch" >&2; exit 1; }
[[ -z "$(git diff --cached --name-only)" ]] || { echo "Refusing: index is not empty" >&2; exit 1; }
manifest="docs/release/V1_1_RELEASE_CANDIDATE_MANIFEST.txt"
[[ -f "$manifest" ]] || { echo "Missing manifest" >&2; exit 1; }

excluded() {
  case "$1" in
    .env|.env.*|*/.env|*/.env.*|*/.aws/*|*/.ssh/*|*/node_modules/*|*/dist/*|*/build/*|*/coverage/*|*/private-evidence/*|*/browser-session/*|*.pem|*.key|*.p12|*.pfx|*.safetensors|*.pt|*.pth|*.onnx|*.gguf|*.weights) return 0;;
  esac
  return 1
}

paths=()
while IFS= read -r line || [[ -n "$line" ]]; do
  [[ -z "$line" || "$line" == \#* ]] && continue
  if [[ "$line" == */ ]]; then
    while IFS= read -r path; do paths+=("$path"); done < <(git ls-files -- "$line"; find "$line" -type f -not -path '*/node_modules/*' -not -path '*/dist/*' -print 2>/dev/null)
  else
    paths+=("$line")
  fi
done < "$manifest"

for path in "${paths[@]}"; do
  excluded "$path" && { echo "Refusing excluded path: $path" >&2; exit 1; }
  [[ -e "$path" ]] || git ls-files --error-unmatch -- "$path" >/dev/null 2>&1 || { echo "Missing manifest path: $path" >&2; exit 1; }
  git add -- "$path"
done

git diff --cached --check
if command -v gitleaks >/dev/null 2>&1; then
  gitleaks detect --staged --no-banner --redact
else
  echo "Install gitleaks, then run: gitleaks detect --staged --no-banner --redact" >&2
  exit 2
fi
echo "Staged reviewed V1.1 Preview candidate. No commit or push performed."
git diff --cached --name-status
