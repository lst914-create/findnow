/**
 * 국토교통부 실거래가 API 복구 감지 모니터 & 자동 전국 수집기
 * - 3분마다 국토부 API 정상화 여부를 헬스체크합니다.
 * - 정부 서버 연계 정상화(정상 응답) 감지 즉시 전국 단지 실거래 적재(sync-transactions-cache)를 자동 실행합니다.
 * - 적재 완료 후 본 스크립트 파일은 자동으로 삭제(Self-cleanup)됩니다.
 */
const https = require('https');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// 1. .env.local 로드
const envPath = path.resolve(__dirname, '..', '.env.local');
let apiKey = '';
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split('\n');
  for (const line of lines) {
    const m = line.trim().match(/^DATA_GO_KR_API_KEY=(.*)$/);
    if (m) apiKey = m[1].trim();
  }
}
if (!apiKey) {
  console.error('[ERROR] DATA_GO_KR_API_KEY가 .env.local에 없습니다.');
  process.exit(1);
}

const CHECK_INTERVAL_MS = 60 * 60 * 1000; // 1시간 주기
const LOG_FILE = path.resolve(__dirname, '..', 'auto-sync-status.log');

function log(msg) {
  const ts = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  const line = `[${ts}] ${msg}\n`;
  console.log(line.trim());
  fs.appendFileSync(LOG_FILE, line);
}

function checkMolitApi() {
  return new Promise((resolve) => {
    const url = `https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade?serviceKey=${apiKey}&LAWD_CD=11680&DEAL_YMD=202410&numOfRows=1&pageNo=1`;
    const req = https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (data.includes('<resultCode>00</resultCode>') || data.includes('<item>')) {
          resolve({ ok: true, msg: '정상 응답 수신' });
        } else if (data.includes('HTTP_ERROR') || data.includes('<returnReasonCode>04</returnReasonCode>')) {
          resolve({ ok: false, msg: '국토부 서버 점검/연계 에러(04) 지속 중' });
        } else {
          resolve({ ok: false, msg: `기타 응답: ${data.slice(0, 100).replace(/\n/g, ' ')}` });
        }
      });
    });
    req.on('error', (err) => resolve({ ok: false, msg: `네트워크 에러: ${err.message}` }));
    req.setTimeout(8000, () => {
      req.destroy();
      resolve({ ok: false, msg: '요청 타임아웃' });
    });
  });
}

async function runNationwideSync() {
  log('=====================================================');
  log('🚀 국토부 실거래가 API 정상화 확인! 전국 단지 실거래 수집 배치를 시작합니다.');
  log('=====================================================');

  const tsxPath = path.resolve(__dirname, '..', 'node_modules', '.bin', 'tsx.cmd');
  const targetScript = path.resolve(__dirname, 'sync-transactions-cache.ts');

  return new Promise((resolve, reject) => {
    const child = spawn(tsxPath, [targetScript, '--all'], {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'inherit',
      shell: true,
      env: process.env
    });

    child.on('close', (code) => {
      if (code === 0) {
        log('✅ 전국 단지 실거래가 Supabase Storage 적재 완료 (종료코드: 0)');
        resolve();
      } else {
        log(`❌ 수집 프로세스 종료코드: ${code}`);
        reject(new Error(`Exit code ${code}`));
      }
    });
  });
}

async function main() {
  log('국토부 API 복구 모니터링 데몬이 시작되었습니다. (주기: 1시간)');

  while (true) {
    log('국토교통부 API 상태 확인 중...');
    const result = await checkMolitApi();

    if (result.ok) {
      log(`[감지 성공] ${result.msg}`);
      try {
        await runNationwideSync();
        log('모든 작업이 성공적으로 완료되었습니다.');

        // 자가 삭제 (Self-cleanup)
        log('임시 모니터링 스크립트 및 로그 파일 삭제를 진행합니다.');
        try {
          if (fs.existsSync(LOG_FILE)) fs.unlinkSync(LOG_FILE);
          if (fs.existsSync(__filename)) fs.unlinkSync(__filename);
          log('정리 완료. 프로세스를 종료합니다.');
        } catch (e) {
          console.error('파일 삭제 중 오류:', e.message);
        }
        process.exit(0);
      } catch (err) {
        log(`배치 실행 중 오류 발생: ${err.message}. 10분 후 재시도합니다.`);
        await new Promise(r => setTimeout(r, 10 * 60 * 1000));
      }
    } else {
      log(`[미복구] ${result.msg}. ${CHECK_INTERVAL_MS / 60000}분 후 다시 확인합니다.`);
      await new Promise(r => setTimeout(r, CHECK_INTERVAL_MS));
    }
  }
}

main().catch(err => {
  log(`치명적 오류 발생: ${err.message}`);
  process.exit(1);
});
