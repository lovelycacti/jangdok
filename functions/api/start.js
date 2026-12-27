// POST /api/start — 게임 시작 티켓 발급
import { json, whoOf, newId, noDb } from './_lib.js';

export async function onRequestPost({ request, env }) {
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
