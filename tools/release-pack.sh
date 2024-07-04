#!/usr/bin/env bash
set -euo pipefail
source_commit="$(git rev-parse HEAD)"
[[ -z "$(git status --porcelain)" ]] || { echo 'Use a clean checkout' >&2; exit 1; }
export RELIC_SOURCE="$source_commit"
node tools/verify.mjs --bundle .evidence/release-full > .evidence/release-full-verification.json
node tools/verify.mjs --bundle .evidence/release-quick > .evidence/release-quick-verification.json
node tools/verify.mjs .evidence/expedition-demo.json > .evidence/expedition-demo-verification.json
node tools/prove.mjs > .evidence/centerline-proof.json
node tools/map-matrix.mjs > .evidence/map-matrix.json
node tools/release-evidence.mjs
mkdir -p dist
pack_root="$(mktemp -d .evidence/release-staging.XXXXXX)"
trap 'rm -rf -- "$pack_root"' EXIT
mkdir -p "$pack_root/relic-path"
git archive "$source_commit" | tar -x -C "$pack_root/relic-path"
printf '{"source":"%s"}\n' "$source_commit" > "$pack_root/relic-path/BUILD.json"
tar -czf dist/relic-path-kit.tar.gz -C "$pack_root" relic-path
tar -czf dist/relic-path-evidence.tar.gz -C .evidence \
  release-full release-quick release-full-verification.json release-quick-verification.json \
  calibration.json negative.json expedition-demo.json expedition-demo-verification.json \
  centerline-proof.json map-matrix.json browser release-index.json run-logs
cp docs/RELEASE.md dist/RELEASE-NOTES.md
printf '%s\n' "$source_commit" > dist/SOURCE.txt
(
  cd dist
  shasum -a 256 relic-path-kit.tar.gz relic-path-evidence.tar.gz RELEASE-NOTES.md SOURCE.txt > SHA256SUMS
)
