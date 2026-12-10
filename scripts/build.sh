#!/bin/sh
set -eu
# Use standalone module interop for the CommonJS svgpath package.
esbuild --bundle --format=esm --target=es2022 --minify --outfile=docs/vendor.js < scripts/geometry.js
esbuild scripts/code-editor.js --bundle --format=esm --target=es2022 --minify --outfile=docs/code-editor.js
esbuild docs/worker.js --bundle --format=iife --target=es2022 --minify --outfile=docs/engine.txt
esbuild scripts/font-contours.js --bundle --format=esm --target=es2022 --minify --outfile=docs/fonts/contours.js
