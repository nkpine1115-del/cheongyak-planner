# 청약 일정 관리 · Cheongyak Planner 🏠

성남·경기·서울의 **관심 단지를 직접 등록해 청약 일정을 관리하는 PC·폰 공용 웹앱**입니다.
입주자모집공고·특별공급·1순위·2순위·무순위·당첨자 발표·서류제출·계약 날짜를 넣으면 **대시보드 D-day 카드, 월간 캘린더, 날짜순 타임라인**에 자동으로 모이고, **자금 계산기**와 **청약 체크리스트**로 자금·준비 상황까지 챙길 수 있습니다. **청약홈 공고** 탭에서는 공공데이터포털 공식 API(한국부동산원_청약홈 분양정보 조회 서비스)로 매일 자동 수집한 최근 분양 공고를 보고 **`+ 관심 단지에 담기`**로 바로 내 보드에 넣을 수 있습니다.

- 구성 파일: `index.html`, `styles.css`, `app.js`, `favicon.svg`, `README.md` + 청약홈 공고 수집용 `scripts/fetch_applyhome.py`, `.github/workflows/fetch-applyhome.yml`, `data/applyhome.json` (빌드 도구 없음, 정적 페이지 → GitHub Pages에 그대로 올리면 됨)
- Firebase SDK: `https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js`, `firebase-database-compat.js` (CDN)
- 폰트: Pretendard Variable CDN (폴백 시스템 산세리프)
- 기록은 **이 브라우저의 `localStorage`**(보드별 키)와 **Firebase Realtime Database의 내 보드**에 함께 저장되어 PC와 폰이 실시간으로 이어집니다.

## 화면 구성

| 영역 | 내용 |
| --- | --- |
| **PC (861px 이상)** | 좌측 딥 네이비 사이드바(대시보드·관심 단지·청약 일정표·자금 계산기·청약 체크리스트·청약홈 공고 + A4 인쇄·요약 + 설정) + 상단바(동기화 배지·단지 추가) + 전역 **지역 필터 바**(전체/성남/경기/서울/기타, 대시보드·관심 단지·일정표에서 표시) |
| **모바일 (860px 이하)** | 하단 탭바 6개(홈·단지·일정·자금·체크·공고) + 상단 동기화 배지·설정 + 관심 단지 추가 FAB + 전역 지역 필터 칩(가로 스크롤). 모든 주요 버튼·입력은 44px 터치 타깃, 페이지 가로 넘침 0 |

디자인 톤은 차분한 부동산/플래너 스타일(딥 슬레이트·네이비 + 에메랄드 포인트, 밝은 배경)입니다.

## 핵심 기능

### 1. 대시보드 (홈)
- **📢 청약홈 다가오는 공고** (실시간 `data/applyhome.json` 연동): 최근 90일 청약홈 공고 226건에서 **오늘(Asia/Seoul) 이후 가장 빠른 다음 일정**(특공·1순위·2순위·무순위·발표·계약)을 뽑아 D-day 순으로 최대 8건을 카드로 보여 줍니다. 각 카드에 D-day 배지, 지역·유형·공급유형 배지, 단지명, 위치·세대수, 다음 일정명·날짜, **`+ 관심 단지에 담기`**(이미 담은 공고는 `담김 ✓`), `공고문` 링크.
  - 대시보드 지역 필터 칩과 연동: `전체`는 관심 지역(**성남·경기·서울**)만, `성남`·`경기`·`서울`·`기타` 칩은 해당 지역만 보여 줍니다.
  - 상단에 **`12/29 08:37 갱신`** 타임스탬프 배지와 새로고침 버튼, 지역별 건수(성남 1 · 경기 28 · 서울 10), `청약홈 공고 탭에서 전체 N건 보기 →` 버튼(해당 지역 필터를 유지한 채 청약홈 공고 탭으로 이동).
  - 데이터가 `needs_key`이거나 오류·빈 결과일 때는 안내 문구와 `연결 방법 보기`/`다시 불러오기`/`전체 지역 보기` 버튼을 보여 줍니다.
- **요약 KPI 4장**
  - 등록 관심 단지 수(지역별 성남·경기·서울·기타 개수)
  - 임박 일정(7일 내, 완료 체크 제외) + 이번 주·전체 예정 건수
  - 다가오는 당첨 발표 D-day(가장 가까운 발표일·단지명)
  - 접수 예정 / 완료 수(특공·1순위·2순위·무순위 기준, 일정 완료 체크 반영)
- **임박 일정 D-day 카드**: 오늘 기준 가장 가까운 일정부터 날짜순으로 표시(최대 8건). D-day/D-Day 배지, 유형 컬러 배지(`공고·특공·1순위·2순위·무순위·발표·계약`), 단지명·날짜·지역, 바로 **완료 체크**(✓)와 **일정 날짜 지우기**(휴지통) 버튼. 완료한 일정은 `완료` 배지 + 줄긋기.
- **관심 단지 패널**: 진행 상태별 개수 요약(관심·준비중·접수완료·당첨·낙첨·보류) + 다음 일정이 가까운 단지 5곳(다음 일정 D-day 표시, 휴지통 삭제).
- 섹션 헤더마다 **`+ 단지 추가`** 버튼. 새 보드는 **빈 상태**로 시작하며(가상 [예시] 샘플 없음), 예전 기본 보드에 남아 있던 손대지 않은 `[예시]` 샘플 3곳은 처음 열 때 자동으로 정리됩니다(사용자가 등록·수정한 실제 단지는 유지).

### 2. 관심 단지 관리 (카드뷰 & 리스트뷰)
- **인라인 빠른 추가**: 단지명 입력 + 지역 선택(`성남/경기/서울/기타`) 후 **Enter 또는 `+ 추가`**로 바로 등록(관심도 3, 민간분양, 관심 상태). 등록 후에도 입력칸에 포커스가 남아 연속 입력 가능, 옆의 `상세` 버튼으로 전체 폼 모달.
- **상세 추가/수정 모달**: 단지명, 지역, 상세 위치(구/동), 공급 유형(`민간분양·공공분양·무순위(줍줍)·임의공급·사전청약·기타`), 진행 상태(`관심·준비중·접수완료·당첨·낙첨·보류`), 세대수, 관심 평형, 예상 분양가(만원 단위 입력 → `7억 8,000만원` 실시간 미리보기), 관심도 별점(1~5), 공식 링크, 메모,
  **청약 핵심 일정 7종**(입주자모집공고일·특별공급 접수일·1순위 접수일·2순위 접수일·무순위 접수일·당첨자 발표일·서류제출·계약 시작일).
  `[예시]` 단지를 수정할 때는 `실제 관심 단지로 전환 ([예시] 라벨 제거)` 체크박스 제공.
- **카드뷰/리스트뷰 전환**, 검색(단지명·위치·평형·메모), 진행 상태 필터, 정렬(관심도 높은 순·다음 일정 임박순·이름순·최근 등록순).
- 카드마다 모든 일정 날짜를 유형 컬러 칩 + D-day/완료로 표시(칩을 누르면 수정 모달), `공식 링크`(새 창), `일정표에서 보기`(다음 일정 달로 이동·선택), `자금 계산`(예상 분양가를 계산기에 채우고 이동).
- **바로 삭제(휴지통) + 6초 `실행 취소` 토스트**: 카드·리스트·모달의 삭제 모두 즉시 삭제 후 토스트의 `실행 취소`로 원래 순서 그대로 복원.

### 3. 청약 일정표 (월간 캘린더 + 날짜순 타임라인)
- 등록한 단지의 일정 날짜 7종이 **월간 달력**과 **타임라인**에 자동으로 표시됩니다.
- **유형 필터 토글**(전체 + 7종, 유형별 건수 표시, 선택한 유형을 다시 누르면 전체)과 전역 **지역 필터**, 월 이동(‹ ›)·`오늘` 버튼.
- 달력 칸을 누르면 **선택한 날짜 패널**에 그날 일정(유형·단지·전체 이름·완료 체크·일정 삭제)이 나오고, **`+ 이 날짜로 단지 추가`** 버튼으로 새 단지 모달을 열면 선택한 날짜를 7개 일정 칸 중 원하는 곳(`공고·특공·1순위·…·계약`)에 한 번에 채워 넣을 수 있습니다.
- **타임라인**: 다가오는 일정을 날짜순(같은 날은 공고→계약 순)으로 묶어 표시. 각 행에서 `완료 체크`·`수정`·일정 날짜 삭제(휴대폰 휴지통) 가능하며, 지난 일정은 `지난 일정 N건 보기`로 펼칩니다.
- 일정을 삭제하면 그 단지의 해당 날짜 칸만 비워지고(단지는 유지) 6초 `실행 취소`로 날짜·완료 상태까지 복원됩니다.

### 4. 자금 계산기
- 분양가(만원)와 보유 현금(만원)을 입력하면 **계약금(10% / 20% 선택) · 중도금(60%) · 잔금(30% / 20%)**과 합계를 자동 계산합니다.
- **총 필요 대출액(부족액)** = 분양가 − 보유 현금, **계약금 대비 보유 현금**(부족/여유), **분양가 대비 남는 현금**을 함께 보여 줍니다.
- 계산 조건은 보드에 저장되고, `관심 단지에서 분양가 불러오기`로 등록 단지의 예상 분양가를 채울 수 있습니다. 중도금 60% 기준이며 실제 비율·대출 한도·취득세 등은 공고문과 은행 조건 확인 안내 문구 포함.

### 5. 청약 체크리스트
- 공통 기본 항목 8개: 청약통장 가입·납입 횟수(예치금), 무주택 세대 요건, 소득·자산 기준, 입주자모집공고문 확인, 세대주·거주기간 요건, 특별공급 대상 여부, 당첨 시 자금 조달 계획, 청약홈 계정·본인인증 준비.
- **인라인 Enter 추가**(`+ 추가` 버튼, 헤더 `+ 항목 추가`는 입력칸으로 포커스), 완료 체크(동그라미 또는 본문 클릭, 완료일 기록), 진행률 막대·%, 휴지통 삭제 + 6초 `실행 취소`.

### 6. 청약홈 공고 (공공데이터포털 공식 API) 🔑
- **`scripts/fetch_applyhome.py`** (표준 라이브러리만 사용, 의존성 0)가 공공데이터포털 **한국부동산원_청약홈 분양정보 조회 서비스**(`data.go.kr` 15098547, Base `https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1`)에서 최근 90일 모집공고를 받아 **`data/applyhome.json`** 으로 정규화합니다.
  - 엔드포인트 3종: `getAPTLttotPblancDetail`(APT) · `getRemndrLttotPblancDetail`(APT 무순위/잔여세대) · `getUrbtyOfctlLttotPblancDetail`(오피스텔/도시형/민간임대/생활숙박시설)
  - `HSSPLY_ADRES` 기준 **성남 / 경기 / 서울 / 기타** 자동 분류(‘경기도 성남시 …’는 성남 우선), 날짜는 `YYYY-MM-DD`로 정규화, `(category, PBLANC_NO)` 중복 제거, 공고일 최신순 정렬
  - 인증키는 `DATA_GO_KR_API_KEY` 환경변수(GitHub Actions Secret)로만 받습니다. Encoding 키/Decoding 키 모두 `unquote` 후 재인코딩해 처리하고, 인증 오류 시 원문 키로 한 번 더 시도합니다.
  - 키가 없으면: 기존에 성공(`ok`) 데이터가 있으면 그대로 두고, 없으면 `{"status": "needs_key", ... "items": []}` 안내 파일을 기록한 뒤 exit 0 (워크플로우 실패 알림 방지). 전체 API 실패 시 `status: "error"` + 메시지를 기록(기존 `items` 보존)하고 exit 1.
- **`.github/workflows/fetch-applyhome.yml`**: 매일 KST 08:00·14:00·20:00(`0 23 * * *` · `0 5 * * *` · `0 11 * * *` UTC) + 수동 `workflow_dispatch`. `DATA_GO_KR_API_KEY` Secret으로 스크립트를 실행하고 `data/applyhome.json` 변경 시 `github-actions[bot]`으로 자동 commit·push.
- **새 탭 `청약홈 공고`** (PC 사이드바 6번째 + 모바일 하단 탭바 6번째 `공고`):
  - `./data/applyhome.json?t=<타임스탬프>`를 필요할 때 fetch(5분 캐시, `새로고침` 버튼으로 즉시 재요청).
  - **`needs_key` 상태**: 오류가 아닌 온보딩 카드 — *“아직 공식 API 키가 연결되지 않았어요”* + 3단계 요약(① `data.go.kr` 무료 활용신청 → ② GitHub Secret `DATA_GO_KR_API_KEY` 저장 → ③ Actions `Run workflow` 실행) + 공식 링크 버튼 3개.
  - **`ok` 상태**: 마지막 업데이트 시각(KST)·건수·출처 메타, **지역 필터**(전체/성남/경기/서울/기타) · **유형 필터**(전체/APT/무순위(줍줍)/오피스텔 등, 칩 재클릭 시 전체) · **검색**(단지명·지역·위치·유형), 공고 카드(단지명·위치·지역/유형/공급 배지·총 세대수·일정 7종 D-day 칩·`공고문 보기` 공식 링크·공고번호).
  - 카드의 **`+ 관심 단지에 담기`** → 내 보드 관심 단지에 **단지명·지역·위치·세대수·일정 7종(공고·특공·1순위·2순위·무순위·발표·계약)·공식 링크·메모**가 그대로 추가되고 토스트로 알려 줍니다. 이미 담긴 공고는 **`담김 ✓`(비활성)** — `ahId`와 단지명(공백·기호 무시) 둘 다로 중복을 막습니다. 담은 단지는 대시보드·일정표(달력·타임라인)·D-day에 자동 연동.
  - **`error` 상태**: 경고 배너(원인·시도 시각·`Actions에서 로그 보기`) — 이전 공고가 있으면 그대로 보여 주고, 없으면 오류 카드만 표시.
- **설정 모달**에 `청약홈 공식 API 연동 상태`(미연결 · 마지막 갱신 시각 · 건수)와 `수동 새로고침 (GitHub Actions)`·`공공데이터포털 API` 링크를 추가했습니다.

### 접근성 · 사용성
- 모든 아이콘 버튼과 입력에 `aria-label`·`title`, 토글 버튼에 `aria-pressed`, 활성 탭에 `aria-current`, `:focus-visible` 포커스 링.
- 빠른 추가 후 포커스 유지, 검색창 입력 중 포커스·커서 유지.
- 모바일 주요 버튼·입력·링크 44px 이상(달력 칸은 칸 전체가 버튼), 모달은 모바일에서 바텀시트로 열림.

## 동기화 · 보드 코드 · 백업

- Firebase 무료 Spark 프로젝트(`kids-planner-sync`)의 **`/planners/{보드 코드}`** 경로에 보드 하나를 통째로 저장합니다. (아이 학습 플래너 `kpl_`, 만다라트 `mdl_`, 업무관리 `wrk_`와 절대 겹치지 않는 **`chg_` 접두사**)
- **기본 보드 코드: `chg_ab7itkl1rnfbpq3pvpbuve19`** (주소에 `?b=`가 없으면 이 보드)
- `?b=chg_...`를 붙이면 그 보드를 엽니다. **`chg_test_`로 시작하는 검증용 보드는 기본 보드로 저장되지 않습니다.**
- **`localStorage`는 보드별로 완전히 분리**됩니다: `cheongyakPlanner.v1:<보드코드>` (예: `cheongyakPlanner.v1:chg_ab7itkl1rnfbpq3pvpbuve19`). 다른 보드를 열어도 서로 섞이지 않습니다.
- 상단 동기화 배지: `🟢 연결됨` / `🔄 동기화 중` / `🔄 연결 중` / `🔒 로컬 모드` / `⚪ 오프라인` / `🔴 연결 오류`. 배지를 누르면 설정이 열립니다.
- 설정 · 백업 · 동기화 패널:
  - 보드 코드 보기 · 복사 · **공유 링크 복사** · 다른 보드로 이동(코드 입력) · **새 보드 만들기(빈 보드)**
    — 새 보드를 만들기 전 확인 모달에 **"지금 보드의 데이터는 새 보드로 복사되지 않아요"**를 명시합니다.
  - **로컬 전용 모드** 토글(브라우저별 설정 `cheongyakPlanner.localonly.v1`) — Firebase에 올리지 않고 이 기기에만 저장. 다시 켜면 이 기기에 더 최근 기록이 있을 때 그 내용을 먼저 올립니다.
  - **JSON 내보내기**(`cheongyak-planner-backup-YYYYMMDD.json`) / **JSON 가져오기**(확인 모달 후 교체)
  - **A4 인쇄 · 요약**: KPI 4개 + ① 관심 단지 목록 ② 다가오는 청약 일정 ③ 다가오는 당첨 발표 ④ 자금 계산 요약 ⑤ 청약 체크리스트를 A4 세로로 출력 (`@media print`, 인쇄 대화상자에서 "PDF로 저장" 가능)
  - **🧹 빈 보드로 시작** — 페이지 안 확인 모달을 거칩니다(`window.confirm` 미사용).
- 변경은 0.25초 디바운스로 보드 전체에 저장됩니다(마지막에 쓴 기기가 이김). 보드가 비어 있으면 이 기기의 내용을 먼저 올리고, 처음 열었을 때 이 기기의 내용이 클라우드보다 최신이면 그 내용을 올립니다.

### 기본 상태 · 예전 [예시] 샘플 정리
- 새 보드·새 방문자의 기본 상태는 **관심 단지 0곳의 빈 보드**입니다(가상 샘플을 기본으로 넣지 않음). 실제 공고는 대시보드의 **청약홈 다가오는 공고**에서 `+ 관심 단지에 담기`로 바로 담을 수 있습니다.
- 예전 버전이 기본값으로 넣어 두었던 `[예시] 성남 판교 뉴홈타운`·`[예시] 경기 광교 에코타운`·`[예시] 서울 마포 리버뷰` 3곳은 **이름·지역·위치·메모·링크가 기본값과 똑같은 `isExample: true` 단지**일 때만 손대지 않은 샘플로 판단해 불러올 때 자동으로 지웁니다. 보드가 그 기본 상태 그대로면 체크리스트·자금 계산기도 빈 기본값으로 되돌리고, 사용자가 추가·수정한 단지가 하나라도 있으면 그대로 둡니다.

## 데이터 구조 (보드 하나 = JSON 하나)

```js
{
  v: 1, updatedAt: 1766...,            // ms 타임스탬프
  complexes: [{
    id, name, region: 'seongnam'|'gyeonggi'|'seoul'|'etc', location,
    supplyType: 'private'|'public'|'unranked'|'random'|'presale'|'etc',
    households, area, price /* 만원 */, interest /* 1~5 */,
    status: 'interested'|'preparing'|'applied'|'won'|'lost'|'hold',
    noticeDate, specialDate, firstDate, secondDate, unrankedDate, announceDate, contractDate, // 'YYYY-MM-DD' 또는 ''
    link, memo, ahId /* 청약홈 공고에서 담은 경우 공고번호 */, isExample, createdAt, updatedAt
  }],
  checklist: [{ id, text, done, doneAt, builtin, createdAt }],
  calc: { price, contractPct: 10|20, cash },   // 만원 단위
  eventDone: { '<complexId>|<type>': timestamp }  // 일정 완료 체크
}
```
- 브라우저 저장 키: `cheongyakPlanner.v1:{보드코드}` (보드별 분리)
- Firebase 경로: `planners/{보드코드}` (예: `planners/chg_ab7itkl1rnfbpq3pvpbuve19`)

## 청약홈 공식 API 연동 설정 (최초 1회)

1. **공공데이터포털 활용신청**: https://www.data.go.kr/data/15098547/openapi.do → `활용신청` → 발급된 인증키 확인 (무료·자동승인).
2. **GitHub Secret 등록**: 저장소 `Settings › Secrets and variables › Actions › New repository secret` → 이름 **`DATA_GO_KR_API_KEY`**, 값에 인증키 붙여넣기.
3. **즉시 수집 실행**: `Actions › 청약홈 공고 자동 수집 › Run workflow` — 1~2분 뒤 `data/applyhome.json`이 `status: "ok"`로 바뀌고 사이트의 `청약홈 공고` 탭에 공고가 채워집니다. 이후 매일 08:00·14:00·20:00(KST)에 자동 갱신됩니다.

> Secret 등록 전에는 `data/applyhome.json`이 `status: "needs_key"`이며, 앱은 이를 오류가 아닌 3단계 온보딩 안내 카드로 보여 줍니다. 로컬에서 직접 수집하려면 `DATA_GO_KR_API_KEY=... python3 scripts/fetch_applyhome.py`를 실행하면 됩니다.

## 배포 방법 (GitHub Pages)

1. GitHub에서 빈 **공개 저장소 `cheongyak-planner`** 를 만듭니다 (예: `https://github.com/nkpine1115-del/cheongyak-planner`).
2. 이 폴더의 파일을 `main` 브랜치 루트에 올립니다.

```bash
cd projects/cheongyak-planner
git init -b main
git add .
git commit -m "청약 일정 관리 웹앱: 관심 단지·청약 일정표·자금 계산기·체크리스트 + Firebase 실시간 동기화"
git remote add origin https://github.com/nkpine1115-del/cheongyak-planner.git
git push -u origin main
```

3. 저장소 **Settings → Pages → Source: Deploy from a branch / Branch: `main` / `/ (root)`** 로 설정 → 몇 분 뒤 `https://nkpine1115-del.github.io/cheongyak-planner/` 에서 열립니다.
4. 다른 기기에서 같은 보드를 쓰려면 같은 주소를 열면 됩니다(기본 보드). 다른 보드로 나누고 싶을 때만 설정의 `공유 링크 복사`(`?b=보드코드`)를 씁니다.

> 이 환경의 GitHub 연결(Pickle GitHub App)에 저장소 생성 권한이 없으면 `gh repo create`가 403으로 막힙니다. 그때는 GitHub 웹에서 빈 공개 저장소 `cheongyak-planner`를 만든 뒤 위 `git push`를 실행하고 Pages를 켜면 됩니다. (완성된 파일 묶음: `downloads/cheongyak-planner.zip`)

## 검증 기록 (2026-12-29) — 청약홈 공고 탭·공식 API 연동

- **문법 검사**: `python3 -m py_compile scripts/fetch_applyhome.py` OK, `esprima.parseScript()`로 `app.js` 전체(2,277줄, 129KB) 파싱 성공.
- **단위 테스트 98/98 통과** (mock API JSON, HTTP 없음): `normalize_date`(여러 날짜 형식) · `classify_region`(성남/경기/서울/기타, “경기도 성남시”→성남) · `map_supply_type`(민간/공공/사전청약/무순위(줍줍)/불법행위 재공급/오피스텔/도시형/민간임대/생활숙박) · APT·잔여세대·오피스텔 날짜 정규화 및 폴백 · 최근 90일 필터·중복 제거·공고일 최신순 정렬 · Encoding/Decoding 키 처리와 원문 키 재시도 · 페이지네이션(2페이지 150건) · CLI `mock`(status ok, 성남3·경기2·서울3·기타1, APT5·잔여세대2·오피스텔등2) · 키 없음(`needs_key`, exit 0) · 키 없음 시 기존 `ok` 데이터 보존 · `workflow_dispatch` 경고 로그 · 전체 API 실패(`status: error`, 기존 items 9건 보존, exit 1).
- **Playwright E2E 120/120 통과** (Chromium headless, 로컬 HTTP 서버, 테스트 보드 `?b=chg_test_api_tab`(데스크톱) / `?b=chg_test_mobile_api`(모바일), 콘솔·페이지 에러 **0건**):
  - **데스크톱 1440×900**: 실제 `data/applyhome.json`(needs_key) 온보딩 카드·3단계·공식 링크 3개, mock `ok` 데이터(성남·경기·서울·기타 샘플 9건) 주입 시 지역 필터(전체9·성남3·경기2·서울3·기타1)·유형 필터(전체9·APT5·무순위(줍줍)2·오피스텔 등2, 칩 토글)·검색('판교' 2건·'마포' 1건·결과 없음→필터 초기화)·카드 필드(위치·배지·총 1,200세대·일정 6종 D-day 칩·공식 공고문 URL)·**`+ 관심 단지에 담기` → 관심 단지 카드(단지명·위치·지역·공급유형·세대수·일정 7종·공식 링크·메모)·일정표(타임라인 및 다음 달 달력)·대시보드 KPI 연동**·**중복 방지(`담김 ✓` 비활성 + 이름 기반 중복 방지)**·새로고침 유지·`localStorage`에 `ahId` 저장·설정 모달 연동 상태·`error` 상태 3종(stale items 유지 / 빈 items / 네트워크 실패) UI·기존 5개 탭 회귀 없음·모든 탭 가로 넘침 0.
  - **모바일 390×844 (터치)**: 하단 탭바 **6개**(홈·단지·일정·자금·체크·공고, 각 65×58px, 화면 0~390 안 균등 배치, 라벨 넘침 없음), `공고` 탭에서 needs_key 온보딩·mock 카드 1열 배치·모든 버튼/링크/입력 터치 타깃 ≥44px·FAB 숨김·탭으로 담기→토스트→관심 단지 반영·6개 탭 전환 모두 가로 넘침 0·콘솔 에러 0.
  - **정리**: Firebase 테스트 보드 2개(`chg_test_api_tab`, `chg_test_mobile_api`) 삭제 후 `null` 확인, 실제 기본 보드(`chg_ab7itkl1rnfbpq3pvpbuve19`)는 `ts` 동일(변경 없음) 확인.
- **스크린샷**: `downloads/cheongyak-api-desktop.png` (청약홈 공고 탭, mock 데이터 1440×900), `downloads/cheongyak-api-mobile.png` (모바일 하단 탭바 6개 + 청약홈 공고 탭 390×844)

## 검증 기록 (2026-12-28)

- **문법 검사**: `esprima.parseScript()`로 `app.js` 전체(1,953줄, 119KB) 파싱 성공.
- **자동 UI 테스트 (Playwright / Chromium, 로컬 HTTP 서버)**: 반드시 테스트 보드 `?b=chg_test_init`(보드 분리 검증용 `?b=chg_test_init2` 포함)에서만 수행 → 종료 후 Firebase에서 두 테스트 보드 모두 삭제(`null`) 확인, 실제 기본 보드(`chg_ab7itkl1rnfbpq3pvpbuve19`)는 읽기 전용 `ts` 비교로 변경 없음 확인.
  - **데스크톱(1440×900) 172항목 전부 통과**: 예시 데이터 `[예시]` 표식·localStorage 보드별 키, KPI 4장 계산 일치, 지역 필터 5종(대시보드·관심 단지·일정표 연동), 5개 탭 전환·가로 넘침 0, 인라인 빠른 추가(Enter/버튼, 빈 이름 차단, 포커스 유지), 상세 추가(7개 날짜 포함 전체 필드)·수정, 카드/모달 삭제→`실행 취소` 복원·순서 유지, 리스트뷰 전환, 검색·상태 필터·정렬 4종, 달력 월 이동·`오늘`·날짜 선택 패널, `이 날짜로 단지 추가`+날짜 채우기, 일정 삭제→실행 취소, 일정 완료 체크/해제·KPI 반영, 자금 계산기 10%/20%·부족/여유 케이스·단지 분양가 불러오기·카드 `자금 계산` 연동, 체크리스트 토글·추가·삭제→실행 취소·진행률, 설정(보드 코드·링크 복사, 로컬 전용 모드 켜기/끄기, JSON 내보내기/가져오기, A4 인쇄 요약·인쇄 미디어·PDF 생성 349KB, 새 보드 확인 모달·복사 안 됨 명시·취소), 빈 보드로 시작/예시 데이터 다시 채우기, 새로고침 유지, **두 탭 실시간 동기화(추가·삭제 전파)**, **보드별 localStorage 분리**.
  - **모바일(390×844, 터치 모드) 56항목 전부 통과**: 사이드바 숨김·하단 탭바 5개(58px)·FAB, 전 화면 가로 넘침 0, 모든 보이는 버튼·입력·링크 터치 타깃 ≥44px, 탭 전환 5개, FAB→바텀시트 모달 등록, 인라인 빠른 추가, 리스트뷰, 달력 날짜 탭→선택 날짜 패널→날짜 채우기, 계산기 10%→20% 전환 수치, 체크리스트 추가·완료 체크, 설정 모달, 새로고침 유지.
  - **콘솔·페이지 에러 0건** (데스크톱·모바일·두 번째 탭 모두).
- **스크린샷**: `downloads/cheongyak-planner-desktop.png` (대시보드 1440×900), `downloads/cheongyak-planner-mobile.png` (모바일 대시보드 390×844)
- **패키지**: `downloads/cheongyak-planner.zip` (소스 파일 전체, `.git` 제외)

## GitHub 저장소 · 배포 상태

- 저장소: https://github.com/nkpine1115-del/cheongyak-planner (공개, `main`) · GitHub Pages: https://nkpine1115-del.github.io/cheongyak-planner/
- 2026-12-29 **청약홈 공고 탭·공식 API 연동 코드 push 완료** (`app.js`, `index.html`, `styles.css`, `scripts/fetch_applyhome.py`, `data/applyhome.json`).
- **워크플로우 파일만 별도 등록 필요**: 이 환경의 GitHub 연결(Pickle GitHub App)에는 `workflows` 권한이 없어 `.github/workflows/fetch-applyhome.yml`이 포함된 push가 아래처럼 거부됩니다.
  `! [remote rejected] main -> main (refusing to allow a GitHub App to create or update workflow '.github/workflows/fetch-applyhome.yml' without 'workflows' permission)`
  나머지 코드는 그대로 올라가 있고, 워크플로우 파일은 GitHub 웹에서 한 번만 추가하면 됩니다.
- **GitHub 웹에서 추가하는 방법**: 저장소 → `Add file › Create new file` → 파일 이름에 `.github/workflows/fetch-applyhome.yml` 입력 → 아래 내용 붙여넣기 → `Commit changes`.
  같은 파일 내용은 `downloads/fetch-applyhome.yml`과 로컬 `projects/cheongyak-planner/.github/workflows/fetch-applyhome.yml`에도 있습니다.

```yaml
name: 청약홈 공고 자동 수집

# 청약홈 공식 API(공공데이터포털 한국부동산원_청약홈 분양정보 조회 서비스)에서
# 최근 90일 분양 공고를 받아 data/applyhome.json 으로 저장합니다.
# 필요 사전 준비: 저장소 Settings › Secrets and variables › Actions 에
#                 DATA_GO_KR_API_KEY 이름으로 공공데이터포털 인증키를 등록.

on:
  schedule:
    # 매일 KST 08:00 · 14:00 · 20:00 (UTC 23:00 · 05:00 · 11:00)
    - cron: '0 23 * * *'
    - cron: '0 5 * * *'
    - cron: '0 11 * * *'
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: fetch-applyhome
  cancel-in-progress: false

jobs:
  fetch:
    runs-on: ubuntu-latest
    steps:
      - name: 저장소 체크아웃
        uses: actions/checkout@v4

      - name: Python 3.12 준비
        uses: actions/setup-python@v5
        with:
          python-version: '3.12'

      - name: 청약홈 공고 수집 (scripts/fetch_applyhome.py)
        env:
          DATA_GO_KR_API_KEY: ${{ secrets.DATA_GO_KR_API_KEY }}
          GITHUB_EVENT_NAME: ${{ github.event_name }}
        run: python3 scripts/fetch_applyhome.py

      - name: data/applyhome.json 변경 시 커밋 · 푸시
        if: always() && !cancelled()
        run: |
          if [ -z "$(git status --porcelain data/applyhome.json)" ]; then
            echo "data/applyhome.json 변경 없음 — 커밋을 건너뜁니다."
            exit 0
          fi
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add data/applyhome.json
          git commit -m "chore(data): 청약홈 공고 자동 갱신 $(TZ=Asia/Seoul date '+%Y-%m-%d %H:%M KST')"
          git push
```

- 워크플로우가 등록되면 `Actions` 탭에 **청약홈 공고 자동 수집**이 나타납니다. 그다음 `DATA_GO_KR_API_KEY` Secret을 등록하고 `Run workflow`를 한 번 누르면 `data/applyhome.json`이 실제 공고로 채워집니다.
