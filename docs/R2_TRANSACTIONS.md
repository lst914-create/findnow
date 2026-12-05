# 실거래 이력 R2 적재

실거래 원본은 Supabase DB 대신 Cloudflare R2에 gzip 압축 JSON으로 보관합니다. 앱은 단지별 최근 60개월 매매·전월세 이력을 이 보관소에서 읽습니다. 거래 월과 종류별 수집 완료표도 함께 저장하여 실패한 구간만 다시 적재할 수 있습니다.

## 준비

1. Cloudflare 대시보드에서 R2 버킷을 만들고, 해당 버킷에 읽기/쓰기 권한만 있는 S3 API 토큰을 발급합니다. 버킷 생성이나 토큰 발급 과정에서 결제·유료 플랜 동의 화면이 나오면 동의하지 말고 멈춥니다.
2. 프로젝트 루트의 `.env.local`에 아래 네 값을 추가합니다. 비밀 키는 저장소나 채팅에 올리지 않습니다.

```dotenv
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
```

3. 먼저 한 지역을 시험 적재하고 Cloudflare 대시보드에서 저장량을 확인합니다.

```powershell
npm run sync:transactions-r2 -- 11110 --months=60 --resume --concurrency=1
```

4. 시험 결과와 R2 사용량이 예상대로인지 확인한 뒤 전국 적재를 시작합니다.

```powershell
npm run sync:transactions-r2 -- --all --months=60 --resume --concurrency=1
```

중단 후 같은 명령을 다시 실행하면 완료표가 있는 월·종류는 건너뜁니다. 호출 제한이 확인되면 낮은 동시성으로 유지하고 `--resume`으로 재개합니다.

## 전국 누락 확인

```powershell
npm run verify:transactions-r2
```

검증 기준은 지역 코드 수 × 최근 60개월 × 매매·전월세 2종입니다. 완료표가 없는 구간이나 API 원본 건수와 저장 건수가 다른 구간은 누락으로 표시하며, 모두 채워져야 100%입니다. 이 검증은 API가 반환한 거래를 기준으로 하므로 거래가 없었던 월도 정상 완료 구간으로 셉니다.

## 비용 기준

R2 사용량과 요금은 Cloudflare 계정의 현재 무료 제공량 및 요금표를 따릅니다. 전국 적재 전에는 한 지역 시험 결과로 저장량을 확인하고 무료 제공량 범위 안에 드는지 직접 확인합니다. 이 절차는 결제나 유료 전환을 자동으로 승인하지 않습니다.
