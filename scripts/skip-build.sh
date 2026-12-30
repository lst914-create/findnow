#!/bin/bash
# Vercel이 배포 전에 부른다 (vercel.json ignoreCommand). 0 = 배포 건너뜀, 1 = 배포함.
# 마지막 배포 이후 바뀐 것이 카드뉴스·자동 작업 파일뿐이면 사이트가 똑같으므로 건너뛴다. 판단할 수 없으면 항상 배포한다.
prev="$VERCEL_GIT_PREVIOUS_SHA"
head="${VERCEL_GIT_COMMIT_SHA:-HEAD}"

# 환경변수를 바꾸고 같은 커밋을 다시 배포하는 경우
if [ -z "$prev" ] || [ "$prev" = "$head" ]; then exit 1; fi

# 사이트 서버가 직접 쓰는 scripts 파일 (src/app/api/cron/daily-sync)
used="scripts/daily-sync-transactions.ts"
if git diff --quiet "$prev" "$head" -- . ':(exclude)marketing' ':(exclude).github' ':(exclude)scripts' \
  && git diff --quiet "$prev" "$head" -- "$used"; then
  echo "사이트 파일이 바뀌지 않아 배포를 건너뜁니다."
  exit 0
fi
exit 1
