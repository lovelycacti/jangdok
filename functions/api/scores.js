// GET  /api/scores?tab=month|all — 랭킹 30위까지
// POST /api/scores — 클리어 기록 등록 (서버에서 다시 검사)
import { json, seasonOf, bonusOf, round1, whoOf, newId, noDb } from './_lib.js';

const RATE_MS = 20_000;      // 같은 접속자는 20초에 한 번만 등록
const MIN_PER_JAR = 1.0;     // 장독 1개당 최소 1초

export async function onRequestGet({ request, env }) {
  const bad = noDb(env); if (bad) return bad;
  const tab = new URL(request.url).searchParams.get('tab') === 'all' ? 'all' : 'month';
  const season = seasonOf(Date.now());
  const q = tab === 'all'
    ? env.DB.prepare('SELECT id, name, t, combo, ko FROM best_all ORDER BY t ASC, combo DESC LIMIT 30')
    : env.DB.prepare('SELECT id, name, t, combo, ko FROM best_month WHERE season = ? ORDER BY t ASC, combo DESC LIMIT 30').bind(season);
  const { results } = await q.all();
  return json({ tab, season, rows: results.map((r) => ({ ...r, ko: !!r.ko })) });
}

export async function onRequestPost({ request, env }) {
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
  const t = round1(rawR - (ko ? bonusOf(rawR) : 0));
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
  return json({ ok: true, id, t, best: mine.t, monthRank: rank.c + 1, newBest: mine.t === t });
}
