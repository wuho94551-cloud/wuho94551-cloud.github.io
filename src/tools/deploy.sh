#!/bin/bash
# 우호 배포: 빌드 → 테스트 → 통과하면 배포 저장소로 복사. 쓰는 법: tools/deploy.sh <배포 저장소 폴더>
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"; REPO="${1:?배포 저장소 폴더를 알려 주세요}"
cd "$SRC" && python3 tools/build.py && node tests/run.js
# 사이트 파일 (저장소 맨 위)
rm -rf "$REPO/js" "$REPO/css" "$REPO/lib" "$REPO/worker"
cp -r dist/. "$REPO/"
# 원본도 같이 보관 (src/): 원본이 한 곳에만 있으면 잃어버릴 수 있어서요
rm -rf "$REPO/src"; mkdir -p "$REPO/src"
cp -r index.src.html scalp.src.html news.src.html sw.src.js manifest.webmanifest js lib tools tests "$REPO/src/"
cp *.png "$REPO/src/" 2>/dev/null || true; [ -d worker ] && cp -r worker "$REPO/src/"
echo "복사 완료 → $REPO (커밋·푸시는 따로)"
