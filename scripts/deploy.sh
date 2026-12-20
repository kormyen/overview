#!/bin/sh
# Stage only the clock and its public assets, outside the checkout.
set -eu
cd "$(dirname "$0")/.."
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/site"
cp wrangler.jsonc "$stage/"
git ls-files -- index.html js asset > "$stage/files"
while IFS= read -r file; do
  mkdir -p "$stage/site/$(dirname "$file")"
  cp "$file" "$stage/site/$file"
done < "$stage/files"
wrangler deploy --config "$stage/wrangler.jsonc" "$@"
