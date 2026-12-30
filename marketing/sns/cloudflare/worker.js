// 찾아줘 인스타 게시 알람: 매일 07:00 KST에 GitHub의 "SNS scheduled posts" 워크플로를 깨웁니다.
// GitHub 예약 실행은 몇 시간씩 늦어서, 정각 신호는 Cloudflare Cron이 보냅니다.
// 필요한 설정 (Cloudflare 대시보드 → 이 Worker → 설정):
//   - 트리거 → Cron:  0 22 * * *   (UTC 22:00 = KST 07:00)
//   - 변수 및 비밀 → 비밀(Secret) GH_TOKEN: findnow 저장소 Actions 쓰기 권한만 있는 GitHub 토큰
const REPO = 'lst914-create/findnow';
const WORKFLOW = 'sns-queue.yml';

async function wake(env) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'findnow-sns-alarm',
    },
    body: JSON.stringify({ ref: 'master' }),
  });
  return { status: r.status, body: r.status === 204 ? 'ok' : await r.text() };
}

export default {
  async scheduled(event, env, ctx) {
    const res = await wake(env);
    if (res.status !== 204) throw new Error(`GitHub 호출 실패 ${res.status}: ${res.body}`);
  },
  // 주소로 접속하면 상태만 알려 줌 (실행은 하지 않음)
  async fetch() {
    return new Response('찾아줘 인스타 게시 알람: 매일 07:00 KST에 GitHub 게시 작업을 깨웁니다.\n', {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  },
};
