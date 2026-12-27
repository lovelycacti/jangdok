// 공통 도구
export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export const seasonOf = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 7); // 한국 시간 기준 'YYYY-MM'
export const bonusOf = (raw) => Math.min(30, raw * 0.25); // 이장님 기절: 25% 단축, 최대 30초
export const round1 = (x) => Math.round(x * 10) / 10;

// 접속자 구분용: IP를 그대로 저장하지 않고 해시만 남김
export async function whoOf(request) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jangdok:' + ip));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

export function noDb(env) {
  return !env.DB ? json({ error: 'DB가 연결되지 않았어요. Pages 설정에서 D1 바인딩(DB)을 확인해 주세요.' }, 500) : null;
}
