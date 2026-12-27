# 장독대 습격 — 웹 배포 가이드

이 폴더를 GitHub에 올리고 Cloudflare Pages에 연결하면 `https://<이름>.pages.dev` 주소로 게임이 열려요.
모든 과정은 **PC 웹브라우저**에서 하고, 명령어는 필요 없어요. 처음이면 30분쯤 걸려요.

```
public/index.html        게임 화면
functions/api/start.js   게임 시작 티켓 발급
functions/api/scores.js  랭킹 조회 · 기록 등록 (서버 검사)
functions/api/_lib.js    공통 도구
schema.sql               DB 테이블 만들기
```

> Cloudflare 화면 메뉴 이름은 자주 바뀌어요. 아래 이름과 조금 달라도 비슷한 메뉴를 찾으면 돼요.

---

## 1. GitHub에 파일 올리기

1. github.com 가입 → 오른쪽 위 **+ → New repository**
2. 이름: `jangdok` → **Create repository**
3. 화면의 **uploading an existing file** 링크 클릭
4. 압축을 푼 `jangdok-web` 폴더를 열고, **안에 있는 것 전부**(`public`, `functions`, `schema.sql`, `README.md`)를 드래그해서 놓기
   - `jangdok-web` 폴더 자체를 놓으면 한 단계 더 들어가서 안 돼요.
5. 아래 **Commit changes** 클릭

## 2. Cloudflare 가입

dash.cloudflare.com 에서 무료 가입 (카드 등록 필요 없음)

## 3. DB 만들기 (D1)

1. 왼쪽 메뉴 **Storage & Databases → D1 SQL Database → Create**
2. 이름: `jangdok-db` → 만들기
3. 만든 DB를 열고 **Console** 탭
4. `schema.sql` 파일을 메모장으로 열어 **전부 복사 → 붙여넣기 → Execute**
5. **Tables** 탭에 `scores`, `best_all`, `best_month`, `sessions`, `rate` 5개가 보이면 성공

## 4. 사이트 만들기 (Pages)

1. 왼쪽 메뉴 **Workers & Pages → Create → Pages 탭 → Connect to Git** (또는 *Import an existing Git repository*)
2. GitHub 연결을 허락하고 `jangdok` 저장소 선택
3. 빌드 설정
   - Framework preset: **None**
   - Build command: **비워 두기**
   - Build output directory: **`public`**
4. **Save and Deploy** → 1~2분 뒤 주소(`https://jangdok-xxx.pages.dev`)가 생겨요

## 5. 사이트와 DB 연결 (중요!)

1. 만든 Pages 프로젝트 → **Settings → Bindings → Add → D1 database**
2. Variable name: **`DB`** (대문자 그대로) / Database: **jangdok-db** → Save
3. **Deployments** 탭 → 맨 위 배포의 **⋯ → Retry deployment**
   - 연결은 다시 배포해야 적용돼요.

## 6. 확인

- 주소로 들어가서 **랭킹 보기** → "이번 달 첫 기록의 주인공이 되어 보세요!"가 나오면 성공
- "DB가 연결되지 않았어요"가 나오면 5번을 다시 확인
- 한 판 클리어하고 이름을 등록해서 랭킹에 뜨는지 확인

---

## 운영 메모

**게임 수정할 때**
GitHub 저장소에서 `public/index.html`을 새 파일로 교체(Add file → Upload files)하면 1~2분 뒤 자동으로 반영돼요.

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
