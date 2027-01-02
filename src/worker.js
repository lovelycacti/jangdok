// 장독대 습격 — 랭킹 서버 (Cloudflare Workers + D1)
// /api/* 요청만 여기서 처리하고, 나머지(게임 화면)는 public 폴더의 파일을 그대로 보여줘요.

// 공통 도구
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const seasonOf = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 7); // 한국 시간 기준 'YYYY-MM'
// 보너스: 이장님 기절 10% + 완벽한 잠입(한 번도 안 들킴) 10%
const rateOf = (ko, perfect) => (ko ? 0.1 : 0) + (perfect ? 0.1 : 0);
const round1 = (x) => Math.round(x * 10) / 10;

// 접속자 구분용: IP를 그대로 저장하지 않고 해시만 남김
async function whoOf(request) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jangdok:' + ip));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

function noDb(env) {
  return !env.DB ? json({ error: 'DB가 연결되지 않았어요. Pages 설정에서 D1 바인딩(DB)을 확인해 주세요.' }, 500) : null;
}

// POST /api/start — 게임 시작 티켓 발급

async function startPost({ request, env }) {
  const bad = noDb(env); if (bad) return bad;
  const who = await whoOf(request);
  const now = Date.now();
  const id = newId();
  await env.DB.prepare('INSERT INTO sessions (id, at, used, who) VALUES (?, ?, 0, ?)').bind(id, now, who).run();
  // 하루 지난 티켓 정리 (가끔만)
  if (Math.random() < 0.05) {
    await env.DB.prepare('DELETE FROM sessions WHERE at < ?').bind(now - 86400e3).run();
  }
  return json({ token: id });
}
// GET  /api/scores?tab=month|all — 랭킹 30위까지
// POST /api/scores — 클리어 기록 등록 (서버에서 다시 검사)

const RATE_MS = 20_000;      // 같은 접속자는 20초에 한 번만 등록
const MIN_PER_JAR = 1.0;     // 장독 1개당 최소 1초

async function scoresGet({ request, env }) {
  const bad = noDb(env); if (bad) return bad;
  const tab = new URL(request.url).searchParams.get('tab') === 'all' ? 'all' : 'month';
  const season = seasonOf(Date.now());
  const q = tab === 'all'
    ? env.DB.prepare('SELECT id, name, t, combo, ko FROM best_all ORDER BY t ASC, combo DESC LIMIT 30')
    : env.DB.prepare('SELECT id, name, t, combo, ko FROM best_month WHERE season = ? ORDER BY t ASC, combo DESC LIMIT 30').bind(season);
  const { results } = await q.all();
  return json({ tab, season, rows: results.map((r) => ({ ...r, ko: !!r.ko })) });
}

async function scoresPost({ request, env }) {
  const bad = noDb(env); if (bad) return bad;
  let b;
  try { b = await request.json(); } catch { return json({ error: '잘못된 요청이에요.' }, 400); }

  const name = String(b.name || '').toUpperCase().replace(/[^A-Z]/g, '');
  const raw = Number(b.raw), n = Number(b.n), combo = Number(b.combo), spotted = Number(b.spotted) || 0;
  const ko = b.ko === true;
  const token = String(b.token || '');

  // 1) 값 검사
  if (!/^[A-Z]{1,10}$/.test(name)) return json({ error: '이름은 영어 알파벳 1~10자로 써 주세요.' }, 400);
  if (![raw, n, combo].every(Number.isFinite) || !Number.isInteger(n) || !Number.isInteger(combo))
    return json({ error: '기록 형식이 올바르지 않아요.' }, 400);
  if (n < 15 || n > 45 || combo < 1 || combo > n || raw > 3600 || raw < n * MIN_PER_JAR || spotted < 0 || spotted > 999)
    return json({ error: '이 기록은 등록할 수 없어요.' }, 400);

  const who = await whoOf(request);
  const now = Date.now();

  // 2) 연속 등록 제한
  const last = await env.DB.prepare('SELECT at FROM rate WHERE who = ?').bind(who).first();
  if (last && now - last.at < RATE_MS) return json({ error: '잠시 후 다시 등록해 주세요.' }, 429);

  // 3) 게임 시작 티켓: 실제로 시작한 판이어야 하고, 주장한 플레이 시간이 실제로 흐른 시간보다 길 수 없음
  const s = token && (await env.DB.prepare('SELECT at, used FROM sessions WHERE id = ?').bind(token).first());
  if (!s || s.used) return json({ error: '게임 시작 기록을 찾을 수 없어요. 새 판을 시작해 주세요.' }, 400);
  const elapsed = (now - s.at) / 1000;
  if (raw > elapsed + 3) return json({ error: '이 기록은 등록할 수 없어요.' }, 400);
  if (elapsed > 3 * 3600) return json({ error: '너무 오래된 판이에요. 새 판을 시작해 주세요.' }, 400);

  // 4) 랭킹 기록은 서버가 직접 계산 (브라우저가 보낸 t는 믿지 않음)
  const rawR = round1(raw);
  // 완벽한 잠입: 한 번도 안 들켰고(spotted 0), 그래서 콤보가 장독 수와 같아야 인정
  const perfect = spotted === 0 && combo === n;
  const t = round1(rawR * (1 - rateOf(ko, perfect)));
  const season = seasonOf(now);
  const id = newId();

  const better = 'WHERE excluded.t < {T}.t OR (excluded.t = {T}.t AND excluded.combo > {T}.combo)';
  await env.DB.batch([
    env.DB.prepare('UPDATE sessions SET used = 1 WHERE id = ?').bind(token),
    env.DB.prepare('INSERT INTO rate (who, at) VALUES (?, ?) ON CONFLICT(who) DO UPDATE SET at = excluded.at').bind(who, now),
    env.DB.prepare('INSERT INTO scores (id, name, t, raw, n, combo, ko, spotted, season, at, who) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, name, t, rawR, n, combo, ko ? 1 : 0, spotted, season, now, who),
    env.DB.prepare('INSERT INTO best_all (name, id, t, combo, ko, at) VALUES (?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET id=excluded.id, t=excluded.t, combo=excluded.combo, ko=excluded.ko, at=excluded.at ' + better.replaceAll('{T}', 'best_all'))
      .bind(name, id, t, combo, ko ? 1 : 0, now),
    env.DB.prepare('INSERT INTO best_month (season, name, id, t, combo, ko, at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(season, name) DO UPDATE SET id=excluded.id, t=excluded.t, combo=excluded.combo, ko=excluded.ko, at=excluded.at ' + better.replaceAll('{T}', 'best_month'))
      .bind(season, name, id, t, combo, ko ? 1 : 0, now),
  ]);

  // 5) 이번 달 순위 알려주기
  const mine = await env.DB.prepare('SELECT t FROM best_month WHERE season = ? AND name = ?').bind(season, name).first();
  const rank = await env.DB.prepare('SELECT COUNT(*) AS c FROM best_month WHERE season = ? AND t < ?').bind(season, mine.t).first();
  return json({ ok: true, id, t, perfect, best: mine.t, monthRank: rank.c + 1, newBest: mine.t === t });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        if (url.pathname === '/api/start' && request.method === 'POST') return await startPost({ request, env });
        if (url.pathname === '/api/scores' && request.method === 'GET') return await scoresGet({ request, env });
        if (url.pathname === '/api/scores' && request.method === 'POST') return await scoresPost({ request, env });
        return json({ error: '없는 주소예요.' }, 404);
      } catch (e) {
        console.error(e);
        const msg = String(e && e.message || e);
        if (/no such table/i.test(msg)) return json({ error: 'DB에 표가 없어요. D1 콘솔에서 schema.sql을 실행해 주세요.' }, 500);
        if (/limit/i.test(msg)) return json({ error: '오늘 랭킹 사용량이 다 찼어요. 내일 다시 시도해 주세요.' }, 503);
        return json({ error: '서버 오류가 났어요. 잠시 후 다시 시도해 주세요.' }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
