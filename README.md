# 장독대 습격 — 웹 배포 가이드 (Cloudflare Workers)

GitHub 저장소(`jangdok`)에 이 파일들을 올리면 Cloudflare가 자동으로 배포해서
`https://jangdok.<계정이름>.workers.dev` 주소로 게임과 랭킹이 열려요.

```
public/index.html   게임 화면 (게임 · 튜토리얼)
src/worker.js       랭킹 서버 (게임 시작 티켓 · 랭킹 조회 · 기록 등록과 서버 검사)
wrangler.jsonc      Cloudflare 설정 (사이트 이름, 주소 켜기, DB 연결)
schema.sql          DB 표 만들기 (D1 콘솔에서 한 번 실행)
```

> DB 연결 정보(Database ID)는 `wrangler.jsonc`에 이미 들어 있어요.
> 다른 DB를 쓰게 되면 그 파일의 `database_id`만 바꾸면 돼요.

---

## 처음 설정 (이미 한 단계는 건너뛰세요)

1. **DB 만들기:** Storage & databases → D1 SQL Database → Create Database → 이름 `jangdok-db`
2. **표 만들기:** jangdok-db → Console에 `schema.sql` 전체를 붙여넣고 Execute
   - 확인: Console에서 `SELECT name FROM sqlite_master WHERE type='table';` 실행 → `scores`, `best_all`, `best_month`, `sessions`, `rate`가 보이면 성공
3. **GitHub에 올리기:** 저장소 → Add file → Upload files → 이 폴더 안의 것 전부(`public`, `src`, `wrangler.jsonc`, `schema.sql`, `README.md`)를 드래그 → Commit changes
   - 예전에 올린 `functions` 폴더가 남아 있어도 괜찮아요. 쓰이지 않아요.
4. **배포 확인:** Compute → Workers & Pages → jangdok → Deployments에서 맨 위가 **Ready**가 될 때까지 1~2분 기다리기
   - Failed가 뜨면: Settings → Build에서 Deploy command가 `npx wrangler deploy`인지 확인 → 다시 배포
5. **주소 확인:** jangdok Overview의 Domains and routes에서 `jangdok.<계정이름>.workers.dev`가 켜져 있는지 확인
6. **랭킹 확인:** 주소로 들어가 [랭킹 보기] → "이번 달 첫 기록의 주인공이 되어 보세요!"가 나오면 성공. 한 판 클리어하고 등록까지 해 보기

---

---

## 업데이트 기록

### 2027-01 · 튜토리얼 · 아이템(고무신, 엿) · 콤보 규칙 · 보너스 규칙 변경
- GitHub에서 `public/index.html`과 `src/worker.js` 두 개를 새 파일로 바꿔요. DB는 그대로예요.
- 보너스: 이장님 기절 −10%, 한 번도 안 들키고 클리어(완벽한 잠입) −10%. 기록 계산은 서버가 해요.

## 운영 메모

**게임 수정할 때**
GitHub 저장소에서 `public/index.html`을 새 파일로 교체(Add file → Upload files)하면 1~2분 뒤 자동으로 반영돼요. 랭킹 기록은 DB에 따로 있어서 지워지지 않아요.

**기록이 쌓이는 방식**
- `scores`: 모든 클리어 기록 (지우지 않음)
- `best_all`: 명예의 전당 — 이름마다 최고 기록 1개
- `best_month`: 이번 달 랭킹 — 시즌(YYYY-MM, 한국 시간)·이름마다 최고 기록 1개. 매달 1일에 자동으로 새 시즌.

**서버가 막는 것**
- 게임을 실제로 시작하지 않은 기록 (시작 티켓 없음 / 재사용)
- 실제로 흐른 시간보다 짧다고 주장하는 기록
- 장독 1개당 1초 미만, 콤보가 장독 수보다 많은 기록
- 같은 접속자의 20초 안 재등록
- 랭킹 기록(t)은 서버가 직접 계산해요. 브라우저가 보낸 값은 믿지 않아요.

**이상한 기록 지우기** (D1 → Console)
```sql
DELETE FROM best_all   WHERE name = 'BADNAME';
DELETE FROM best_month WHERE name = 'BADNAME';
```

**규칙을 바꿔서 새 시즌을 열 때** (명예의 전당 초기화, 전체 기록은 남김)
```sql
DELETE FROM best_all;
```

**사용량 확인**
D1 → jangdok-db → Metrics. 무료 한도: 하루 읽기 500만 행 · 쓰기 10만 행 · 저장 5GB.
한도를 넘으면 돈이 나가지 않고, 그날 랭킹만 멈췄다가 다음 날(한국 시간 오전 9시) 풀려요.
