#!/usr/bin/env bash
# Rebuild the generated 3D-office part of direct-link/site/public from the game branch.
# Usage: bash direct-link/site/build-public.sh   (optional: GAME_REF=<ref>)
# Generated (not committed): public/index.html, public/src, public/live, public/vendor.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

GAME_REF="${GAME_REF:-freebuff/8af9e08c5f9481efc91e3436}"
PUBLIC="direct-link/site/public"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git archive "$GAME_REF" | tar -x -C "$TMP"
git -C "$TMP" init -q

# The game-fix branch may only carry its office-layout fix as a staged patch in .upload-tmp.
if [ -f "$TMP/.upload-tmp/part-00" ]; then
  cat "$TMP"/.upload-tmp/part-* > "$TMP/game.b64"
  base64 -d < "$TMP/game.b64" | gzip -dc > "$TMP/game.patch"
  git -C "$TMP" apply "$TMP/game.patch"
fi
rm -rf "$TMP/.upload-tmp" "$TMP/.github" "$TMP/game.b64" "$TMP/game.patch"

# Direct Link mode (same-origin on .freebuff.site, ?direct= on GitHub Pages).
if ! grep -q "DIRECT_MODE" "$TMP/src/bridge.js"; then
  git -C "$TMP" apply "$ROOT/direct-link/game/game-direct.patch"
fi

rm -rf "$PUBLIC/src" "$PUBLIC/live"
cp "$TMP/index.html" "$PUBLIC/index.html"
cp -r "$TMP/src" "$PUBLIC/src"
cp -r "$TMP/live" "$PUBLIC/live"

# Runtime libraries from the lockfile. Sites rejects a folder named node_modules in assets,
# so they are copied to public/vendor and the import map is rewritten to match.
if [ ! -f node_modules/three/build/three.module.js ] || [ ! -f node_modules/cannon-es/dist/cannon-es.js ]; then
  npm ci --omit=dev --no-audit --no-fund
fi
rm -rf "$PUBLIC/vendor"
mkdir -p "$PUBLIC/vendor/three/build" "$PUBLIC/vendor/three/examples/jsm/geometries" \
  "$PUBLIC/vendor/three/examples/jsm/utils" "$PUBLIC/vendor/cannon-es/dist"
cp node_modules/three/build/three.module.js node_modules/three/build/three.core.js "$PUBLIC/vendor/three/build/"
cp node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js "$PUBLIC/vendor/three/examples/jsm/geometries/"
cp node_modules/three/examples/jsm/utils/BufferGeometryUtils.js "$PUBLIC/vendor/three/examples/jsm/utils/"
cp node_modules/cannon-es/dist/cannon-es.js "$PUBLIC/vendor/cannon-es/dist/"

node - "$PUBLIC/index.html" <<'NODE'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
s = s.replaceAll('"/node_modules/', '"/vendor/');
s = s.replace(
  'In the demo office, notes are not sent anywhere. Start the bridge and the userscript to send real notes.',
  'The Direct Link office sends notes, whips, promotions and demotions to Freebuff. In the demo office, notes are not sent anywhere.'
);
fs.writeFileSync(p, s);
NODE

echo "public assets rebuilt from $GAME_REF"
