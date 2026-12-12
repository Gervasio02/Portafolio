#!/usr/bin/env bash
# Empaqueta portal/vendor/three.min.js con solo las clases de entrada.js.
# Uso: npm i --no-save three@0.187.0 esbuild && bash scripts/three/construir.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
npx esbuild scripts/three/entrada.js --bundle --format=esm --minify --legal-comments=eof \
  --outfile=portal/vendor/three.min.js
