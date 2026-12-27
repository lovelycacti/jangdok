-- 장독대 습격 랭킹 DB (Cloudflare D1)
-- D1 콘솔에 이 파일 내용을 통째로 붙여넣고 실행하세요. 여러 번 실행해도 안전해요.

-- 모든 클리어 기록 (지우지 않고 계속 쌓임)
CREATE TABLE IF NOT EXISTS scores (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  t REAL NOT NULL,        -- 랭킹 기록(초) = 실제 시간 - 이장님 보너스
  raw REAL NOT NULL,      -- 실제 플레이 시간(초)
  n INTEGER NOT NULL,     -- 그 판의 장독 개수
  combo INTEGER NOT NULL, -- 최대 콤보
  ko INTEGER NOT NULL,    -- 이장님 기절 여부 (0/1)
  spotted INTEGER NOT NULL,
  season TEXT NOT NULL,   -- 'YYYY-MM' (한국 시간)
  at INTEGER NOT NULL,    -- 등록 시각 (ms)
  who TEXT NOT NULL       -- 접속자 IP의 해시 (원본 IP는 저장 안 함)
);
CREATE INDEX IF NOT EXISTS scores_season_t ON scores(season, t);

-- 명예의 전당: 이름마다 최고 기록 1개
CREATE TABLE IF NOT EXISTS best_all (
  name TEXT PRIMARY KEY,
  id TEXT NOT NULL, t REAL NOT NULL, combo INTEGER NOT NULL, ko INTEGER NOT NULL, at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS best_all_t ON best_all(t, combo);

-- 이번 달 랭킹: 시즌·이름마다 최고 기록 1개
CREATE TABLE IF NOT EXISTS best_month (
  season TEXT NOT NULL, name TEXT NOT NULL,
  id TEXT NOT NULL, t REAL NOT NULL, combo INTEGER NOT NULL, ko INTEGER NOT NULL, at INTEGER NOT NULL,
  PRIMARY KEY (season, name)
);
CREATE INDEX IF NOT EXISTS best_month_t ON best_month(season, t, combo);

-- 게임 시작 티켓: 실제로 게임을 시작한 판만 기록을 올릴 수 있게
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, who TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_at ON sessions(at);

-- 연속 등록 제한
CREATE TABLE IF NOT EXISTS rate (
  who TEXT PRIMARY KEY, at INTEGER NOT NULL
);
