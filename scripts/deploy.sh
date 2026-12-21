#!/bin/sh
# Stage only the clock and its public assets, outside the checkout.
set -eu
cd "$(dirname "$0")/.."
# Use the Overview login, never the default Wrangler account or its cache.
export HOME="$HOME/.config/overview-wrangler"
if [ ! -s "$HOME/.wrangler/config/default.toml" ]; then
  echo "Overview Wrangler login missing. Deployment stopped." >&2
  exit 1
fi
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL CF_API_TOKEN CF_API_KEY CF_EMAIL CF_ACCOUNT_ID
account=$(node -p 'JSON.parse(require("fs").readFileSync("wrangler.jsonc", "utf8")).account_id')
if ! printf '%s\n' "$account" | grep -Eq '^[0-9a-f]{32}$'; then
  echo "Invalid Overview account ID. Deployment stopped." >&2
  exit 1
fi
export CLOUDFLARE_ACCOUNT_ID="$account"

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/site"
cp wrangler.jsonc "$stage/"
# A new account must never get a new Worker as a side effect of deployment.
wrangler deployments list --config "$stage/wrangler.jsonc" >/dev/null || {
  echo "Cannot verify the existing Overview Worker. Deployment stopped." >&2
  exit 1
}
git ls-files -- index.html js asset > "$stage/files"
while IFS= read -r file; do
  mkdir -p "$stage/site/$(dirname "$file")"
  cp "$file" "$stage/site/$file"
done < "$stage/files"
wrangler deploy --config "$stage/wrangler.jsonc" "$@"
