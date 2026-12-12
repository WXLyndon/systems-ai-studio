#!/bin/zsh
set -eu
cd "${0:A:h}"
if [[ ! -f dist/index.html ]]; then
  print '缺少前端构建文件，请先按 README.md 完成 npm ci 和 npm run build。'
  exit 1
fi
exec python3 -m backend.server --open
