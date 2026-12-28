#!/bin/sh
# Developer-only GR2 reader and matrix math. Never included in the game bundle.
# Optional argument: an existing study cache with reader/*.js and math.tgz.
set -eu
cache=${1:-}
dest=.playwright-mcp/warlock-deps
mkdir -p .playwright-mcp
if test -e "$dest"; then
  echo "Already prepared: $dest"
  exit 0
fi
root=$(mktemp -d .playwright-mcp/warlock-deps.XXXXXX)
mkdir "$root/reader"
commit=399644b27d521d5e19d80ffd7529fe6eee8ab6af
base=https://raw.githubusercontent.com/carbonenginejs/runtime/$commit/src/resource/formats/gr2/core
for name in reader bitknit2 curves oodle1; do
  if test -n "$cache"; then
    cp "$cache/reader/$name.js" "$root/reader/"
  else
    curl -fsSL "$base/$name.js" -o "$root/reader/$name.js"
  fi
done
if test -n "$cache"; then
  cp "$cache/math.tgz" "$root/"
else
  curl -fsSL https://registry.npmjs.org/gl-matrix/-/gl-matrix-3.4.4.tgz -o "$root/math.tgz"
fi
(
  cd "$root"
  shasum -a 256 -c <<'HASHES'
f74900f3c0b69d1847dc40a477a5db3c42af0de84a4ccfa33c7e3cc69ed4c455  reader/reader.js
9f75ab802220f9ffc643055bb650eff1a059bd6fd8b4e4b8d56d1265dd76a81d  reader/bitknit2.js
eedff8e62d531ff0b7dcc888ed4e8d908a0f325f9abf39ef0bb710296a17e1bc  reader/curves.js
8c44a87eef69cc246d42431a6c2ccbb32263cae6931db828786492d00870dbfc  reader/oodle1.js
e08f1f9fc56d91d2aa1392e51cbc3db00d3eb9572dcb352acd9e187fc1a7e63a  math.tgz
HASHES
  # The licence goes by a variable: the docs check reads a literal .md path as a link to a doc.
  licence=package/LICENSE
  tar -xzf math.tgz package/cjs "$licence.md"
  printf '%s\n' '{"type":"commonjs"}' > package/package.json
  printf '%s\n' '{"type":"module"}' > reader/package.json
)
mv "$root" "$dest"
