/* ============================================================
   청약 일정 관리 — Cheongyak Planner · app.js
   관심 단지 수동 관리형 (성남 · 경기 · 서울)
   PC/폰 공용 정적 웹앱 (GitHub Pages) + Firebase 실시간 동기화
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- 상수 ---------------- */
  var APP_ID = 'cheongyak-planner';
  var DATA_VERSION = 1;

  /* 무료 Spark 요금제 프로젝트(kids-planner-sync)의 웹 앱 설정값.
     웹 앱 설정값은 비밀이 아니고(브라우저에 그대로 보이는 값),
     실제 보호는 추측할 수 없는 '보드 코드(chg_...)'로 합니다. */
  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyA6jLGJrJiT9tkLctadLUheq78a4djqx04',
    authDomain: 'kids-planner-sync.firebaseapp.com',
    databaseURL: 'https://kids-planner-sync-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'kids-planner-sync',
    storageBucket: 'kids-planner-sync.firebasestorage.app',
    messagingSenderId: '371031327836',
    appId: '1:371031327836:web:a640c6d0c32c1bb1f01299'
  };

  /* 전용 기본 보드 코드 (chg_ + 난수 24자 = 28자).
     아이 학습 플래너(kpl_...), 만다라트(mdl_...), 업무관리(wrk_...)와 절대 겹치지 않아요. */
  var DEFAULT_BOARD = 'chg_ab7itkl1rnfbpq3pvpbuve19';
  var BOARD_KEY = 'cheongyakPlanner.board.v1';
  var STATE_PREFIX = 'cheongyakPlanner.v1:';
  var LOCAL_ONLY_KEY = 'cheongyakPlanner.localonly.v1';
  var VIEW_KEY = 'cheongyakPlanner.view.v1';
  var PAGE_FALLBACK = 'https://nkpine1115-del.github.io/cheongyak-planner/';

  var VIEWS = ['dashboard', 'complexes', 'calendar', 'finance', 'checklist', 'applyhome'];
  var VIEW_META = {
    dashboard: { title: '대시보드', sub: '다가오는 청약홈 공고와 관심 단지 일정을 한눈에' },
    complexes: { title: '관심 단지', sub: '관심 단지 등록·수정과 청약 일정 날짜 관리' },
    calendar:  { title: '청약 일정표', sub: '월간 캘린더와 날짜순 타임라인' },
    finance:   { title: '자금 계산기', sub: '계약금·중도금·잔금과 필요 대출액 계산' },
    checklist: { title: '청약 체크리스트', sub: '공통 준비 항목 체크와 나만의 항목 추가' },
    applyhome: { title: '청약홈 공고', sub: '청약홈 공식 API의 최근 분양 공고를 모아 와요' }
  };

  /* 청약홈 공고 (공공데이터포털 공식 API · scripts/fetch_applyhome.py 가 만든 data/applyhome.json) */
  var AH_DATA_URL = './data/applyhome.json';
  var AH_PORTAL_URL = 'https://www.data.go.kr/data/15098547/openapi.do';
  var AH_ACTIONS_URL = 'https://github.com/nkpine1115-del/cheongyak-planner/actions/workflows/fetch-applyhome.yml';
  var AH_SECRET_URL = 'https://github.com/nkpine1115-del/cheongyak-planner/settings/secrets/actions/new';
  var AH_CAT_LABEL = { 'APT': 'APT', '잔여세대': '무순위(줍줍)', '오피스텔 등': '오피스텔 등' };
  var AH_CAT_ORDER = ['APT', '잔여세대', '오피스텔 등'];
  var AH_REGION_LABELS = ['성남', '경기', '서울', '기타'];
  var AH_REGION_KEYS = { '성남': 'seongnam', '경기': 'gyeonggi', '서울': 'seoul', '기타': 'etc' };
  var AH_SUPPLY_KEYS = { '민간분양': 'private', '공공분양': 'public', '무순위(줍줍)': 'unranked', '임의공급': 'random', '사전청약': 'presale' };
  /* API dates 키 → 앱 일정 유형(EVENT_TYPES) 키 */
  var AH_DATE_MAP = [
    ['announce', 'notice'], ['special', 'special'], ['first', 'first'], ['second', 'second'],
    ['remndr', 'unranked'], ['winner', 'announce'], ['contract', 'contract']
  ];

  var REGIONS = {
    seongnam: { label: '성남' },
    gyeonggi: { label: '경기' },
    seoul:    { label: '서울' },
    etc:      { label: '기타' }
  };
  var REGION_ORDER = ['seongnam', 'gyeonggi', 'seoul', 'etc'];

  var SUPPLY_TYPES = {
    private:  { label: '민간분양' },
    public:   { label: '공공분양' },
    unranked: { label: '무순위(줍줍)' },
    random:   { label: '임의공급' },
    presale:  { label: '사전청약' },
    etc:      { label: '기타' }
  };
  var SUPPLY_ORDER = ['private', 'public', 'unranked', 'random', 'presale', 'etc'];

  var CSTATUS = {
    interested: { label: '관심' },
    preparing:  { label: '준비중' },
    applied:    { label: '접수완료' },
    won:        { label: '당첨' },
    lost:       { label: '낙첨' },
    hold:       { label: '보류' }
  };
  var CSTATUS_ORDER = ['interested', 'preparing', 'applied', 'won', 'lost', 'hold'];

  /* 청약 핵심 일정 유형 — complex의 날짜 필드와 1:1로 연결돼요 */
  var EVENT_TYPES = {
    notice:   { label: '공고',   full: '입주자모집공고', field: 'noticeDate',   inputId: 'fNotice',   cls: 'e-notice' },
    special:  { label: '특공',   full: '특별공급 접수',  field: 'specialDate',  inputId: 'fSpecial',  cls: 'e-special' },
    first:    { label: '1순위',  full: '1순위 접수',     field: 'firstDate',    inputId: 'fFirst',    cls: 'e-first' },
    second:   { label: '2순위',  full: '2순위 접수',     field: 'secondDate',   inputId: 'fSecond',   cls: 'e-second' },
    unranked: { label: '무순위', full: '무순위 접수',    field: 'unrankedDate', inputId: 'fUnranked', cls: 'e-unranked' },
    announce: { label: '발표',   full: '당첨자 발표',    field: 'announceDate', inputId: 'fAnnounce', cls: 'e-announce' },
    contract: { label: '계약',   full: '서류제출·계약',  field: 'contractDate', inputId: 'fContract', cls: 'e-contract' }
  };
  var EVENT_ORDER = ['notice', 'special', 'first', 'second', 'unranked', 'announce', 'contract'];
  var RECEIPT_TYPES = { special: 1, first: 1, second: 1, unranked: 1 };

  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  var STATUS_UI = {
    connecting: { dot: '🔄', text: '연결 중', cls: 'is-saving' },
    saving:     { dot: '🔄', text: '동기화 중', cls: 'is-saving' },
    online:     { dot: '🟢', text: '연결됨', cls: 'is-on' },
    local:      { dot: '🔒', text: '로컬 모드', cls: 'is-local' },
    offline:    { dot: '⚪', text: '오프라인', cls: 'is-off' },
    error:      { dot: '🔴', text: '연결 오류', cls: 'is-off' }
  };

  /* ---------------- 아이콘 (인라인 SVG) ---------------- */
  var IC = {
    check: '<polyline points="20 6 9 17 4 12"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
    building: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 8h1M14 8h1M9 12h1M14 12h1M9 16h1M14 16h1"/>',
    calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><path d="M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15v4M8 19h5"/>',
    wallet: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1H5"/><circle cx="17" cy="14" r="1"/>',
    checklist: '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    tasks: '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    undo: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
    left: '<polyline points="15 18 9 12 15 6"/>',
    right: '<polyline points="9 18 15 12 9 6"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
    pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    key: '<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
    megaphone: '<path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'
  };
  function icon(name, size) {
    var s = size || 16;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[name] || '') + '</svg>';
  }

  /* ---------------- 유틸 ---------------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function str(v) { return v == null ? '' : String(v); }
  function clampInt(n, lo, hi) {
    n = Math.round(Number(n));
    if (!isFinite(n)) n = lo;
    return Math.max(lo, Math.min(hi, n));
  }
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function isYmd(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function parseYmd(s) {
    if (!isYmd(s)) return null;
    var p = String(s).split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    if (isNaN(d.getTime())) return null;
    if (d.getMonth() !== +p[1] - 1 || d.getDate() !== +p[2]) return null;
    return d;
  }
  /* 오늘 날짜 — 브라우저 시간대와 상관없이 Asia/Seoul(한국) 날짜 기준으로 D-day를 계산해요 */
  function todayStr() {
    var k = new Date(Date.now() + 9 * 3600000);
    return k.getUTCFullYear() + '-' + pad2(k.getUTCMonth() + 1) + '-' + pad2(k.getUTCDate());
  }
  function addDaysStr(s, n) {
    var d = parseYmd(s) || new Date();
    d.setDate(d.getDate() + n);
    return ymd(d);
  }
  function diffDays(fromStr, toStr) {
    var a = parseYmd(fromStr), b = parseYmd(toStr);
    if (!a || !b) return null;
    return Math.round((b - a) / 86400000);
  }
  function startOfWeekStr(s) {
    var d = parseYmd(s) || new Date();
    var wd = d.getDay();
    d.setDate(d.getDate() - (wd === 0 ? 6 : wd - 1));
    return ymd(d);
  }
  function endOfWeekStr(s) { return addDaysStr(startOfWeekStr(s), 6); }
  function fmtShort(dateStr) {
    var d = parseYmd(dateStr);
    return d ? pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) : '';
  }
  function fmtKoDate(dateStr) {
    var d = parseYmd(dateStr);
    if (!d) return dateStr || '';
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEKDAYS[d.getDay()] + ')';
  }
  function truncate(s, n) {
    s = str(s);
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  function numComma(n) {
    n = Math.round(Number(n) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  /* 만원 단위 숫자를 '7억 8,000만원' 처럼 읽기 좋게 */
  function won(v) {
    var n = Math.round(Number(v) || 0);
    if (!isFinite(n) || n <= 0) return '0원';
    var eok = Math.floor(n / 10000), man = n % 10000;
    var s = '';
    if (eok) s += numComma(eok) + '억';
    if (man) s += (s ? ' ' : '') + numComma(man) + '만';
    return s + '원';
  }
  function starsText(n) {
    n = clampInt(n, 1, 5);
    return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);
  }
  function starsHtml(n) {
    n = clampInt(n, 1, 5);
    return '<span class="stars" aria-label="관심도 5점 만점에 ' + n + '점" title="관심도 ' + n + '/5">' + starsText(n) + '</span>';
  }
  function shortName(name) {
    return str(name).replace(/^\[예시\]\s*/, '');
  }
  function ddayOf(dateStr) {
    if (!isYmd(dateStr)) return null;
    var diff = diffDays(todayStr(), dateStr);
    if (diff === 0) return { text: 'D-Day', cls: 'd-today', diff: 0 };
    if (diff > 0) return { text: 'D-' + diff, cls: diff <= 3 ? 'd-soon' : 'd-far', diff: diff };
    return { text: 'D+' + (-diff), cls: 'd-over', diff: diff };
  }

  /* ---------------- 데이터 모델 · 정규화 ---------------- */
  function defaultChecklist() {
    var now = Date.now();
    var items = [
      '청약통장 가입·납입 횟수(예치금) 확인',
      '무주택 세대 요건 확인 (세대구성원 전원)',
      '소득·자산 기준 확인 (공공분양·특별공급)',
      '입주자모집공고문 꼼꼼히 확인 (자격·일정·유의사항)',
      '세대주·거주기간 요건 확인 (지역 우선·기타지역)',
      '특별공급 대상 여부 확인 (신혼부부·다자녀·생애최초 등)',
      '당첨 시 자금 조달 계획 점검 (계약금·중도금·잔금)',
      '청약홈 계정·본인인증 수단 미리 준비'
    ];
    return items.map(function (text, i) {
      return { id: 'chk_base_' + (i + 1), text: text, done: false, doneAt: '', builtin: true, createdAt: now + i };
    });
  }
  function normalizeCalc(x) {
    x = x && typeof x === 'object' ? x : {};
    return {
      price: Math.max(0, Math.round(Number(x.price) || 0)),
      contractPct: Number(x.contractPct) === 20 ? 20 : 10,
      cash: Math.max(0, Math.round(Number(x.cash) || 0))
    };
  }
  function normalizeComplex(x) {
    x = x && typeof x === 'object' ? x : {};
    var c = {
      id: str(x.id) || uid('cx'),
      name: str(x.name).trim().slice(0, 100),
      region: REGIONS[x.region] ? x.region : 'etc',
      location: str(x.location).trim().slice(0, 120),
      supplyType: SUPPLY_TYPES[x.supplyType] ? x.supplyType : 'etc',
      households: Math.max(0, Math.round(Number(x.households) || 0)),
      area: str(x.area).trim().slice(0, 60),
      price: Math.max(0, Math.round(Number(x.price) || 0)),
      interest: clampInt(Number(x.interest) || 3, 1, 5),
      status: CSTATUS[x.status] ? x.status : 'interested',
      link: str(x.link).trim().slice(0, 500),
      memo: str(x.memo).slice(0, 2000),
      ahId: str(x.ahId).slice(0, 40),
      isExample: !!x.isExample,
      createdAt: Number(x.createdAt) || Date.now(),
      updatedAt: Number(x.updatedAt) || Date.now()
    };
    EVENT_ORDER.forEach(function (t) {
      var v = str(x[EVENT_TYPES[t].field]);
      c[EVENT_TYPES[t].field] = isYmd(v) ? v : '';
    });
    return c;
  }
  function normalizeCheckItem(x) {
    x = x && typeof x === 'object' ? x : {};
    return {
      id: str(x.id) || uid('chk'),
      text: str(x.text).trim().slice(0, 120),
      done: !!x.done,
      doneAt: isYmd(x.doneAt) ? x.doneAt : '',
      builtin: !!x.builtin,
      createdAt: Number(x.createdAt) || Date.now()
    };
  }
  function normalize(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var s = {
      v: DATA_VERSION,
      updatedAt: Number(raw.updatedAt) || Date.now(),
      complexes: [],
      checklist: [],
      calc: normalizeCalc(raw.calc),
      eventDone: {}
    };
    s.complexes = (Array.isArray(raw.complexes) ? raw.complexes : [])
      .filter(function (x) { return x && typeof x === 'object'; })
      .map(normalizeComplex);
    s.checklist = Array.isArray(raw.checklist)
      ? raw.checklist.filter(function (x) { return x && typeof x === 'object'; }).map(normalizeCheckItem)
      : defaultChecklist();
    var valid = {};
    s.complexes.forEach(function (c) {
      EVENT_ORDER.forEach(function (t) { valid[c.id + '|' + t] = 1; });
    });
    var ed = raw.eventDone && typeof raw.eventDone === 'object' ? raw.eventDone : {};
    Object.keys(ed).forEach(function (k) {
      if (valid[k]) s.eventDone[k] = Number(ed[k]) || Date.now();
    });
    return s;
  }
  function emptyState() {
    return normalize({
      v: DATA_VERSION, updatedAt: Date.now(), complexes: [],
      checklist: defaultChecklist(), calc: { price: 0, contractPct: 10, cash: 0 }, eventDone: {}
    });
  }
  function findById(list, id) {
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return null;
  }

  /* ---------------- 예전 기본 [예시] 샘플 정리 ----------------
     처음 기본값으로 채워져 있던 가상 [예시] 단지 3곳은 실제 청약홈 공고가 아니라서
     기본 제공을 없앴어요. 예전 보드에 남아 있는 '손대지 않은 기본 [예시] 단지'만
     안전하게 지우고, 사용자가 직접 등록·수정한 실제 단지는 절대 건드리지 않아요. */
  var LEGACY_EXAMPLE_MEMO = '실제 분양 공고가 아닌 가상 예시예요. 실제 단지를 등록할 때는 청약홈 모집공고를 확인하세요.';
  var LEGACY_EXAMPLE_DEFS = [
    { name: '[예시] 성남 판교 뉴홈타운', region: 'seongnam', location: '성남시 분당구 판교동' },
    { name: '[예시] 경기 광교 에코타운', region: 'gyeonggi', location: '수원시 영통구 이의동' },
    { name: '[예시] 서울 마포 리버뷰', region: 'seoul', location: '서울 마포구 상암동' }
  ];
  var LEGACY_EXAMPLE_CALC = { price: 78000, contractPct: 10, cash: 20000 };
  function isUntouchedLegacyExample(c) {
    if (!c || c.isExample !== true) return false;
    if (str(c.memo) !== LEGACY_EXAMPLE_MEMO) return false;
    if (str(c.link).replace(/\/+$/, '') !== 'https://www.applyhome.co.kr') return false;
    for (var i = 0; i < LEGACY_EXAMPLE_DEFS.length; i++) {
      var d = LEGACY_EXAMPLE_DEFS[i];
      if (c.name === d.name && c.region === d.region && c.location === d.location) return true;
    }
    return false;
  }
  function isUntouchedDefaultChecklist(list) {
    if (!Array.isArray(list) || list.length !== 8) return false;
    var base = defaultChecklist();
    for (var i = 0; i < base.length; i++) {
      var it = list[i];
      if (!it || it.id !== base[i].id || it.text !== base[i].text || it.done || it.doneAt) return false;
    }
    return true;
  }
  /* 손대지 않은 기본 [예시] 단지를 지우고, 바뀌었으면 true */
  function sanitizeLegacyExamples(s) {
    if (!s || !Array.isArray(s.complexes)) return false;
    var before = s.complexes.length;
    s.complexes = s.complexes.filter(function (c) { return !isUntouchedLegacyExample(c); });
    if (s.complexes.length === before) return false;
    /* 보드가 예전 기본 [예시] 상태 그대로였다면(체크리스트·자금계산기까지 기본값) 깔끔한 빈 보드로 되돌려요. */
    var hadEventDone = s.eventDone && Object.keys(s.eventDone).length > 0;
    if (s.complexes.length === 0 && !hadEventDone && isUntouchedDefaultChecklist(s.checklist) &&
        s.calc && s.calc.price === LEGACY_EXAMPLE_CALC.price && s.calc.contractPct === LEGACY_EXAMPLE_CALC.contractPct && s.calc.cash === LEGACY_EXAMPLE_CALC.cash) {
      var fresh = emptyState();
      s.calc = fresh.calc;
      s.checklist = fresh.checklist;
      s.eventDone = {};
    }
    return true;
  }

  /* ---------------- 런타임 상태 ---------------- */
  var state = null;
  var sync = { boardId: '', clientId: '', ref: null, connRef: null, ready: false, status: 'off', timer: null, seenTs: 0, localOnly: false, connected: false };
  var hadLocalState = false;
  var pendingConfirm = null;
  var toastTimer = null;
  var undoState = null;
  var modalState = { type: null, presetDate: '' };

  var nowD = new Date();
  var ui = {
    view: 'dashboard',
    focusId: null,
    region: 'all',
    qaddRegion: 'seongnam',
    cxSearch: '', cxStatus: 'all', cxSort: 'interest', cxView: 'card',
    calYear: nowD.getFullYear(), calMonth: nowD.getMonth(), calDate: '', calType: 'all', calShowPast: false,
    ahRegion: 'all', ahSearch: '', ahType: 'all'
  };

  /* 청약홈 공고 데이터 상태 (data/applyhome.json 을 필요할 때 한 번 불러와요) */
  var ah = { loaded: false, loading: false, failed: false, error: '', data: null, at: 0 };

  /* ---------------- 로컬 저장 · 보드 코드 ---------------- */
  function writeLocal() {
    try { localStorage.setItem(STATE_PREFIX + sync.boardId, JSON.stringify(state)); } catch (e) { /* 저장소가 막혀도 계속 */ }
  }
  function loadLocal() {
    try {
      var raw = localStorage.getItem(STATE_PREFIX + sync.boardId);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function cleanBoardId(id) {
    return String(id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 64);
  }
  function makeBoardId() {
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var buf = new Uint8Array(24);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(buf);
    else for (var i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
    var out = 'chg_';
    for (var j = 0; j < buf.length; j++) out += chars.charAt(buf[j] % chars.length);
    return out;
  }
  /* 보드 코드 정하기: ① 주소의 ?b= ② 이 기기에 저장해 둔 보드 ③ 기본 보드 */
  function resolveBoardId() {
    var fromUrl = '';
    try { fromUrl = cleanBoardId(new URLSearchParams(location.search).get('b')); } catch (e) { fromUrl = ''; }
    if (fromUrl) {
      // 검증용 테스트 보드는 기본 보드로 저장하지 않아요.
      if (fromUrl.indexOf('chg_test_') !== 0) {
        try { localStorage.setItem(BOARD_KEY, fromUrl); } catch (e) { /* 무시 */ }
      }
      return fromUrl;
    }
    var saved = '';
    try { saved = cleanBoardId(localStorage.getItem(BOARD_KEY)); } catch (e) { saved = ''; }
    return saved || DEFAULT_BOARD;
  }
  function pageBase() {
    if (/^https?:/.test(location.protocol)) return location.origin + location.pathname;
    return PAGE_FALLBACK;
  }
  function boardLink() {
    return pageBase() + '?b=' + encodeURIComponent(sync.boardId);
  }

  /* ---------------- 동기화 상태 표시 ---------------- */
  function setSyncStatus(kind) {
    if (!STATUS_UI[kind]) kind = 'offline';
    sync.status = kind;
    var u = STATUS_UI[kind];
    var el = $('syncBadge');
    if (el) {
      el.classList.remove('is-on', 'is-saving', 'is-off', 'is-local');
      el.classList.add(u.cls);
      var d = el.querySelector('.sync-dot'), t = el.querySelector('.sync-text');
      if (d) d.textContent = u.dot;
      if (t) t.textContent = u.text;
    }
    updateSyncPanelState();
  }
  function updateSyncPanelState() {
    var box = $('syncCardState');
    if (!box) return;
    var u = STATUS_UI[sync.status] || STATUS_UI.offline;
    var sub = '이 기기 저장소에만 저장하고 있어요';
    if (sync.status === 'online') sub = 'PC와 폰이 같은 보드(' + sync.boardId + ')를 실시간으로 함께 봐요';
    else if (sync.status === 'saving') sub = '변경 내용을 보드에 저장하고 있어요';
    else if (sync.status === 'connecting') sub = '보드에 연결하고 있어요';
    else if (sync.status === 'error') sub = '연결에 문제가 있어요 — 잠시 후 다시 시도하거나 로컬 모드로 써 주세요';
    else if (sync.status === 'local') sub = 'Firebase에 올리지 않고 이 기기에만 저장해요';
    else if (sync.status === 'offline') sub = '인터넷 연결을 확인해 주세요 — 이 기기에는 저장되고 있어요';
    box.innerHTML = '<span class="sync-dot" aria-hidden="true">' + u.dot + '</span> <b>' + u.text + '</b> <span class="sync-sub">' + esc(sub) + '</span>';
  }

  /* ---------------- 실시간 동기화 (Firebase RTDB) ---------------- */
  function schedulePush() {
    if (sync.localOnly || !sync.ref) return;
    clearTimeout(sync.timer);
    setSyncStatus('saving');
    sync.timer = setTimeout(pushNow, 250);
  }
  // 이 기기의 보드를 통째로 올려요. (마지막에 쓴 기기가 이김)
  function pushNow() {
    if (sync.localOnly || !sync.ref) return;
    clearTimeout(sync.timer);
    var ts = Date.now();
    sync.seenTs = ts;
    setSyncStatus('saving');
    try {
      sync.ref.set({ v: 1, ts: ts, src: sync.clientId, at: new Date(ts).toISOString(), data: state })
        .then(function () { if (sync.status === 'saving') setSyncStatus('online'); })
        .catch(function () { setSyncStatus('error'); });
    } catch (e) { setSyncStatus('error'); }
  }
  function applyCloud(data, ts, first) {
    sync.seenTs = ts;
    state = normalize(data);
    var cleaned = sanitizeLegacyExamples(state);
    if (cleaned) { state.updatedAt = Date.now(); writeLocal(); }
    render();
    setSyncStatus('online');
    if (cleaned) { pushNow(); toast('🧹 가상 [예시] 샘플을 정리했어요'); }
    else if (!first) toast('🔄 다른 기기와 맞췄어요');
  }
  function onCloudValue(snap) {
    var val = snap.val();
    var first = !sync.ready;
    sync.ready = true;

    // 보드가 비어 있어요 → 이 기기의 내용(처음 열었으면 예시 데이터)을 먼저 올려요.
    if (!val || !val.data) {
      writeLocal();
      pushNow();
      return;
    }
    var ts = Number(val.ts) || 0;

    // 처음 열었거나 동기화를 다시 켰을 때, 이 기기에 저장된 내용이 클라우드보다 더 최근이면 그 내용을 올려요.
    if (first && hadLocalState && (Number(state.updatedAt) || 0) > ts) {
      sync.seenTs = Math.max(sync.seenTs, ts);
      pushNow();
      return;
    }

    // 내가 보낸 내용이 되돌아온 것 (처음 연결 중이었다면 연결됨으로 표시)
    if (val.src === sync.clientId) {
      if (ts > sync.seenTs) sync.seenTs = ts;
      if (sync.status === 'saving' || sync.status === 'connecting') setSyncStatus('online');
      return;
    }
    if (!first && ts <= sync.seenTs) return;
    applyCloud(val.data, ts, first);
  }
  function detachSync() {
    clearTimeout(sync.timer);
    if (sync.ref) { try { sync.ref.off(); } catch (e) { /* 무시 */ } sync.ref = null; }
    if (sync.connRef) { try { sync.connRef.off(); } catch (e) { /* 무시 */ } sync.connRef = null; }
    sync.ready = false;
  }
  function startSync() {
    if (sync.localOnly) { setSyncStatus('local'); return; }
    if (!sync.clientId) sync.clientId = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    setSyncStatus('connecting');

    if (!(window.firebase && typeof window.firebase.database === 'function')) {
      setSyncStatus('offline');
      return;
    }
    try {
      if (!window.firebase.apps.length) window.firebase.initializeApp(FIREBASE_CONFIG);
      var db = window.firebase.database();
      sync.ref = db.ref('planners/' + sync.boardId);
      sync.connRef = db.ref('.info/connected');

      sync.connRef.on('value', function (s) {
        sync.connected = !!s.val();
        if (!sync.connected) { if (!sync.localOnly) setSyncStatus('offline'); }
        else if (sync.status === 'offline' || sync.status === 'connecting') setSyncStatus(sync.ready ? 'online' : 'connecting');
      });

      sync.ref.on('value', function (snap) {
        try { onCloudValue(snap); } catch (e) { /* 동기화 오류는 앱을 멈추지 않아요 */ }
      }, function (err) {
        setSyncStatus('error');
        if (window.console) console.warn('[sync]', err && err.code);
      });
    } catch (e) {
      setSyncStatus('offline');
    }
  }
  function setLocalOnly(on) {
    sync.localOnly = !!on;
    try { localStorage.setItem(LOCAL_ONLY_KEY, on ? '1' : '0'); } catch (e) { /* 무시 */ }
    if (on) {
      detachSync();
      setSyncStatus('local');
      toast('🔒 로컬 전용 모드 — 이 기기에만 저장해요');
    } else {
      toast('🟢 실시간 동기화를 다시 켰어요');
      startSync();
    }
    updateSyncPanelState();
  }

  /* ---------------- 변경 후 공통 처리 ---------------- */
  function afterEdit() {
    state.updatedAt = Date.now();
    writeLocal();
    render();
    schedulePush();
  }

  /* ---------------- 토스트 · 클립보드 ---------------- */
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    undoState = null;
    el.classList.remove('has-act');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }
  /* 실행 취소 버튼이 달린 토스트 (삭제 후 약 6초 동안 노출) */
  function showUndoToast(msg, info) {
    var el = $('toast');
    if (!el) return;
    undoState = info;
    el.textContent = '';
    el.classList.add('has-act');
    var span = document.createElement('span');
    span.className = 'toast-msg';
    span.textContent = msg;
    el.appendChild(span);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.setAttribute('data-act', 'undo-delete');
    btn.setAttribute('aria-label', '방금 삭제한 항목 되돌리기');
    btn.setAttribute('title', '방금 삭제한 항목 되돌리기');
    btn.textContent = '실행 취소';
    el.appendChild(btn);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show', 'has-act'); undoState = null; }, 6000);
  }
  function copyAny(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); })
        .catch(function () { copyFallback(text, okMsg); });
    } else copyFallback(text, okMsg);
  }
  function copyFallback(text, okMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.setAttribute('readonly', '');
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    toast(ok ? okMsg : '복사가 막혀 있어요. 코드를 직접 선택해 복사해 주세요.');
  }

  /* ============================================================
     일정 파생 · 단지 필터/정렬 도우미
     ============================================================ */
  function eventsOfComplex(c) {
    var out = [];
    EVENT_ORDER.forEach(function (t) {
      var date = c[EVENT_TYPES[t].field];
      if (isYmd(date)) {
        out.push({ key: c.id + '|' + t, cid: c.id, type: t, date: date, complex: c, done: !!state.eventDone[c.id + '|' + t] });
      }
    });
    return out;
  }
  function allEvents() {
    var out = [];
    state.complexes.forEach(function (c) { out = out.concat(eventsOfComplex(c)); });
    return out;
  }
  function cmpEvent(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    var ia = EVENT_ORDER.indexOf(a.type), ib = EVENT_ORDER.indexOf(b.type);
    if (ia !== ib) return ia - ib;
    return String(a.complex.name).localeCompare(String(b.complex.name), 'ko');
  }
  function nextEventOf(c) {
    var today = todayStr();
    var evs = eventsOfComplex(c).sort(cmpEvent);
    var up = evs.filter(function (e) { return e.date >= today && !e.done; });
    if (up.length) return up[0];
    var up2 = evs.filter(function (e) { return e.date >= today; });
    if (up2.length) return up2[0];
    return null;
  }
  function inRegion(c) { return ui.region === 'all' || c.region === ui.region; }
  function filteredComplexes() { return state.complexes.filter(inRegion); }
  function regionEvents() {
    var out = [];
    filteredComplexes().forEach(function (c) { out = out.concat(eventsOfComplex(c)); });
    return out;
  }
  function visibleComplexes() {
    var q = str(ui.cxSearch).trim().toLowerCase();
    return filteredComplexes().filter(function (c) {
      if (ui.cxStatus !== 'all' && c.status !== ui.cxStatus) return false;
      if (!q) return true;
      var hay = [c.name, c.location, c.area, c.memo, (REGIONS[c.region] || {}).label, (SUPPLY_TYPES[c.supplyType] || {}).label].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    }).sort(cmpComplex);
  }
  function cmpComplex(a, b) {
    if (ui.cxSort === 'name') return String(a.name).localeCompare(String(b.name), 'ko');
    if (ui.cxSort === 'recent') return (b.createdAt || 0) - (a.createdAt || 0);
    if (ui.cxSort === 'next') {
      var ea = nextEventOf(a), eb = nextEventOf(b);
      var da = ea ? ea.date : '9999-12-31', db = eb ? eb.date : '9999-12-31';
      if (da !== db) return da < db ? -1 : 1;
      return (b.interest || 0) - (a.interest || 0);
    }
    if ((b.interest || 0) !== (a.interest || 0)) return (b.interest || 0) - (a.interest || 0);
    return String(a.name).localeCompare(String(b.name), 'ko');
  }

  /* ============================================================
     렌더링 — 내비게이션 · 지역 필터 · 대시보드 · 단지 · 일정표 · 자금 · 체크리스트
     ============================================================ */
  function emptyBox(title, sub, btnHtml) {
    return '<div class="empty-box"><b>' + esc(title) + '</b>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + (btnHtml ? '<div>' + btnHtml + '</div>' : '') + '</div>';
  }
  function renderNav() {
    var items = document.querySelectorAll('.side-item, .tab-item');
    for (var i = 0; i < items.length; i++) {
      var on = items[i].getAttribute('data-view') === ui.view;
      items[i].classList.toggle('on', on);
      if (on) items[i].setAttribute('aria-current', 'page'); else items[i].removeAttribute('aria-current');
    }
    var today = todayStr();
    var upN = allEvents().filter(function (e) { return e.date >= today; }).length;
    var scx = $('sideCountCx'), scal = $('sideCountCal'), schk = $('sideCountCheck'), sb = $('sideBoard');
    if (scx) scx.textContent = state.complexes.length;
    if (scal) scal.textContent = upN;
    if (schk) schk.textContent = state.checklist.filter(function (x) { return !x.done; }).length;
    if (sb) sb.textContent = sync.boardId;
    var fab = $('fab');
    if (fab) fab.hidden = (ui.view === 'finance' || ui.view === 'checklist' || ui.view === 'applyhome');
    var sah = $('sideCountAh');
    if (sah) {
      var ahn = ahItems().length;
      sah.hidden = !(ah.data && ahn > 0);
      if (ahn) sah.textContent = ahn;
    }
  }
  function renderTopTitle() {
    var meta = VIEW_META[ui.view] || VIEW_META.dashboard;
    var t = $('topTitle'), s = $('topSub');
    if (t) t.textContent = meta.title;
    if (s) s.textContent = meta.sub;
    document.title = meta.title + ' · 청약 일정 관리';
  }
  function renderRegionBar() {
    var bar = $('regionBar');
    if (!bar) return;
    var show = (ui.view === 'dashboard' || ui.view === 'complexes' || ui.view === 'calendar');
    bar.hidden = !show;
    if (!show) { bar.innerHTML = ''; return; }
    var all = state.complexes;
    /* 대시보드에서는 청약홈 다가오는 공고 건수로 지역별 개수를 보여줘요 (공고 데이터가 없으면 관심 단지 수) */
    var ahCounts = (ui.view === 'dashboard' && ah.data && ah.data.status !== 'needs_key') ? ahUpcomingCounts() : null;
    var html = '<span class="rb-label" aria-hidden="true">지역</span>';
    var opts = [['all', '전체']].concat(REGION_ORDER.map(function (r) { return [r, REGIONS[r].label]; }));
    opts.forEach(function (o) {
      var n, unit;
      if (ahCounts) {
        n = o[0] === 'all' ? (ahCounts['성남'] + ahCounts['경기'] + ahCounts['서울']) : (ahCounts[o[1]] || 0);
        unit = '공고 ' + n + '건';
      } else {
        n = o[0] === 'all' ? all.length : all.filter(function (c) { return c.region === o[0]; }).length;
        unit = n + '곳';
      }
      var on = ui.region === o[0];
      html += '<button type="button" class="fchip region-chip' + (on ? ' on' : '') + '" data-act="set-region" data-region="' + o[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + o[1] + ' 지역만 보기 (' + unit + ')" title="' + o[1] + ' 지역만 보기' + (ahCounts ? ' · 다가오는 청약홈 공고 ' + n + '건' : '') + '">' + o[1] + ' <span class="fc-n">' + n + '</span></button>';
    });
    bar.innerHTML = html;
  }
  function renderFoot() {
    var el = $('foot');
    if (!el) return;
    el.innerHTML = '<span>보드 <code>' + esc(sync.boardId) + '</code></span>' +
      '<span>기록은 이 브라우저와 내 보드(Firebase)에 저장돼요</span>' +
      '<span>청약 일정 관리 · Cheongyak Planner</span>';
  }
  function render() {
    if (!state) return;
    renderNav();
    renderTopTitle();
    renderRegionBar();
    for (var i = 0; i < VIEWS.length; i++) {
      var el = $('view-' + VIEWS[i]);
      if (el) el.hidden = (VIEWS[i] !== ui.view);
    }
    renderView();
    renderFoot();
    updateSyncPanelState();
  }
  function restoreFocus() {
    if (!ui.focusId) return;
    var fid = ui.focusId;
    ui.focusId = null;
    var fe = $(fid);
    if (fe && typeof fe.focus === 'function') {
      try { fe.focus({ preventScroll: true }); } catch (e) { try { fe.focus(); } catch (e2) { /* 무시 */ } }
      try {
        if (fe.type !== 'range' && fe.type !== 'number' && typeof fe.setSelectionRange === 'function') fe.setSelectionRange(fe.value.length, fe.value.length);
      } catch (e3) { /* 무시 */ }
    }
  }
  function renderView() {
    if (ui.view === 'dashboard') renderDashboard();
    else if (ui.view === 'complexes') renderComplexes();
    else if (ui.view === 'calendar') renderCalendar();
    else if (ui.view === 'finance') renderFinance();
    else if (ui.view === 'checklist') renderChecklist();
    else if (ui.view === 'applyhome') renderApplyhome();
    restoreFocus();
  }

  /* ---------------- 대시보드 ---------------- */
  function cxNameHtml(c, withTag) {
    var hasPrefix = str(c.name).indexOf('[예시]') === 0;
    var tag = '';
    if (withTag && c.isExample) tag = ' <span class="badge ex-badge">' + (hasPrefix ? '가상 예시' : '[예시]') + '</span>';
    else if (c.isExample && !hasPrefix) tag = ' <span class="badge ex-badge">[예시]</span>';
    return esc(c.name) + tag;
  }
  function dashEventRowHtml(e) {
    var t = EVENT_TYPES[e.type];
    var c = e.complex;
    var d = ddayOf(e.date);
    var wd = WEEKDAYS[(parseYmd(e.date) || new Date()).getDay()];
    return '<div class="drow ev-row' + (e.done ? ' is-done' : '') + '">' +
      '<button type="button" class="ditem ev-item" data-act="edit-complex" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' ' + t.full + ' 일정 수정') + '" title="단지 상세·일정 수정">' +
        (e.done ? '<span class="dday d-done">완료</span>' : '<span class="dday ' + d.cls + '">' + d.text + '</span>') +
        '<span class="ditem-main">' +
          '<span class="ditem-title"><span class="badge ' + t.cls + '">' + t.label + '</span> ' + cxNameHtml(c) + '</span>' +
          '<span class="ditem-sub">' + fmtShort(e.date) + ' (' + wd + ') · ' + t.full + ' · ' + (REGIONS[c.region] || REGIONS.etc).label + '</span>' +
        '</span>' +
      '</button>' +
      '<button type="button" class="icon-btn chk-btn' + (e.done ? ' on' : '') + '" data-act="toggle-event" data-id="' + esc(c.id) + '" data-type="' + e.type + '" aria-label="' + esc(c.name + ' ' + t.full + (e.done ? ' 완료 체크 해제' : ' 완료 체크')) + '" aria-pressed="' + (e.done ? 'true' : 'false') + '" title="' + (e.done ? '완료 체크 해제' : '완료 체크') + '">' + icon('check', 15) + '</button>' +
      '<button type="button" class="del-x" data-act="delete-event" data-id="' + esc(c.id) + '" data-type="' + e.type + '" aria-label="' + esc(c.name + ' ' + t.full + ' 일정 날짜 삭제') + '" title="이 일정 날짜 지우기">' + icon('trash', 15) + '</button>' +
    '</div>';
  }
  function statusSumHtml(cx) {
    var counts = {};
    CSTATUS_ORDER.forEach(function (k) { counts[k] = 0; });
    cx.forEach(function (c) { counts[c.status] = (counts[c.status] || 0) + 1; });
    return '<div class="status-sum" aria-label="진행 상태별 단지 수">' + CSTATUS_ORDER.map(function (k) {
      return '<span class="ss-item cs-' + k + '"><i class="ss-dot" aria-hidden="true"></i>' + CSTATUS[k].label + ' <b>' + counts[k] + '</b></span>';
    }).join('') + '</div>';
  }
  function cxTopListHtml(cx) {
    var list = cx.slice().sort(function (a, b) {
      var ea = nextEventOf(a), eb = nextEventOf(b);
      var da = ea ? ea.date : '9999-12-31', db = eb ? eb.date : '9999-12-31';
      if (da !== db) return da < db ? -1 : 1;
      return (b.interest || 0) - (a.interest || 0);
    }).slice(0, 5);
    return list.map(function (c) {
      var ne = nextEventOf(c);
      var sub = (REGIONS[c.region] || REGIONS.etc).label + ' · ' + (SUPPLY_TYPES[c.supplyType] || SUPPLY_TYPES.etc).label + ' · ' + CSTATUS[c.status].label;
      if (ne) {
        var dd = ddayOf(ne.date);
        sub += ' · ' + EVENT_TYPES[ne.type].label + ' ' + fmtShort(ne.date) + ' (' + dd.text + ')';
      }
      return '<div class="drow">' +
        '<button type="button" class="ditem" data-act="edit-complex" data-id="' + esc(c.id) + '" title="단지 상세·일정 수정" aria-label="' + esc(c.name + ' 수정') + '">' +
          '<span class="ditem-main"><span class="ditem-title">' + cxNameHtml(c) + '</span><span class="ditem-sub">' + esc(sub) + '</span></span>' +
        '</button>' +
        '<button type="button" class="del-x" data-act="delete-row" data-entity="complex" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' 단지 삭제') + '" title="단지 삭제">' + icon('trash', 15) + '</button>' +
      '</div>';
    }).join('');
  }
  function renderDashboard() {
    var el = $('view-dashboard');
    if (!el) return;
    var today = todayStr();
    var todayD = parseYmd(today) || new Date();
    var cx = filteredComplexes();
    var evs = regionEvents();
    var upcoming = evs.filter(function (e) { return e.date >= today; }).sort(cmpEvent);
    var soon7 = upcoming.filter(function (e) { return !e.done && e.date <= addDaysStr(today, 7); });
    var weekFrom = startOfWeekStr(today), weekTo = endOfWeekStr(today);
    var weekEvs = upcoming.filter(function (e) { return e.date >= weekFrom && e.date <= weekTo; });
    var regionSub = REGION_ORDER.map(function (r) { return REGIONS[r].label + ' ' + cx.filter(function (c) { return c.region === r; }).length; }).join(' · ');

    var ann = upcoming.filter(function (e) { return e.type === 'announce' && !e.done; })[0];
    var annVal = '없음', annSub = '다가오는 당첨 발표 일정이 없어요';
    if (ann) {
      var add = ddayOf(ann.date);
      annVal = add.text;
      annSub = fmtShort(ann.date) + ' (' + WEEKDAYS[(parseYmd(ann.date) || todayD).getDay()] + ') · ' + truncate(ann.complex.name, 16);
    }
    var recs = evs.filter(function (e) { return RECEIPT_TYPES[e.type]; });
    var recPlan = recs.filter(function (e) { return !e.done && e.date >= today; }).length;
    var recDone = recs.filter(function (e) { return e.done; }).length;
    var exN = state.complexes.filter(function (c) { return c.isExample; }).length;

    var html = '<div class="vhead"><div><h2>' + esc(fmtKoDate(today)) + ' 청약 현황</h2><p>관심 단지와 다가오는 청약 일정을 한눈에 · ' + (ui.region === 'all' ? '전체 지역' : REGIONS[ui.region].label + ' 지역') + '</p></div>' +
      '<div class="vhead-act"><button type="button" class="btn btn-primary" data-act="new-complex" aria-label="관심 단지 상세 추가" title="관심 단지 상세 추가">' + icon('plus', 15) + ' 단지 추가</button></div></div>';

    if (exN > 0) {
      html += '<div class="ex-banner" role="note"><span class="ex-b-ic" aria-hidden="true">' + icon('info', 16) + '</span>' +
        '<div class="ex-b-tx"><b>[예시] 단지 ' + exN + '곳은 가상 샘플이에요.</b> 실제 분양 공고·실거래가 아니에요. 지우고 실제 관심 단지를 등록하거나 빈 보드로 시작하세요.</div>' +
        '<button type="button" class="btn btn-sm" data-act="start-empty" aria-label="모든 데이터를 지우고 빈 보드로 시작" title="모든 데이터를 지우고 빈 보드로 시작">빈 보드로 시작</button></div>';
    }

    html += '<div class="kpis">' +
      '<button type="button" class="kpi is-indigo" data-act="go-view" data-view="complexes" aria-label="등록 관심 단지 ' + cx.length + '곳 — 관심 단지 화면 보기" title="관심 단지 화면으로 이동">' +
        '<span class="kpi-top"><span class="kpi-ic">' + icon('building', 15) + '</span><span>등록 관심 단지</span></span>' +
        '<span class="kpi-val">' + cx.length + '<small>곳</small></span>' +
        '<span class="kpi-sub">' + esc(regionSub) + '</span></button>' +
      '<button type="button" class="kpi is-amber" data-act="go-view" data-view="calendar" aria-label="임박 청약 일정 ' + soon7.length + '건 — 청약 일정표 보기" title="청약 일정표로 이동">' +
        '<span class="kpi-top"><span class="kpi-ic">' + icon('clock', 15) + '</span><span>임박 일정 (7일 내)</span></span>' +
        '<span class="kpi-val">' + soon7.length + '<small>건</small></span>' +
        '<span class="kpi-sub">이번 주 ' + weekEvs.length + '건 · 전체 예정 ' + upcoming.length + '건</span></button>' +
      '<button type="button" class="kpi is-green" data-act="go-view" data-view="calendar" aria-label="다가오는 당첨 발표 ' + esc(annVal) + ' — 청약 일정표 보기" title="청약 일정표로 이동">' +
        '<span class="kpi-top"><span class="kpi-ic">' + icon('award', 15) + '</span><span>다가오는 당첨 발표</span></span>' +
        '<span class="kpi-val kpi-dday-val">' + esc(annVal) + '</span>' +
        '<span class="kpi-sub">' + esc(annSub) + '</span></button>' +
      '<button type="button" class="kpi is-blue" data-act="go-view" data-view="calendar" aria-label="접수 예정 ' + recPlan + '건, 완료 ' + recDone + '건 — 청약 일정표 보기" title="청약 일정표로 이동">' +
        '<span class="kpi-top"><span class="kpi-ic">' + icon('tasks', 15) + '</span><span>접수 예정 / 완료</span></span>' +
        '<span class="kpi-val kpi-sm-val">' + recPlan + '<small>예정</small> / ' + recDone + '<small>완료</small></span>' +
        '<span class="kpi-sub">특공·1순위·2순위·무순위 기준</span></button>' +
    '</div>';

    var soonList = upcoming.slice(0, 8);
    var soonHtml = soonList.length
      ? soonList.map(dashEventRowHtml).join('')
      : emptyBox('다가오는 청약 일정이 없어요', '위 청약홈 다가오는 공고에서 [관심 단지에 담기]를 누르면 공고 일정이 여기에 자동으로 모여요.', '<button type="button" class="btn btn-sm btn-primary" data-act="new-complex">' + icon('plus', 13) + ' 단지 추가</button>');
    var cxListHtml = cx.length
      ? statusSumHtml(cx) + cxTopListHtml(cx)
      : emptyBox('관심 단지가 없어요', '청약홈 다가오는 공고에서 [관심 단지에 담기]를 누르거나 [+ 단지 추가]로 직접 등록해 보세요.', '<button type="button" class="btn btn-sm btn-primary" data-act="new-complex">' + icon('plus', 13) + ' 단지 추가</button>');

    html += ahDashSectionHtml();

    html += '<div class="dash-grid">' +
      '<section class="panel area-soon" aria-label="임박 일정 D-day">' +
        '<div class="panel-head"><h3>' + icon('clock', 16) + ' 임박 일정 · D-day <span class="panel-count">' + upcoming.length + '</span></h3>' +
          '<button type="button" class="padd" data-act="new-complex" aria-label="관심 단지 추가" title="관심 단지 추가">' + icon('plus', 12) + ' 단지 추가</button></div>' +
        '<div class="panel-body">' + soonHtml + '</div>' +
        (upcoming.length > soonList.length ? '<div class="panel-foot"><button type="button" class="more" data-act="go-view" data-view="calendar" title="청약 일정표에서 전체 보기">일정표에서 전체 ' + upcoming.length + '건 보기 →</button></div>' : '') +
      '</section>' +
      '<section class="panel area-cx" aria-label="관심 단지">' +
        '<div class="panel-head"><h3>' + icon('building', 16) + ' 관심 단지 <span class="panel-count">' + cx.length + '</span></h3>' +
          '<button type="button" class="padd" data-act="new-complex" aria-label="관심 단지 추가" title="관심 단지 추가">' + icon('plus', 12) + ' 단지 추가</button></div>' +
        '<div class="panel-body">' + cxListHtml + '</div>' +
        (cx.length ? '<div class="panel-foot"><button type="button" class="more" data-act="go-view" data-view="complexes" title="관심 단지 전체 보기">관심 단지 전체 보기 →</button></div>' : '') +
      '</section>' +
    '</div>';
    el.innerHTML = html;
  }

  /* ---------------- 관심 단지 ---------------- */
  function renderComplexes() {
    var el = $('view-complexes');
    if (!el) return;
    var all = state.complexes;
    var list = visibleComplexes();
    var regionCx = filteredComplexes();
    var qadd = '<form class="qadd" id="qaddForm" data-form="qadd" data-kind="complex" autocomplete="off">' +
      '<span class="qadd-ic" aria-hidden="true">' + icon('plus', 16) + '</span>' +
      '<input type="text" id="qaddInput-complex" name="name" class="input qadd-input" maxlength="100" enterkeyhint="done" placeholder="새 관심 단지 이름 — Enter로 추가" aria-label="관심 단지 빠른 추가 이름" title="단지 이름을 쓰고 Enter 또는 추가 버튼으로 바로 등록">' +
      '<select id="qaddRegion" name="region" class="input qadd-region" aria-label="빠른 추가 지역 선택" title="지역 선택">' +
        REGION_ORDER.map(function (r) { return '<option value="' + r + '"' + (ui.qaddRegion === r ? ' selected' : '') + '>' + REGIONS[r].label + '</option>'; }).join('') +
      '</select>' +
      '<button type="button" class="btn qadd-detail" data-act="new-complex" aria-label="상세 정보로 단지 추가" title="상세 정보로 단지 추가">상세</button>' +
      '<button type="submit" class="btn btn-primary qadd-submit" aria-label="관심 단지 빠른 추가" title="Enter 키로도 바로 추가돼요">' + icon('plus', 15) + '<span>추가</span></button>' +
    '</form>';

    var statusCounts = {};
    CSTATUS_ORDER.forEach(function (k) { statusCounts[k] = 0; });
    regionCx.forEach(function (c) { statusCounts[c.status] = (statusCounts[c.status] || 0) + 1; });
    var filters = '<div class="filters cx-filters">' +
      '<div class="search-wrap">' + icon('search', 15) + '<input type="search" id="cxSearch" class="input" placeholder="단지명·위치·평형 검색" value="' + esc(ui.cxSearch) + '" aria-label="관심 단지 검색" title="단지명·위치·평형 검색"></div>' +
      '<select id="cxStatusSel" class="input input-sm" aria-label="진행 상태 필터" title="진행 상태로 거르기">' +
        '<option value="all"' + (ui.cxStatus === 'all' ? ' selected' : '') + '>상태 전체 (' + regionCx.length + ')</option>' +
        CSTATUS_ORDER.map(function (k) { return '<option value="' + k + '"' + (ui.cxStatus === k ? ' selected' : '') + '>' + CSTATUS[k].label + ' (' + statusCounts[k] + ')</option>'; }).join('') +
      '</select>' +
      '<select id="cxSortSel" class="input input-sm" aria-label="정렬 기준" title="정렬 기준">' +
        [['interest', '관심도 높은 순'], ['next', '다음 일정 임박순'], ['name', '이름순'], ['recent', '최근 등록순']].map(function (o) { return '<option value="' + o[0] + '"' + (ui.cxSort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
      '</select>' +
      '<div class="seg" role="group" aria-label="보기 방식">' +
        '<button type="button" class="' + (ui.cxView === 'card' ? 'on' : '') + '" data-act="cx-view" data-mode="card" aria-pressed="' + (ui.cxView === 'card' ? 'true' : 'false') + '" title="카드뷰로 보기">카드뷰</button>' +
        '<button type="button" class="' + (ui.cxView === 'list' ? 'on' : '') + '" data-act="cx-view" data-mode="list" aria-pressed="' + (ui.cxView === 'list' ? 'true' : 'false') + '" title="리스트뷰로 보기">리스트뷰</button>' +
      '</div>' +
    '</div>';
    var note = '<p class="result-note">' + (ui.region === 'all' ? '전체 지역' : REGIONS[ui.region].label + ' 지역') + ' · ' + list.length + '곳 표시 중 (전체 ' + all.length + '곳)</p>';

    var body;
    if (!list.length) {
      if (!all.length) {
        body = emptyBox('아직 등록한 관심 단지가 없어요', '위 입력칸에 단지 이름을 쓰고 지역을 고른 뒤 Enter를 누르면 바로 추가돼요. [상세] 버튼으로 일정까지 함께 넣을 수 있어요.', '<button type="button" class="btn btn-sm btn-primary" data-act="new-complex">' + icon('plus', 13) + ' 단지 추가</button>');
      } else {
        body = emptyBox('조건에 맞는 단지가 없어요', '검색어나 지역·상태 필터를 바꿔 보세요.', '<button type="button" class="btn btn-sm" data-act="reset-cx-filter" title="검색·상태·지역 필터 초기화">필터 초기화</button>');
      }
    } else if (ui.cxView === 'list') {
      body = '<div class="cx-list">' + cxListHeadHtml() + list.map(cxRowHtml).join('') + '</div>';
    } else {
      body = '<div class="cx-cards">' + list.map(cxCardHtml).join('') + '</div>';
    }

    el.innerHTML = '<div class="vhead"><div><h2>관심 단지 관리</h2><p>관심 있는 단지를 직접 등록하고 청약 일정을 관리해요</p></div>' +
      '<div class="vhead-act"><button type="button" class="btn btn-primary" data-act="new-complex" aria-label="관심 단지 상세 추가" title="관심 단지 상세 추가">' + icon('plus', 15) + ' 단지 추가</button></div></div>' +
      qadd + filters + note + body;
  }
  function cxCardHtml(c) {
    var evs = eventsOfComplex(c).sort(cmpEvent);
    var dates = evs.length ? evs.map(function (e) {
      var t = EVENT_TYPES[e.type];
      var dd = ddayOf(e.date);
      var dateNote = e.done ? '<span class="ev-done">완료</span>' : '<span class="ev-dd ' + dd.cls + '">' + dd.text + '</span>';
      return '<button type="button" class="ev-chip ' + t.cls + (e.done ? ' is-done' : '') + '" data-act="edit-complex" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' ' + t.full + ' ' + e.date + ' 수정') + '" title="' + esc(t.full + ' · ' + e.date + ' — 눌러서 수정') + '">' + t.label + ' <span class="ev-date">' + fmtShort(e.date) + '</span> ' + dateNote + '</button>';
    }).join('') : '<span class="cx-nodate">등록된 일정 날짜가 없어요 — 수정에서 날짜를 넣어 보세요</span>';
    var facts = '<div class="cx-facts">' +
      '<div class="cf-item"><b>세대수</b><span>' + (c.households ? numComma(c.households) + '세대' : '—') + '</span></div>' +
      '<div class="cf-item"><b>관심 평형</b><span>' + (c.area ? esc(c.area) : '—') + '</span></div>' +
      '<div class="cf-item"><b>예상 분양가</b><span>' + (c.price ? esc(won(c.price)) : '—') + '</span></div>' +
    '</div>';
    var linkHtml = (c.link && /^https?:\/\//i.test(c.link))
      ? '<a class="btn btn-sm btn-link" href="' + esc(c.link) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(c.name + ' 공식 링크 새 창에서 열기') + '" title="공식 링크 새 창에서 열기">' + icon('external', 13) + ' 공식 링크</a>' : '';
    return '<article class="cx-card' + (c.isExample ? ' is-example' : '') + '" data-cx-card="' + esc(c.id) + '">' +
      '<div class="cx-top"><div class="cx-title-wrap"><h3 class="cx-name">' + cxNameHtml(c, true) + '</h3>' +
        '<div class="cx-sub">' + icon('pin', 12) + ' ' + (c.location ? esc(c.location) : '상세 위치 미입력') + '</div></div>' +
        '<div class="cx-actions"><button type="button" class="btn btn-sm" data-act="edit-complex" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' 수정') + '" title="단지 상세·일정 수정">' + icon('edit', 13) + ' 수정</button>' +
        '<button type="button" class="del-x" data-act="delete-row" data-entity="complex" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' 단지 삭제') + '" title="단지 삭제">' + icon('trash', 15) + '</button></div></div>' +
      '<div class="cx-chips"><span class="badge rg-' + c.region + '">' + (REGIONS[c.region] || REGIONS.etc).label + '</span>' +
        '<span class="badge sp-' + c.supplyType + '">' + (SUPPLY_TYPES[c.supplyType] || SUPPLY_TYPES.etc).label + '</span>' +
        '<span class="badge cs-' + c.status + '">' + CSTATUS[c.status].label + '</span>' + starsHtml(c.interest) + '</div>' +
      facts +
      '<div class="cx-dates" aria-label="청약 일정">' + dates + '</div>' +
      (c.memo ? '<p class="cx-memo">' + esc(c.memo) + '</p>' : '') +
      '<div class="cx-foot">' + linkHtml +
        '<button type="button" class="btn btn-sm" data-act="cx-calendar" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' 일정표에서 보기') + '" title="이 단지의 다음 일정을 일정표에서 보기">' + icon('cal', 13) + ' 일정표에서 보기</button>' +
        '<button type="button" class="btn btn-sm btn-soft" data-act="cx-calc" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' 분양가로 자금 계산') + '" title="이 단지의 예상 분양가를 자금 계산기에 채우기">' + icon('calc', 13) + ' 자금 계산</button>' +
      '</div>' +
    '</article>';
  }
  function cxListHeadHtml() {
    return '<div class="cxl-head" aria-hidden="true"><span>단지 · 지역</span><span>공급 유형</span><span>관심 평형</span><span>예상 분양가</span><span>관심도</span><span>상태</span><span>다음 일정</span><span>관리</span></div>';
  }
  function cxRowHtml(c) {
    var ne = nextEventOf(c);
    var nextHtml = '—';
    if (ne) {
      var t = EVENT_TYPES[ne.type], dd = ddayOf(ne.date);
      nextHtml = '<span class="badge ' + t.cls + '">' + t.label + '</span> <span class="cx-next-date">' + fmtShort(ne.date) + '</span> <span class="dday ' + dd.cls + '">' + dd.text + '</span>';
    }
    return '<div class="cx-row">' +
      '<button type="button" class="cx-main" data-act="edit-complex" data-id="' + esc(c.id) + '" title="단지 상세·일정 수정" aria-label="' + esc(c.name + ' 수정') + '">' +
        '<b>' + cxNameHtml(c, true) + '</b>' +
        '<span>' + (REGIONS[c.region] || REGIONS.etc).label + (c.location ? ' · ' + esc(c.location) : '') + '</span>' +
      '</button>' +
      '<span class="cx-cell c-supply"><span class="badge sp-' + c.supplyType + '">' + (SUPPLY_TYPES[c.supplyType] || SUPPLY_TYPES.etc).label + '</span></span>' +
      '<span class="cx-cell c-area">' + esc(c.area || '—') + '</span>' +
      '<span class="cx-cell c-price">' + (c.price ? esc(won(c.price)) : '—') + '</span>' +
      '<span class="cx-cell c-star">' + starsHtml(c.interest) + '</span>' +
      '<span class="cx-cell c-status"><span class="badge cs-' + c.status + '">' + CSTATUS[c.status].label + '</span></span>' +
      '<span class="cx-cell c-next">' + nextHtml + '</span>' +
      '<span class="cxl-act"><button type="button" class="btn btn-sm" data-act="edit-complex" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' 수정') + '" title="수정">' + icon('edit', 13) + ' 수정</button>' +
        '<button type="button" class="del-x" data-act="delete-row" data-entity="complex" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' 단지 삭제') + '" title="단지 삭제">' + icon('trash', 15) + '</button></span>' +
    '</div>';
  }

  /* ---------------- 청약 일정표 ---------------- */
  function calDayPanelHtml() {
    if (!isYmd(ui.calDate)) {
      return '<div class="panel-head"><h3>' + icon('cal', 16) + ' 선택한 날짜</h3></div>' +
        '<div class="panel-body"><div class="cdp-empty">달력에서 날짜를 누르면 그날의 청약 일정이 여기에 보여요.<br>날짜를 고른 뒤 [+ 이 날짜로 단지 추가]로 바로 등록할 수도 있어요.</div>' +
        '<div class="cdp-foot"><button type="button" class="btn btn-sm" data-act="cal-today" aria-label="오늘 날짜 선택" title="오늘 날짜 선택">오늘 날짜 보기</button></div></div>';
    }
    var ds = ui.calDate;
    var d = parseYmd(ds);
    var wd = WEEKDAYS[d.getDay()];
    var dd = ddayOf(ds);
    var evs = regionEvents().filter(function (e) { return e.date === ds; }).sort(cmpEvent);
    var listHtml = evs.length ? evs.map(function (e) {
      var t = EVENT_TYPES[e.type], c = e.complex;
      return '<div class="cdp-row' + (e.done ? ' is-done' : '') + '">' +
        '<div class="cdp-main"><span class="badge ' + t.cls + '">' + t.label + '</span>' +
          '<button type="button" class="cdp-name" data-act="edit-complex" data-id="' + esc(c.id) + '" title="단지 상세·일정 수정" aria-label="' + esc(c.name + ' 수정') + '">' + cxNameHtml(c, true) + '</button>' +
          '<div class="cdp-sub">' + t.full + ' · ' + (REGIONS[c.region] || REGIONS.etc).label + (e.done ? ' · 완료 체크됨' : '') + '</div></div>' +
        '<div class="cdp-act">' +
          '<button type="button" class="icon-btn chk-btn' + (e.done ? ' on' : '') + '" data-act="toggle-event" data-id="' + esc(c.id) + '" data-type="' + e.type + '" aria-label="' + esc(c.name + ' ' + t.full + (e.done ? ' 완료 체크 해제' : ' 완료 체크')) + '" aria-pressed="' + (e.done ? 'true' : 'false') + '" title="' + (e.done ? '완료 체크 해제' : '완료 체크') + '">' + icon('check', 15) + '</button>' +
          '<button type="button" class="del-x" data-act="delete-event" data-id="' + esc(c.id) + '" data-type="' + e.type + '" aria-label="' + esc(c.name + ' ' + t.full + ' 일정 날짜 삭제') + '" title="이 일정 날짜 지우기">' + icon('trash', 15) + '</button>' +
        '</div></div>';
    }).join('') : '<div class="cdp-empty">이 날짜에 등록된 청약 일정이 없어요.</div>';
    return '<div class="panel-head"><h3>' + icon('cal', 16) + ' ' + fmtShort(ds) + ' (' + wd + ') <span class="dday ' + dd.cls + '">' + dd.text + '</span></h3>' +
        '<span class="panel-count">' + evs.length + '건</span></div>' +
      '<div class="panel-body cdp-list">' + listHtml + '</div>' +
      '<div class="cdp-foot"><button type="button" class="btn btn-sm btn-soft" data-act="new-complex" data-date="' + ds + '" aria-label="' + esc(fmtKoDate(ds) + ' 날짜로 단지 추가') + '" title="이 날짜를 새 단지의 일정 칸에 바로 채워 넣어요">' + icon('plus', 13) + ' 이 날짜로 단지 추가</button>' +
      '<button type="button" class="btn btn-sm" data-act="cal-clear" aria-label="날짜 선택 해제" title="날짜 선택 해제">선택 해제</button></div>';
  }
  function timelineGroupsHtml(list) {
    var groups = [], cur = null;
    list.forEach(function (e) {
      if (!cur || cur.date !== e.date) { cur = { date: e.date, items: [] }; groups.push(cur); }
      cur.items.push(e);
    });
    return groups.map(function (g) {
      var d = parseYmd(g.date);
      var wd = WEEKDAYS[d.getDay()];
      var dd = ddayOf(g.date);
      return '<div class="tl-group"><div class="day-head"><span class="day-date">' + fmtShort(g.date) + ' (' + wd + ')</span>' +
        '<span class="dday ' + dd.cls + '">' + dd.text + '</span>' +
        '<span class="day-count">' + g.items.length + '건</span></div>' +
        g.items.map(function (e) {
          var t = EVENT_TYPES[e.type], c = e.complex;
          return '<div class="tl-row' + (e.done ? ' is-done' : '') + '">' +
            '<div class="tl-main"><div class="tl-title"><span class="badge ' + t.cls + '">' + t.label + '</span> ' +
              '<button type="button" class="tl-name" data-act="edit-complex" data-id="' + esc(c.id) + '" title="단지 상세·일정 수정" aria-label="' + esc(c.name + ' 수정') + '">' + cxNameHtml(c, true) + '</button></div>' +
              '<div class="tl-sub">' + t.full + ' · <span class="badge rg-' + c.region + '">' + (REGIONS[c.region] || REGIONS.etc).label + '</span>' + (c.location ? ' · ' + esc(c.location) : '') + '</div></div>' +
            '<div class="tl-act">' +
              '<button type="button" class="btn btn-sm chk-btn' + (e.done ? ' on' : '') + '" data-act="toggle-event" data-id="' + esc(c.id) + '" data-type="' + e.type + '" aria-label="' + esc(c.name + ' ' + t.full + (e.done ? ' 완료 체크 해제' : ' 완료 체크')) + '" aria-pressed="' + (e.done ? 'true' : 'false') + '" title="' + (e.done ? '완료 체크 해제' : '완료 체크') + '">' + icon('check', 13) + ' ' + (e.done ? '완료됨' : '완료 체크') + '</button>' +
              '<button type="button" class="btn btn-sm" data-act="edit-complex" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' 수정') + '" title="단지 상세·일정 수정">' + icon('edit', 13) + ' 수정</button>' +
              '<button type="button" class="del-x" data-act="delete-event" data-id="' + esc(c.id) + '" data-type="' + e.type + '" aria-label="' + esc(c.name + ' ' + t.full + ' 일정 날짜 삭제') + '" title="이 일정 날짜 지우기">' + icon('trash', 15) + '</button>' +
            '</div></div>';
        }).join('') + '</div>';
    }).join('');
  }
  function renderCalendar() {
    var el = $('view-calendar');
    if (!el) return;
    var today = todayStr();
    var evs = regionEvents();
    var fType = ui.calType;
    var shown = evs.filter(function (e) { return fType === 'all' || e.type === fType; });

    var chips = '<div class="filters cal-filters" role="group" aria-label="일정 유형 필터"><span class="filter-label">일정 유형</span>' +
      '<button type="button" class="fchip tchip' + (fType === 'all' ? ' on' : '') + '" data-act="cal-type" data-type="all" aria-pressed="' + (fType === 'all' ? 'true' : 'false') + '" title="모든 유형 보기">전체 <span class="fc-n">' + evs.length + '</span></button>' +
      EVENT_ORDER.map(function (t) {
        var n = evs.filter(function (e) { return e.type === t; }).length;
        var on = fType === t;
        return '<button type="button" class="fchip tchip' + (on ? ' on' : '') + '" data-act="cal-type" data-type="' + t + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + EVENT_TYPES[t].full + '만 보기 (' + n + '건)" title="' + EVENT_TYPES[t].full + '만 보기 (다시 누르면 전체)"><i class="tdot ' + EVENT_TYPES[t].cls + '" aria-hidden="true"></i>' + EVENT_TYPES[t].label + ' <span class="fc-n">' + n + '</span></button>';
      }).join('') + '</div>';

    var year = ui.calYear, month = ui.calMonth;
    var first = new Date(year, month, 1);
    var startDow = first.getDay();
    var daysInMonth = new Date(year, month + 1, 0).getDate();
    var totalCells = Math.ceil((startDow + daysInMonth) / 7) * 7;
    var byDate = {};
    shown.forEach(function (e) { (byDate[e.date] = byDate[e.date] || []).push(e); });
    Object.keys(byDate).forEach(function (k) { byDate[k].sort(cmpEvent); });

    var grid = '<div class="cal-grid" role="grid" aria-label="' + year + '년 ' + (month + 1) + '월 청약 달력">' +
      WEEKDAYS.map(function (w, i) { return '<div class="cal-dow' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '" role="columnheader">' + w + '</div>'; }).join('');
    for (var i = 0; i < totalCells; i++) {
      var dayNum = i - startDow + 1;
      var other = (dayNum < 1 || dayNum > daysInMonth);
      var cellDate = ymd(new Date(year, month, dayNum));
      var cellEvs = byDate[cellDate] || [];
      var isToday = cellDate === today;
      var isSel = ui.calDate === cellDate;
      var dispNum = parseYmd(cellDate).getDate();
      var pills = cellEvs.slice(0, 2).map(function (e) {
        var t = EVENT_TYPES[e.type];
        return '<span class="cal-pill ' + t.cls + (e.done ? ' is-done' : '') + '"><span class="cp-type">' + t.label + '</span><span class="cp-name">' + esc(shortName(e.complex.name)) + '</span></span>';
      }).join('');
      var moreN = cellEvs.length - 2;
      grid += '<div class="cal-cell' + (other ? ' other' : '') + (isToday ? ' today' : '') + (isSel ? ' sel' : '') + (cellEvs.length ? ' has-ev' : '') + '" role="gridcell">' +
        '<button type="button" class="cal-daybtn" data-act="cal-pick" data-date="' + cellDate + '" aria-label="' + esc(fmtKoDate(cellDate) + (cellEvs.length ? ' — 일정 ' + cellEvs.length + '건' : ' — 일정 없음')) + '" aria-pressed="' + (isSel ? 'true' : 'false') + '" title="' + esc(cellDate + (cellEvs.length ? ' · 일정 ' + cellEvs.length + '건' : ' · 일정 없음')) + '">' +
          '<span class="cal-dnum">' + dispNum + '</span>' +
          (cellEvs.length ? '<span class="cal-pills">' + pills + (moreN > 0 ? '<span class="cal-more">+' + moreN + '</span>' : '') + '</span>' : '') +
        '</button>' +
      '</div>';
    }
    grid += '</div>';
    var legend = '<div class="cal-legend">' + EVENT_ORDER.map(function (t) { return '<span><i class="tdot ' + EVENT_TYPES[t].cls + '"></i>' + EVENT_TYPES[t].label + '</span>'; }).join('') + '</div>';
    var calPanel = '<section class="cal-panel" aria-label="' + year + '년 ' + (month + 1) + '월 달력">' +
      '<div class="cal-head"><button type="button" class="cal-nav" data-act="cal-prev" aria-label="이전 달" title="이전 달">' + icon('left', 16) + '</button>' +
        '<div class="cal-title" id="calTitle">' + year + '년 ' + (month + 1) + '월</div>' +
        '<button type="button" class="cal-today-btn" data-act="cal-today" aria-label="오늘로 이동" title="오늘로 이동">오늘</button>' +
        '<button type="button" class="cal-nav" data-act="cal-next" aria-label="다음 달" title="다음 달">' + icon('right', 16) + '</button></div>' +
      grid + legend + '</section>';

    var dayPanel = '<section class="cal-side panel" aria-label="선택한 날짜의 일정">' + calDayPanelHtml() + '</section>';

    var upcoming = shown.filter(function (e) { return e.date >= today; }).sort(cmpEvent);
    var past = shown.filter(function (e) { return e.date < today; }).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return EVENT_ORDER.indexOf(b.type) - EVENT_ORDER.indexOf(a.type);
    });
    var tlHtml = upcoming.length
      ? timelineGroupsHtml(upcoming)
      : emptyBox('다가오는 일정이 없어요', '단지를 추가하고 공고·접수·발표 날짜를 넣으면 이곳에 날짜순으로 쌓여요.', '<button type="button" class="btn btn-sm btn-primary" data-act="new-complex">' + icon('plus', 13) + ' 단지 추가</button>');
    var pastHtml = '';
    if (past.length) {
      pastHtml = '<div class="tl-past-wrap"><button type="button" class="btn btn-sm" data-act="cal-past" aria-expanded="' + (ui.calShowPast ? 'true' : 'false') + '" aria-label="지난 일정 ' + past.length + '건 ' + (ui.calShowPast ? '접기' : '펼치기') + '" title="지난 일정 보기">' + (ui.calShowPast ? '지난 일정 접기 ▲' : '지난 일정 ' + past.length + '건 보기 ▼') + '</button>' +
        (ui.calShowPast ? timelineGroupsHtml(past.slice(0, 30)) : '') + '</div>';
    }
    var timeline = '<section class="panel timeline-panel" aria-label="날짜순 타임라인">' +
      '<div class="panel-head tl-head"><h3>' + icon('list', 16) + ' 날짜순 타임라인 <span class="panel-count">' + upcoming.length + '</span></h3>' +
        '<span class="tl-note">' + (fType === 'all' ? '모든 유형' : EVENT_TYPES[fType].label + '만') + ' · 다가오는 순</span></div>' +
      '<div class="panel-body tl-body">' + tlHtml + pastHtml + '</div></section>';

    el.innerHTML = '<div class="vhead"><div><h2>청약 일정 한눈에</h2><p>등록한 단지의 공고·특공·1순위·2순위·무순위·발표·계약 일정이 자동으로 모여요</p></div>' +
      '<div class="vhead-act"><button type="button" class="btn btn-primary" data-act="new-complex" aria-label="관심 단지 상세 추가" title="관심 단지 상세 추가">' + icon('plus', 15) + ' 단지 추가</button></div></div>' +
      chips +
      '<div class="cal-layout">' + calPanel + dayPanel + '</div>' + timeline;
  }

  /* ---------------- 자금 계산기 ---------------- */
  function calcNumbers() {
    var price = Math.max(0, Math.round(Number(state.calc.price) || 0));
    var cp = Number(state.calc.contractPct) === 20 ? 20 : 10;
    var cash = Math.max(0, Math.round(Number(state.calc.cash) || 0));
    var contract = Math.round(price * cp / 100);
    var middle = Math.round(price * 60 / 100);
    var balance = Math.max(0, price - contract - middle);
    var shortContract = Math.max(0, contract - cash);
    var contractLeft = Math.max(0, cash - contract);
    var shortTotal = Math.max(0, price - cash);
    var leftover = Math.max(0, cash - price);
    return {
      price: price, cp: cp, cash: cash, contract: contract, middle: middle, balance: balance,
      balancePct: 100 - cp - 60, shortContract: shortContract, contractLeft: contractLeft,
      shortTotal: shortTotal, leftover: leftover
    };
  }
  function calcResultHtml() {
    var n = calcNumbers();
    var bigCls = n.shortTotal > 0 ? 'is-short' : 'is-ok';
    return '<div class="calc-big ' + bigCls + '">' +
        '<span class="calc-big-label">총 필요 대출액(부족액)</span>' +
        '<b id="calcShortTotal" class="calc-big-val">' + won(n.shortTotal) + '</b>' +
        '<small id="calcBigSub">' + (n.shortTotal > 0
          ? '분양가 ' + won(n.price) + ' − 보유 현금 ' + won(n.cash) + ' · 실제 대출 조건은 은행·공고문 확인'
          : '보유 현금 ' + won(n.cash) + '으로 분양가 ' + won(n.price) + '를 모두 감당할 수 있어요') + '</small>' +
      '</div>' +
      '<div class="calc-rows" aria-label="납부 단계별 금액">' +
        '<div class="calc-row"><span><i class="cdot e-notice" aria-hidden="true"></i>계약금 <em>' + n.cp + '%</em></span><b id="calcContract">' + won(n.contract) + '</b></div>' +
        '<div class="calc-row"><span><i class="cdot e-first" aria-hidden="true"></i>중도금 <em>60%</em></span><b id="calcMiddle">' + won(n.middle) + '</b></div>' +
        '<div class="calc-row"><span><i class="cdot e-announce" aria-hidden="true"></i>잔금 <em>' + n.balancePct + '%</em></span><b id="calcBalance">' + won(n.balance) + '</b></div>' +
        '<div class="calc-row total"><span>합계 (분양가)</span><b id="calcTotal">' + won(n.price) + '</b></div>' +
      '</div>' +
      '<div class="calc-rows" aria-label="현금·대출 요약">' +
        '<div class="calc-row"><span>보유 현금</span><b id="calcCashRow">' + won(n.cash) + '</b></div>' +
        '<div class="calc-row"><span>계약금 대비 보유 현금</span><b id="calcContractGap" class="' + (n.shortContract > 0 ? 'val-short' : 'val-ok') + '">' + (n.shortContract > 0 ? '부족 ' + won(n.shortContract) : '여유 ' + won(n.contractLeft)) + '</b></div>' +
        '<div class="calc-row"><span>총 부족액 (필요 대출액)</span><b id="calcShortRow" class="' + (n.shortTotal > 0 ? 'val-short' : 'val-ok') + '">' + (n.shortTotal > 0 ? won(n.shortTotal) : '없음 (0원)') + '</b></div>' +
        '<div class="calc-row"><span>분양가 대비 남는 현금</span><b id="calcLeftRow" class="' + (n.leftover > 0 ? 'val-ok' : '') + '">' + won(n.leftover) + '</b></div>' +
      '</div>';
  }
  function renderFinance() {
    var el = $('view-finance');
    if (!el) return;
    var c = state.calc;
    var priceList = state.complexes.filter(function (x) { return x.price > 0; }).slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ko'); });
    var selOpts = '<option value="">관심 단지에서 분양가 불러오기</option>' + priceList.map(function (x) {
      return '<option value="' + esc(x.id) + '">' + esc(x.name) + ' · ' + esc(won(x.price)) + '</option>';
    }).join('');
    var cp = c.contractPct === 20 ? 20 : 10;
    var seg = '<div class="seg calc-seg" role="group" aria-label="계약금 비율 선택">' +
      '<button type="button" class="' + (cp === 10 ? 'on' : '') + '" data-act="calc-pct" data-pct="10" aria-pressed="' + (cp === 10 ? 'true' : 'false') + '" aria-label="계약금 10%, 잔금 30%로 계산" title="계약금 10% · 중도금 60% · 잔금 30%">계약금 10% (잔금 30%)</button>' +
      '<button type="button" class="' + (cp === 20 ? 'on' : '') + '" data-act="calc-pct" data-pct="20" aria-pressed="' + (cp === 20 ? 'true' : 'false') + '" aria-label="계약금 20%, 잔금 20%로 계산" title="계약금 20% · 중도금 60% · 잔금 20%">계약금 20% (잔금 20%)</button>' +
    '</div>';
    el.innerHTML = '<div class="vhead"><div><h2>분양가 자금 계산</h2><p>분양가와 보유 현금을 넣으면 계약금·중도금·잔금과 부족액을 바로 계산해요</p></div>' +
      '<div class="vhead-act"><select id="calcComplex" class="input input-sm calc-sel" aria-label="관심 단지에서 분양가 불러오기" title="관심 단지의 예상 분양가로 계산하기">' + selOpts + '</select></div></div>' +
      '<div class="fin-layout">' +
        '<section class="panel fin-input" aria-label="계산 조건">' +
          '<div class="panel-head"><h3>' + icon('calc', 16) + ' 계산 조건</h3></div>' +
          '<div class="panel-body fin-form">' +
            '<div class="field"><label for="calcPrice">분양가 (만원)</label>' +
              '<input id="calcPrice" type="number" inputmode="numeric" min="0" step="100" class="input calc-input" value="' + (Number(c.price) || 0) + '" placeholder="예: 78000" aria-label="분양가 만원 단위 입력" title="1억 = 10,000만원">' +
              '<div class="calc-hint">= <b id="calcPriceOut">' + won(c.price) + '</b> <span>(1억 = 10,000만원)</span></div></div>' +
            '<div class="field"><span class="flabel" id="calcPctLbl">계약금 비율</span>' + seg + '</div>' +
            '<div class="field"><label for="calcCash">보유 현금 (만원)</label>' +
              '<input id="calcCash" type="number" inputmode="numeric" min="0" step="100" class="input calc-input" value="' + (Number(c.cash) || 0) + '" placeholder="예: 20000" aria-label="보유 현금 만원 단위 입력" title="1억 = 10,000만원">' +
              '<div class="calc-hint">= <b id="calcCashOut">' + won(c.cash) + '</b></div></div>' +
            '<p class="set-help">중도금은 60%로 계산해요. 실제 계약금·중도금 비율, 대출 한도·금리, 취득세·옵션 비용 등은 모집공고문과 해당 은행 조건에 따라 달라질 수 있어요.</p>' +
          '</div>' +
        '</section>' +
        '<section class="panel fin-result" aria-label="계산 결과">' +
          '<div class="panel-head"><h3>' + icon('wallet', 16) + ' 계산 결과</h3><span class="panel-count" id="calcRateNote">계약금 ' + cp + '% · 중도금 60% · 잔금 ' + (100 - cp - 60) + '%</span></div>' +
          '<div class="panel-body" id="calcResult" aria-live="polite">' + calcResultHtml() + '</div>' +
        '</section>' +
      '</div>';
  }
  function syncCalcFromDom() {
    var p = $('calcPrice'), cs = $('calcCash');
    if (p) state.calc.price = Math.max(0, Math.round(Number(p.value) || 0));
    if (cs) state.calc.cash = Math.max(0, Math.round(Number(cs.value) || 0));
    var po = $('calcPriceOut'); if (po) po.textContent = won(state.calc.price);
    var co = $('calcCashOut'); if (co) co.textContent = won(state.calc.cash);
    var res = $('calcResult'); if (res) res.innerHTML = calcResultHtml();
    state.updatedAt = Date.now();
    writeLocal();
    schedulePush();
  }

  /* ---------------- 청약 체크리스트 ---------------- */
  function renderChecklist() {
    var el = $('view-checklist');
    if (!el) return;
    var list = state.checklist;
    var done = list.filter(function (x) { return x.done; }).length;
    var pct = list.length ? Math.round(done / list.length * 100) : 0;
    var qadd = '<form class="qadd" id="qaddForm" data-form="qadd" data-kind="checklist" autocomplete="off">' +
      '<span class="qadd-ic" aria-hidden="true">' + icon('plus', 16) + '</span>' +
      '<input type="text" id="qaddInput-checklist" name="text" class="input qadd-input" maxlength="120" enterkeyhint="done" placeholder="새 체크리스트 항목 — Enter로 추가" aria-label="체크리스트 항목 빠른 추가" title="항목을 쓰고 Enter 또는 추가 버튼으로 바로 추가">' +
      '<button type="submit" class="btn btn-primary qadd-submit" aria-label="체크리스트 항목 빠른 추가" title="Enter 키로도 바로 추가돼요">' + icon('plus', 15) + '<span>추가</span></button>' +
    '</form>';
    var rows = list.length ? list.map(function (x) {
      return '<div class="cl-row' + (x.done ? ' is-done' : '') + '" data-chk-row="' + esc(x.id) + '">' +
        '<button type="button" id="chkToggle-' + esc(x.id) + '" class="tcheck' + (x.done ? ' on' : '') + '" data-act="toggle-check" data-id="' + esc(x.id) + '" aria-label="' + esc((x.done ? '완료 해제: ' : '완료 체크: ') + x.text) + '" aria-pressed="' + (x.done ? 'true' : 'false') + '" title="' + (x.done ? '완료 해제' : '완료 체크') + '">' + icon('check', 15) + '</button>' +
        '<button type="button" class="cl-text" data-act="toggle-check" data-id="' + esc(x.id) + '" title="눌러서 완료 체크/해제" aria-label="' + esc(x.text + (x.done ? ' — 완료 해제' : ' — 완료 체크')) + '">' + esc(x.text) + '</button>' +
        (x.done && x.doneAt ? '<span class="cl-done-at">' + esc(fmtShort(x.doneAt)) + ' 완료</span>' : '') +
        '<button type="button" class="del-x" data-act="delete-row" data-entity="checklist" data-id="' + esc(x.id) + '" aria-label="' + esc('항목 삭제: ' + x.text) + '" title="항목 삭제">' + icon('trash', 15) + '</button>' +
      '</div>';
    }).join('') : emptyBox('체크리스트 항목이 없어요', '위 입력칸에 항목을 쓰고 Enter를 눌러 추가해 보세요.');
    el.innerHTML = '<div class="vhead"><div><h2>청약 준비 체크리스트</h2><p>청약 전에 꼭 챙길 공통 준비 항목이에요 — 필요 없는 항목은 지우고, 나만의 항목을 추가하세요</p></div>' +
      '<div class="vhead-act"><button type="button" class="btn btn-primary" data-act="focus-checklist-add" aria-label="새 체크리스트 항목 입력칸으로 이동" title="새 체크리스트 항목 입력칸으로 이동">' + icon('plus', 15) + ' 항목 추가</button></div></div>' +
      qadd +
      '<section class="panel cl-panel" aria-label="공통 청약 체크리스트">' +
        '<div class="panel-head"><h3>' + icon('checklist', 16) + ' 공통 청약 체크리스트 <span class="panel-count">' + done + ' / ' + list.length + '</span></h3>' +
          '<div class="cl-progress" aria-label="완료율 ' + pct + '%"><div class="pbar"><i class="' + (pct === 100 ? 'full' : '') + '" style="width:' + pct + '%"></i></div><b class="cl-pct" id="clPct">' + pct + '%</b></div></div>' +
        '<div class="panel-body cl-list">' + rows + '</div>' +
      '</section>' +
      '<p class="set-help cl-note">체크 상태와 항목은 보드에 저장되어 PC·폰에서 함께 보여요. 기본 항목도 지울 수 있고, 삭제 후 6초 안에 [실행 취소]로 되돌릴 수 있어요.</p>';
  }

  /* ============================================================
     청약홈 공고 — 공공데이터포털 공식 API (data/applyhome.json)
     ============================================================ */
  function fmtIsoKst(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return str(iso);
    var k = new Date(d.getTime() + 9 * 3600000);
    return k.getUTCFullYear() + '-' + pad2(k.getUTCMonth() + 1) + '-' + pad2(k.getUTCDate()) + ' ' + pad2(k.getUTCHours()) + ':' + pad2(k.getUTCMinutes());
  }
  function ahItems() {
    return (ah.data && Array.isArray(ah.data.items)) ? ah.data.items : [];
  }
  function ahCatLabel(c) { return AH_CAT_LABEL[c] || str(c || '기타'); }
  function ahCatClass(c) { return c === 'APT' ? 'apt' : (c === '잔여세대' ? 'remndr' : 'urbty'); }
  function ahNameKey(s) {
    return str(s).replace(/\[예시\]/g, '').replace(/[\s()\[\]{}·・\-_,./]/g, '').toLowerCase();
  }
  function ahIsAdded(item) {
    if (!item) return false;
    var key = ahNameKey(item.name);
    for (var i = 0; i < state.complexes.length; i++) {
      var c = state.complexes[i];
      if (item.id && c.ahId && str(c.ahId) === str(item.id)) return true;
      if (key && ahNameKey(c.name) === key) return true;
    }
    return false;
  }
  function findAhItem(id) {
    var items = ahItems();
    for (var i = 0; i < items.length; i++) { if (str(items[i].id) === str(id)) return items[i]; }
    return null;
  }
  function ahFilteredItems() {
    var items = ahItems();
    var q = str(ui.ahSearch).trim().toLowerCase();
    return items.filter(function (it) {
      if (ui.ahRegion !== 'all' && it.region !== ui.ahRegion) return false;
      if (ui.ahType !== 'all' && str(it.category) !== ui.ahType) return false;
      if (!q) return true;
      var hay = [it.name, it.location, it.supplyType, it.category, it.houseType, it.detailType, it.areaName, it.id, it.region].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  /* ---------- 대시보드: 청약홈 다가오는 공고 ---------- */
  /* 다음 일정 후보: 특공 → 1순위 → 2순위 → 무순위 → 발표 → 계약 (오늘 이후 가장 빠른 날짜) */
  var AH_NEXT_FIELDS = [
    ['special', 'special'], ['first', 'first'], ['second', 'second'],
    ['remndr', 'unranked'], ['winner', 'announce'], ['contract', 'contract']
  ];
  function ahRegionLabelOf(key) {
    if (key === 'seongnam') return '성남';
    if (key === 'gyeonggi') return '경기';
    if (key === 'seoul') return '서울';
    if (key === 'etc') return '기타';
    return '';
  }
  function ahRegionRank(label) {
    if (label === '성남') return 0;
    if (label === '경기') return 1;
    if (label === '서울') return 2;
    if (label === '기타') return 3;
    return 4;
  }
  function ahNextMilestone(it, today) {
    var dates = (it && it.dates) || {};
    /* 잔여세대·무순위 공고는 '특공' 날짜가 무순위 접수일과 같은 값으로 들어오므로 특공을 건너뛰어요 */
    var skipSpecial = str(it.category) === '잔여세대' || str(it.supplyType) === '무순위(줍줍)' || str(it.supplyType) === '임의공급';
    var best = null;
    for (var i = 0; i < AH_NEXT_FIELDS.length; i++) {
      var f = AH_NEXT_FIELDS[i][0];
      if (skipSpecial && f === 'special') continue;
      var ds = dates[f];
      if (!isYmd(ds) || ds < today) continue;
      if (!best || ds < best.date) best = { date: ds, field: f, et: AH_NEXT_FIELDS[i][1], order: i };
    }
    return best;
  }
  /* 대시보드 지역 필터 → 청약홈 공고 지역 범위. 'all'은 관심 지역(성남·경기·서울)만 */
  function ahDashRegions(regionKey) {
    if (regionKey === 'all') return ['성남', '경기', '서울'];
    var lab = ahRegionLabelOf(regionKey);
    return lab ? [lab] : ['성남', '경기', '서울'];
  }
  function ahUpcomingFor(regionKey) {
    var today = todayStr();
    var regions = ahDashRegions(regionKey);
    var out = [];
    ahItems().forEach(function (it) {
      if (regions.indexOf(str(it.region)) < 0) return;
      var ms = ahNextMilestone(it, today);
      if (!ms) return;
      out.push({ item: it, ms: ms, diff: diffDays(today, ms.date) });
    });
    out.sort(function (a, b) {
      if (a.ms.date !== b.ms.date) return a.ms.date < b.ms.date ? -1 : 1;
      var ra = ahRegionRank(a.item.region), rb = ahRegionRank(b.item.region);
      if (ra !== rb) return ra - rb;
      if (a.ms.order !== b.ms.order) return a.ms.order - b.ms.order;
      return String(a.item.name).localeCompare(String(b.item.name), 'ko');
    });
    return out;
  }
  function ahUpcomingCounts() {
    var today = todayStr();
    var counts = { '성남': 0, '경기': 0, '서울': 0, '기타': 0 };
    ahItems().forEach(function (it) {
      if (!ahNextMilestone(it, today)) return;
      if (counts[it.region] != null) counts[it.region] += 1;
    });
    return counts;
  }
  function ahUpdatedShort(iso) {
    var full = fmtIsoKst(iso);
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(full)) return full;
    return full.slice(5, 7) + '/' + full.slice(8, 10) + ' ' + full.slice(11, 16);
  }
  function ahDashRowHtml(entry) {
    var it = entry.item, ms = entry.ms;
    var d = ddayOf(ms.date);
    var et = EVENT_TYPES[ms.et] || EVENT_TYPES.special;
    var added = ahIsAdded(it);
    var regionKey = AH_REGION_KEYS[it.region] || 'etc';
    var wd = WEEKDAYS[(parseYmd(ms.date) || new Date()).getDay()];
    var linkUrl = /^https?:\/\//i.test(str(it.url)) ? str(it.url) : '';
    var unitTxt = it.units ? ' · ' + numComma(it.units) + '세대' : '';
    return '<article class="ahd-card" data-ahd-card="' + esc(it.id) + '" data-ahd-region="' + esc(it.region || '기타') + '" data-ahd-date="' + esc(ms.date) + '">' +
      '<div class="ahd-top">' +
        '<span class="dday ' + d.cls + '">' + esc(d.text) + '</span>' +
        '<span class="ahd-badges">' +
          '<span class="badge rg-' + regionKey + '">' + esc(it.region || '기타') + '</span>' +
          '<span class="badge ah-cat-' + ahCatClass(it.category) + '">' + esc(ahCatLabel(it.category)) + '</span>' +
          (it.supplyType && it.supplyType !== ahCatLabel(it.category) ? '<span class="badge sp-' + (AH_SUPPLY_KEYS[it.supplyType] || 'etc') + '">' + esc(it.supplyType) + '</span>' : '') +
        '</span>' +
        '<span class="ahd-when"><span class="badge ' + et.cls + '">' + esc(et.label) + '</span> <b>' + fmtShort(ms.date) + ' (' + wd + ')</b></span>' +
      '</div>' +
      '<h4 class="ahd-name">' + esc(it.name) + '</h4>' +
      '<div class="ahd-loc">' + icon('pin', 12) + ' <span>' + esc(it.location || '공급위치 미공개') + unitTxt + '</span></div>' +
      '<div class="ahd-sched"><span class="ahd-sched-lbl">다음 일정</span> <b>' + esc(et.full) + '</b> · ' + fmtShort(ms.date) + ' (' + wd + ') ' + esc(d.text) + '</div>' +
      '<div class="ahd-foot">' +
        '<button type="button" class="btn btn-sm ah-add-btn' + (added ? ' is-added' : '') + '" data-act="ah-add" data-id="' + esc(it.id) + '"' + (added ? ' disabled aria-disabled="true"' : '') + ' aria-label="' + esc(it.name + (added ? ' 이미 관심 단지에 담김' : ' 관심 단지에 담기')) + '" title="' + (added ? '이미 관심 단지에 담겨 있어요' : '내 관심 단지에 단지명·일정·공식 링크를 그대로 담기') + '">' + icon(added ? 'check' : 'plus', 13) + ' ' + (added ? '담김 ✓' : '관심 단지에 담기') + '</button>' +
        (linkUrl ? '<a class="btn btn-sm btn-link" href="' + esc(linkUrl) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(it.name + ' 청약홈 공고문 새 창에서 열기') + '" title="청약홈 공고문 새 창에서 열기">' + icon('external', 13) + ' 공고문</a>' : '') +
      '</div>' +
    '</article>';
  }
  function ahDashSectionHtml() {
    var scopeLabel = ui.region === 'all' ? '성남·경기·서울' : (REGIONS[ui.region] || REGIONS.etc).label;
    var d = ah.data;
    var updatedBadge = (d && d.updatedAt) ? '<span class="ahd-updated" title="data/applyhome.json 마지막 갱신 시각 (KST)">' + icon('clock', 12) + ' ' + esc(ahUpdatedShort(d.updatedAt)) + ' 갱신</span>' : '';
    var counts = ahUpcomingCounts();
    var scopeStat = '<span class="ahd-scope">' + esc(scopeLabel) + ' · 성남 ' + counts['성남'] + ' · 경기 ' + counts['경기'] + ' · 서울 ' + counts['서울'] + (ui.region === 'etc' ? ' · 기타 ' + counts['기타'] : '') + '</span>';

    var count = 0, body = '', foot = '';
    if (!d) {
      if (ah.failed) {
        body = '<div class="empty-box ahd-state" role="alert"><b>청약홈 공고를 불러오지 못했어요</b><span>data/applyhome.json 파일을 읽지 못했습니다 (' + esc(ah.error || '네트워크 오류') + ').</span><div class="btn-row"><button type="button" class="btn btn-sm btn-primary" data-act="ah-refresh">' + icon('refresh', 13) + ' 다시 불러오기</button><button type="button" class="btn btn-sm" data-act="go-view" data-view="applyhome">청약홈 공고 탭 보기</button></div></div>';
      } else {
        body = '<div class="empty-box ahd-state"><b>청약홈 공고를 불러오고 있어요…</b><span>잠시만 기다려 주세요.</span></div>';
      }
    } else if (d.status === 'needs_key') {
      body = '<div class="empty-box ahd-state"><b>아직 청약홈 공식 API 키가 연결되지 않았어요</b><span>공공데이터포털 인증키를 GitHub Actions에 등록하면 실제 다가오는 공고가 대시보드에 바로 표시돼요.</span><div class="btn-row"><button type="button" class="btn btn-sm btn-primary" data-act="go-view" data-view="applyhome">연결 방법 보기</button><button type="button" class="btn btn-sm" data-act="ah-refresh">' + icon('refresh', 13) + ' 새로고침</button></div></div>';
    } else if (d.status === 'error' && !ahItems().length) {
      body = '<div class="empty-box ahd-state" role="alert"><b>청약홈 공고 수집에 문제가 있어요</b><span>' + esc(d.message || '공공데이터포털 API 응답을 받지 못했어요.') + '</span><div class="btn-row"><button type="button" class="btn btn-sm btn-primary" data-act="ah-refresh">' + icon('refresh', 13) + ' 다시 불러오기</button><button type="button" class="btn btn-sm" data-act="go-view" data-view="applyhome">청약홈 공고 탭 보기</button></div></div>';
    } else {
      var list = ahUpcomingFor(ui.region);
      count = list.length;
      var warn = d.status === 'error' ? ahErrorHtml(d, false) : '';
      if (!list.length) {
        var emptyBtns = (ui.region !== 'all' ? '<button type="button" class="btn btn-sm btn-primary" data-act="set-region" data-region="all">전체 지역(성남·경기·서울) 보기</button>' : '') +
          '<button type="button" class="btn btn-sm" data-act="go-view" data-view="applyhome">청약홈 공고 탭에서 최근 공고 보기</button>';
        body = warn + '<div class="empty-box ahd-state"><b>' + esc(scopeLabel) + '에 다가오는 청약홈 공고가 없어요</b><span>지역 필터를 바꾸거나 청약홈 공고 탭에서 최근 공고를 확인해 보세요.</span><div class="btn-row">' + emptyBtns + '</div></div>';
      } else {
        body = warn + '<div class="ahd-grid">' + list.slice(0, 8).map(ahDashRowHtml).join('') + '</div>';
        foot = '<div class="panel-foot"><button type="button" class="more" data-act="ah-view-all" data-region="' + esc(ui.region) + '" title="청약홈 공고 탭으로 이동">청약홈 공고 탭에서 전체 ' + list.length + '건 보기 →</button></div>';
      }
    }

    return '<section class="panel ahd-panel" id="ahdSection" aria-label="청약홈 다가오는 공고">' +
      '<div class="panel-head ahd-head">' +
        '<h3><span aria-hidden="true">📢</span> 청약홈 다가오는 공고 <span class="panel-count" id="ahdCount">' + count + '</span></h3>' +
        '<span class="ahd-meta">' + updatedBadge + scopeStat + '</span>' +
        '<button type="button" class="btn btn-sm ahd-refresh" data-act="ah-refresh" aria-label="청약홈 공고 데이터 다시 불러오기" title="청약홈 공고 데이터 다시 불러오기">' + icon('refresh', 13) + '<span> 새로고침</span></button>' +
      '</div>' +
      '<div class="panel-body ahd-body">' + body + '</div>' +
      foot +
    '</section>';
  }
  function loadApplyhome(force, notify) {
    if (ah.loading) return;
    if (!force && ah.loaded && (Date.now() - ah.at) < 5 * 60 * 1000) return;
    ah.loading = true;
    ah.failed = false;
    ah.error = '';
    if (ui.view === 'applyhome' || ui.view === 'dashboard') renderView();
    updateAhSettingsBox();
    var url = AH_DATA_URL + '?t=' + Date.now();
    fetch(url, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || typeof data !== 'object' || !Array.isArray(data.items)) throw new Error('형식이 올바르지 않아요');
        ah.data = data;
        ah.loaded = true;
        ah.at = Date.now();
        ah.failed = false;
      })
      .catch(function (err) {
        ah.failed = true;
        ah.error = (err && err.message) ? err.message : '알 수 없는 오류';
      })
      .then(function () {
        ah.loading = false;
        renderNav();
        renderRegionBar();
        if (ui.view === 'applyhome' || ui.view === 'dashboard') renderView();
        updateAhSettingsBox();
        if (notify) toast(ah.failed ? '공고 데이터를 새로 불러오지 못했어요 — 잠시 후 다시 시도해 주세요' : '청약홈 공고를 새로 불러왔어요');
      });
  }
  function ahOnboardHtml(d) {
    return '<section class="ah-onboard panel" aria-label="청약홈 공식 API 연결 안내">' +
      '<div class="ah-onb-head">' +
        '<span class="ah-onb-ic" aria-hidden="true">' + icon('key', 22) + '</span>' +
        '<div class="ah-onb-tx"><h3>아직 공식 API 키가 연결되지 않았어요</h3>' +
        '<p>공공데이터포털(data.go.kr)의 <b>한국부동산원_청약홈 분양정보 조회 서비스</b>는 무료 인증키로 쓸 수 있어요. 아래 3단계만 마치면 이 탭에 실제 청약홈 공고가 매일 자동으로 채워져요.</p>' +
        (d && d.message ? '<p class="ah-onb-msg">' + esc(d.message) + '</p>' : '') + '</div>' +
      '</div>' +
      '<ol class="ah-steps">' +
        '<li><span class="ah-step-n" aria-hidden="true">1</span><div class="ah-step-tx"><b>공공데이터포털에서 무료 활용신청</b><span>‘한국부동산원_청약홈 분양정보 조회 서비스(15098547)’ › 활용신청 → 발급된 인증키(일반 인증키) 확인</span></div>' +
          '<a class="btn btn-sm btn-link" href="' + AH_PORTAL_URL + '" target="_blank" rel="noopener noreferrer" aria-label="공공데이터포털에서 청약홈 분양정보 API 활용신청 열기" title="공공데이터포털 › 한국부동산원_청약홈 분양정보 조회 서비스">' + icon('external', 13) + ' 공공데이터포털에서 신청</a></li>' +
        '<li><span class="ah-step-n" aria-hidden="true">2</span><div class="ah-step-tx"><b>GitHub Secret에 인증키 저장</b><span>저장소 Settings › Secrets and variables › Actions › New repository secret → 이름 <code>DATA_GO_KR_API_KEY</code>, 값에 인증키 붙여넣기</span></div>' +
          '<a class="btn btn-sm" href="' + AH_SECRET_URL + '" target="_blank" rel="noopener noreferrer" aria-label="GitHub Actions Secret 등록 화면 열기" title="GitHub › Actions Secret 등록">' + icon('external', 13) + ' Secret 등록</a></li>' +
        '<li><span class="ah-step-n" aria-hidden="true">3</span><div class="ah-step-tx"><b>수집 워크플로우 실행</b><span>Actions › ‘청약홈 공고 자동 수집’ › Run workflow. 키 등록 후로는 매일 08:00·14:00·20:00(KST)에 자동으로 갱신돼요.</span></div>' +
          '<a class="btn btn-sm" href="' + AH_ACTIONS_URL + '" target="_blank" rel="noopener noreferrer" aria-label="GitHub Actions에서 청약홈 공고 수집 워크플로우 열기" title="GitHub Actions › 청약홈 공고 자동 수집">' + icon('external', 13) + ' GitHub Actions 열기</a></li>' +
      '</ol>' +
      '<p class="set-help">키가 없어도 관심 단지·일정표·자금 계산기·체크리스트는 모두 그대로 쓸 수 있어요. 인증키는 GitHub Actions Secret에만 저장되고 이 페이지에는 노출되지 않아요.</p>' +
    '</section>';
  }
  function ahErrorHtml(d, noItems) {
    return '<div class="ah-warn" role="alert"><span class="ah-warn-ic" aria-hidden="true">' + icon('alert', 17) + '</span>' +
      '<div class="ah-warn-tx"><b>청약홈 공고 수집에 문제가 있어요' + (d && d.updatedAt ? ' <small>(' + esc(fmtIsoKst(d.updatedAt)) + ' 시도)</small>' : '') + '</b>' +
      '<span>' + esc((d && d.message) || '공공데이터포털 API 응답을 받지 못했어요.') + (noItems ? '' : ' 지난번에 받아 둔 공고를 대신 보여주고 있어요.') + '</span></div>' +
      '<a class="btn btn-sm" href="' + AH_ACTIONS_URL + '" target="_blank" rel="noopener noreferrer" aria-label="GitHub Actions에서 청약홈 공고 수집 로그 보기" title="GitHub Actions › 청약홈 공고 자동 수집">' + icon('external', 13) + ' Actions에서 로그 보기</a></div>';
  }
  function ahMetaHtml(d, items) {
    return '<div class="ah-meta">' +
      '<span class="ah-meta-item">' + icon('clock', 13) + ' 마지막 업데이트 <b>' + esc(fmtIsoKst(d.updatedAt)) + '</b> (KST)</span>' +
      '<span class="ah-meta-item">' + icon('megaphone', 13) + ' 공고 <b>' + items.length + '</b>건</span>' +
      '<span class="ah-meta-src">출처: ' + esc(d.source || '한국부동산원 청약홈 분양정보 조회 서비스') + ' · 매일 08·14·20시 자동 갱신</span>' +
    '</div>';
  }
  function ahFiltersHtml(allItems) {
    var regionOpts = [['all', '전체']].concat(AH_REGION_LABELS.map(function (r) { return [r, r]; }));
    var regionChips = regionOpts.map(function (o) {
      var n = o[0] === 'all' ? allItems.length : allItems.filter(function (it) { return it.region === o[0]; }).length;
      var on = ui.ahRegion === o[0];
      return '<button type="button" class="fchip region-chip' + (on ? ' on' : '') + '" data-act="set-ah-region" data-region="' + o[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + o[1] + ' 지역 공고만 보기 (' + n + '건)" title="' + o[1] + ' 지역 공고만 보기">' + o[1] + ' <span class="fc-n">' + n + '</span></button>';
    }).join('');
    var cats = AH_CAT_ORDER.slice();
    allItems.forEach(function (it) { var c = str(it.category); if (c && cats.indexOf(c) < 0) cats.push(c); });
    var catChips = '<button type="button" class="fchip tchip' + (ui.ahType === 'all' ? ' on' : '') + '" data-act="ah-type" data-type="all" aria-pressed="' + (ui.ahType === 'all' ? 'true' : 'false') + '" title="모든 유형 보기">전체 <span class="fc-n">' + allItems.length + '</span></button>' +
      cats.map(function (c) {
        var n = allItems.filter(function (it) { return str(it.category) === c; }).length;
        var on = ui.ahType === c;
        return '<button type="button" class="fchip tchip' + (on ? ' on' : '') + '" data-act="ah-type" data-type="' + esc(c) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(ahCatLabel(c)) + ' 유형만 보기 (' + n + '건)" title="' + esc(ahCatLabel(c)) + ' 유형만 보기 (다시 누르면 전체)">' + esc(ahCatLabel(c)) + ' <span class="fc-n">' + n + '</span></button>';
      }).join('');
    return '<div class="filters ah-filters">' +
      '<div class="search-wrap">' + icon('search', 15) + '<input type="search" id="ahSearch" class="input" placeholder="단지명·지역·위치 검색" value="' + esc(ui.ahSearch) + '" aria-label="청약홈 공고 검색" title="단지명·지역·위치 검색"></div>' +
      '<div class="ah-chiprow" role="group" aria-label="지역 필터"><span class="filter-label">지역</span>' + regionChips + '</div>' +
      '<div class="ah-chiprow" role="group" aria-label="유형 필터"><span class="filter-label">유형</span>' + catChips + '</div>' +
    '</div>';
  }
  function ahCardHtml(it) {
    var added = ahIsAdded(it);
    var regionKey = AH_REGION_KEYS[it.region] || 'etc';
    var dates = it.dates || {};
    var dateChips = AH_DATE_MAP.map(function (pair) {
      var date = dates[pair[0]];
      if (!isYmd(date)) return '';
      var et = EVENT_TYPES[pair[1]];
      var dd = ddayOf(date);
      return '<span class="ev-chip ' + et.cls + ' ah-dchip">' + et.label + ' <span class="ev-date">' + fmtShort(date) + '</span> <span class="ev-dd ' + dd.cls + '">' + dd.text + '</span></span>';
    }).join('');
    var linkUrl = /^https?:\/\//i.test(str(it.url)) ? str(it.url) : '';
    var metaBits = [];
    if (it.houseType) metaBits.push(it.houseType);
    if (it.detailType) metaBits.push(it.detailType);
    if (it.areaName) metaBits.push('공급지역 ' + it.areaName);
    return '<article class="ah-card" data-ah-card="' + esc(it.id) + '">' +
      '<div class="ah-top"><div class="ah-title-wrap">' +
        '<h3 class="ah-name">' + esc(it.name) + '</h3>' +
        '<div class="ah-loc">' + icon('pin', 12) + ' ' + (it.location ? esc(it.location) : '공급위치 미공개') + '</div>' +
      '</div>' +
      '<button type="button" class="btn btn-sm ah-add-btn' + (added ? ' is-added' : '') + '" data-act="ah-add" data-id="' + esc(it.id) + '"' + (added ? ' disabled aria-disabled="true"' : '') + ' aria-label="' + esc(it.name + (added ? ' 이미 관심 단지에 담김' : ' 관심 단지에 담기')) + '" title="' + (added ? '이미 관심 단지에 담겨 있어요' : '내 보드 관심 단지에 단지명·일정·공식 링크를 그대로 담기') + '">' + icon(added ? 'check' : 'plus', 13) + ' ' + (added ? '담김 ✓' : '관심 단지에 담기') + '</button>' +
      '</div>' +
      '<div class="ah-chips">' +
        '<span class="badge rg-' + regionKey + '">' + esc(it.region || '기타') + '</span>' +
        '<span class="badge ah-cat-' + ahCatClass(it.category) + '">' + esc(ahCatLabel(it.category)) + '</span>' +
        (it.supplyType && it.supplyType !== ahCatLabel(it.category) ? '<span class="badge sp-' + (AH_SUPPLY_KEYS[it.supplyType] || 'etc') + '">' + esc(it.supplyType) + '</span>' : '') +
        (it.units ? '<span class="ah-units">총 ' + numComma(it.units) + '세대</span>' : '') +
      '</div>' +
      (dateChips ? '<div class="ah-dates" aria-label="청약 일정">' + dateChips + '</div>' : '<div class="ah-nodate">등록된 일정 날짜가 없어요</div>') +
      '<div class="ah-foot">' +
        (linkUrl ? '<a class="btn btn-sm btn-link" href="' + esc(linkUrl) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(it.name + ' 청약홈 공고문 새 창에서 열기') + '" title="청약홈 공고문 새 창에서 열기">' + icon('external', 13) + ' 공고문 보기</a>' : '<span class="ah-nolink">공고문 링크 없음</span>') +
        (metaBits.length ? '<span class="ah-meta-bits">' + esc(metaBits.join(' · ')) + '</span>' : '') +
        '<span class="ah-id">공고번호 ' + esc(it.id) + '</span>' +
      '</div>' +
    '</article>';
  }
  function ahListHtml(allItems) {
    var list = ahFilteredItems();
    var note = '<p class="result-note ah-note">' + (ui.ahRegion === 'all' ? '전체 지역' : esc(ui.ahRegion) + ' 지역') + ' · ' + (ui.ahType === 'all' ? '모든 유형' : esc(ahCatLabel(ui.ahType))) + ' · ' + list.length + '건 표시 중 (전체 ' + allItems.length + '건) · 공고일 최신순</p>';
    if (!allItems.length) {
      return note + emptyBox('표시할 청약홈 공고가 없어요', '최근 90일 모집공고가 아직 없거나 수집된 공고가 없어요. 잠시 후 [새로고침]을 눌러 보세요.');
    }
    if (!list.length) {
      return note + emptyBox('조건에 맞는 공고가 없어요', '검색어나 지역·유형 필터를 바꿔 보세요.', '<button type="button" class="btn btn-sm" data-act="ah-reset-filter" title="검색·지역·유형 필터 초기화">필터 초기화</button>');
    }
    return note + '<div class="ah-cards">' + list.map(ahCardHtml).join('') + '</div>';
  }
  function renderApplyhome() {
    var el = $('view-applyhome');
    if (!el) return;
    var head = '<div class="vhead"><div><h2>청약홈 공고</h2><p>공공데이터포털 공식 API(한국부동산원 청약홈 분양정보 조회 서비스)의 최근 공고를 모아 와요</p></div>' +
      '<div class="vhead-act"><button type="button" class="btn" data-act="ah-refresh" aria-label="청약홈 공고 데이터 다시 불러오기" title="청약홈 공고 데이터 다시 불러오기">' + icon('refresh', 14) + ' 새로고침</button></div></div>';

    if (ah.loading && !ah.data) {
      el.innerHTML = head + '<div class="empty-box ah-loading"><b>청약홈 공고를 불러오고 있어요…</b><span>잠시만 기다려 주세요.</span></div>';
      return;
    }
    if (!ah.data) {
      if (ah.failed) {
        el.innerHTML = head + '<section class="ah-onboard panel" aria-label="청약홈 공고 불러오기 실패">' +
          '<div class="ah-warn" role="alert"><span class="ah-warn-ic" aria-hidden="true">' + icon('alert', 17) + '</span>' +
          '<div class="ah-warn-tx"><b>공고 데이터를 불러오지 못했어요</b><span>data/applyhome.json 파일을 읽지 못했습니다 (' + esc(ah.error) + '). 인터넷 연결을 확인하거나 잠시 후 다시 시도해 주세요.</span></div></div>' +
          '<div class="btn-row ah-onb-btns"><button type="button" class="btn btn-primary" data-act="ah-refresh">' + icon('refresh', 14) + ' 다시 불러오기</button>' +
          '<a class="btn btn-link" href="' + AH_ACTIONS_URL + '" target="_blank" rel="noopener noreferrer">' + icon('external', 13) + ' GitHub Actions에서 수집 실행</a></div></section>';
      } else {
        el.innerHTML = head + '<div class="empty-box ah-loading"><b>청약홈 공고를 불러오고 있어요…</b><span>잠시만 기다려 주세요.</span></div>';
        loadApplyhome(false);
      }
      return;
    }

    var d = ah.data;
    if (d.status === 'needs_key') { el.innerHTML = head + ahOnboardHtml(d); return; }
    var items = ahItems();
    if (d.status === 'error' && !items.length) { el.innerHTML = head + ahErrorHtml(d, true); return; }

    var warn = '';
    if (d.status === 'error') warn = ahErrorHtml(d, false);
    else if (ah.failed) warn = '<div class="ah-warn" role="alert"><span class="ah-warn-ic" aria-hidden="true">' + icon('alert', 17) + '</span><div class="ah-warn-tx"><b>새로고침에 실패했어요</b><span>' + esc(ah.error) + ' — 마지막으로 받아 둔 데이터를 보여주고 있어요.</span></div></div>';
    el.innerHTML = head + warn + ahMetaHtml(d, items) + ahFiltersHtml(items) + ahListHtml(items);
  }
  function addApplyhomeToComplex(id) {
    var it = findAhItem(id);
    if (!it) { toast('공고를 찾지 못했어요 — 새로고침 후 다시 시도해 주세요'); return; }
    if (ahIsAdded(it)) { toast('이미 관심 단지에 담겨 있어요'); return; }
    var now = Date.now();
    var d = it.dates || {};
    var memo = '청약홈 공고(' + ahCatLabel(it.category) + (it.supplyType ? ' · ' + it.supplyType : '') + ')에서 담음 · 공고번호 ' + it.id;
    if (it.houseType) memo += ' · ' + it.houseType;
    if (it.contact) memo += ' · 문의 ' + it.contact;
    var c = normalizeComplex({
      id: uid('cx'), name: str(it.name).slice(0, 100), region: AH_REGION_KEYS[it.region] || 'etc',
      location: str(it.location).slice(0, 120), supplyType: AH_SUPPLY_KEYS[it.supplyType] || 'etc',
      households: Number(it.units) || 0, area: '', price: 0, interest: 3, status: 'interested',
      link: str(it.url).slice(0, 500), memo: memo.slice(0, 2000), ahId: it.id,
      isExample: false, createdAt: now, updatedAt: now
    });
    AH_DATE_MAP.forEach(function (pair) {
      var date = d[pair[0]];
      if (isYmd(date)) c[EVENT_TYPES[pair[1]].field] = date;
    });
    state.complexes.push(c);
    afterEdit();
    toast('🏠 관심 단지에 담았어요 · ' + truncate(it.name, 22));
  }
  function ahSettingsHtml() {
    var st = '확인 중…', detail = '청약홈 공고 데이터를 확인하고 있어요', cls = 'is-off';
    if (ah.data) {
      var d = ah.data;
      if (d.status === 'needs_key') {
        st = '미연결 · API 키 필요'; cls = 'is-warn';
        detail = d.message || 'GitHub Actions Secret(DATA_GO_KR_API_KEY) 등록 후 자동 수집됩니다.';
      } else if (d.status === 'error') {
        st = '수집 오류'; cls = 'is-err';
        detail = (d.updatedAt ? '마지막 시도 ' + fmtIsoKst(d.updatedAt) + ' · ' : '') + (d.message || '청약홈 API 응답 오류') + (ahItems().length ? ' (이전 공고 ' + ahItems().length + '건 표시 중)' : '');
      } else {
        st = '연결됨'; cls = 'is-on';
        detail = '마지막 갱신 ' + fmtIsoKst(d.updatedAt) + ' · 공고 ' + ahItems().length + '건';
      }
    } else if (ah.failed) {
      st = '확인 실패'; cls = 'is-err';
      detail = 'data/applyhome.json 을 불러오지 못했어요 (' + (ah.error || '네트워크 오류') + ')';
    } else if (ah.loading) {
      st = '확인 중…'; detail = '청약홈 공고 데이터를 확인하고 있어요';
    }
    return '<h4>청약홈 공식 API 연동 상태</h4>' +
      '<div class="ah-set-row"><span class="ah-set-dot ' + cls + '" aria-hidden="true"></span><b>' + esc(st) + '</b><span class="ah-set-detail">' + esc(detail) + '</span></div>' +
      '<div class="btn-row">' +
        '<a class="btn btn-sm" href="' + AH_ACTIONS_URL + '" target="_blank" rel="noopener noreferrer" aria-label="GitHub Actions에서 청약홈 공고 수동 새로고침 열기" title="GitHub Actions › 청약홈 공고 자동 수집 › Run workflow">' + icon('external', 13) + ' 수동 새로고침 (GitHub Actions)</a>' +
        '<a class="btn btn-sm" href="' + AH_PORTAL_URL + '" target="_blank" rel="noopener noreferrer" aria-label="공공데이터포털 청약홈 분양정보 API 페이지 열기" title="공공데이터포털 › 한국부동산원_청약홈 분양정보 조회 서비스">' + icon('external', 13) + ' 공공데이터포털 API</a>' +
      '</div>' +
      '<p class="set-help">키 등록: 저장소 Settings › Secrets and variables › Actions 에 <code>DATA_GO_KR_API_KEY</code> 이름으로 공공데이터포털 인증키를 저장하세요. 등록 후에는 Actions 탭의 ‘청약홈 공고 자동 수집’ 워크플로우에서 Run workflow를 한 번 누르면 즉시 채워지고, 이후 매일 08:00·14:00·20:00(KST)에 자동 갱신돼요.</p>';
  }
  function updateAhSettingsBox() {
    var box = $('setAhWrap');
    if (!box) return;
    box.innerHTML = ahSettingsHtml();
  }

  /* ============================================================
     모달 · 단지 폼
     ============================================================ */
  function openModal(type, html, opts) {
    opts = opts || {};
    modalState.type = type;
    $('modalTitle').textContent = opts.title || '';
    $('modalBody').innerHTML = html;
    $('modal').classList.toggle('modal-wide', !!opts.wide);
    $('modalBackdrop').hidden = false;
    document.body.classList.add('no-scroll');
    try {
      var f = $('modalBody').querySelector('input:not([type=checkbox]):not([type=range]),select,textarea');
      if (f) f.focus({ preventScroll: true });
    } catch (e) { /* 무시 */ }
  }
  function closeModal() {
    $('modalBackdrop').hidden = true;
    $('modalBody').innerHTML = '';
    modalState.type = null;
    modalState.presetDate = '';
    pendingConfirm = null;
    document.body.classList.remove('no-scroll');
  }
  function openConfirm(title, msg, okLabel, danger, onOk) {
    pendingConfirm = onOk;
    openModal('confirm', '<p class="confirm-msg">' + esc(msg) + '</p>' +
      '<div class="modal-foot"><span class="sp"></span>' +
      '<button type="button" class="btn" data-act="close-modal" aria-label="취소" title="취소">취소</button>' +
      '<button type="button" class="btn ' + (danger ? 'btn-danger-solid' : 'btn-primary') + '" data-act="confirm-ok" aria-label="' + esc(okLabel || '확인') + '" title="' + esc(okLabel || '확인') + '">' + esc(okLabel || '확인') + '</button>' +
      '</div>', { title: title });
  }
  function modalFoot(editing, entity, id) {
    return '<div class="modal-foot">' +
      (editing ? '<button type="button" class="btn btn-danger" data-act="delete-entity" data-entity="' + entity + '" data-id="' + esc(id) + '" aria-label="이 단지 삭제" title="이 단지 삭제">' + icon('trash', 14) + ' 삭제</button>' : '') +
      '<span class="sp"></span>' +
      '<button type="button" class="btn" data-act="close-modal" aria-label="취소" title="취소">취소</button>' +
      '<button type="submit" class="btn btn-primary" title="' + (editing ? '변경 내용 저장' : '단지 등록') + '">' + (editing ? '변경 저장' : '등록') + '</button>' +
    '</div>';
  }
  function fdStr(fd, name) { var v = fd.get(name); return v == null ? '' : String(v).trim(); }

  function openComplexModal(id, opts) {
    opts = opts || {};
    var c = id ? findById(state.complexes, id) : null;
    var editing = !!c;
    if (!c) {
      c = normalizeComplex({
        id: '', name: '',
        region: (ui.region !== 'all' && REGIONS[ui.region]) ? ui.region : (REGIONS[ui.qaddRegion] ? ui.qaddRegion : 'seongnam'),
        supplyType: 'private', status: 'interested', interest: 3
      });
      c.id = '';
      c.createdAt = 0; c.updatedAt = 0;
    }
    var presetDate = isYmd(opts.presetDate) ? opts.presetDate : '';
    modalState.presetDate = presetDate;

    var regionOpts = REGION_ORDER.map(function (r) { return '<option value="' + r + '"' + (c.region === r ? ' selected' : '') + '>' + REGIONS[r].label + '</option>'; }).join('');
    var supplyOpts = SUPPLY_ORDER.map(function (k) { return '<option value="' + k + '"' + (c.supplyType === k ? ' selected' : '') + '>' + SUPPLY_TYPES[k].label + '</option>'; }).join('');
    var statusOpts = CSTATUS_ORDER.map(function (k) { return '<option value="' + k + '"' + (c.status === k ? ' selected' : '') + '>' + CSTATUS[k].label + '</option>'; }).join('');
    var intOpts = [1, 2, 3, 4, 5].map(function (n) { return '<option value="' + n + '"' + (clampInt(c.interest, 1, 5) === n ? ' selected' : '') + '>' + starsText(n) + ' (' + n + '/5)</option>'; }).join('');

    var fillBar = '';
    if (presetDate) {
      var pd = parseYmd(presetDate), pwd = WEEKDAYS[pd.getDay()];
      fillBar = '<div class="date-fill" role="note"><b>선택한 날짜 ' + fmtShort(presetDate) + ' (' + pwd + ')</b>을 아래 일정 칸에 채우려면: <span class="date-fill-btns">' +
        EVENT_ORDER.map(function (t) {
          return '<button type="button" class="btn btn-sm" data-act="fill-date" data-type="' + t + '" aria-label="' + EVENT_TYPES[t].full + ' 날짜를 ' + presetDate + '로 채우기" title="' + EVENT_TYPES[t].full + ' 칸에 이 날짜를 넣기">' + EVENT_TYPES[t].label + '</button>';
        }).join('') + '</span></div>';
    }
    var dateFields = EVENT_ORDER.map(function (t) {
      var et = EVENT_TYPES[t];
      return '<div class="field"><label for="' + et.inputId + '">' + et.full + '</label><input id="' + et.inputId + '" type="date" name="' + et.field + '" class="input" value="' + esc(c[et.field] || '') + '" aria-label="' + esc(et.full + ' 날짜') + '"></div>';
    }).join('');

    var html = '<form id="modalForm" data-form="complex" data-id="' + esc(c.id) + '" autocomplete="off">' +
      '<div class="form-grid">' +
        '<div class="field span2"><label for="fName">단지명 <span class="req">*</span></label><input id="fName" name="name" class="input" required maxlength="100" value="' + esc(c.name) + '" placeholder="예: 성남 판교 A2블록 (실제 단지명)"></div>' +
        '<div class="field"><label for="fRegion">지역</label><select id="fRegion" name="region" class="input">' + regionOpts + '</select></div>' +
        '<div class="field"><label for="fLocation">상세 위치 (구/동)</label><input id="fLocation" name="location" class="input" maxlength="120" value="' + esc(c.location) + '" placeholder="예: 성남시 분당구 판교동"></div>' +
        '<div class="field"><label for="fSupply">공급 유형</label><select id="fSupply" name="supplyType" class="input">' + supplyOpts + '</select></div>' +
        '<div class="field"><label for="fStatus">진행 상태</label><select id="fStatus" name="status" class="input">' + statusOpts + '</select></div>' +
        '<div class="field"><label for="fHouseholds">세대수</label><input id="fHouseholds" name="households" type="number" inputmode="numeric" min="0" step="1" class="input" value="' + (c.households || '') + '" placeholder="예: 1200"></div>' +
        '<div class="field"><label for="fArea">관심 평형</label><input id="fArea" name="area" class="input" maxlength="60" value="' + esc(c.area) + '" placeholder="예: 59㎡, 84㎡"></div>' +
        '<div class="field"><label for="fPrice">예상 분양가 (만원)</label><input id="fPrice" name="price" type="number" inputmode="numeric" min="0" step="100" class="input" value="' + (c.price || '') + '" placeholder="예: 78000" aria-label="예상 분양가 만원 단위"><div class="calc-hint">= <b id="fPriceOut">' + won(c.price) + '</b></div></div>' +
        '<div class="field"><label for="fInterest">관심도 (별점 1~5)</label><select id="fInterest" name="interest" class="input">' + intOpts + '</select></div>' +
        '<div class="field span2"><label for="fLink">공식 링크 (청약홈 · 모델하우스 · 모집공고 URL)</label><input id="fLink" name="link" type="url" class="input" maxlength="500" value="' + esc(c.link) + '" placeholder="https://www.applyhome.co.kr/..."></div>' +
      '</div>' +
      '<div class="form-sec"><div class="form-sec-head"><h4>' + icon('cal', 15) + ' 청약 핵심 일정</h4><span>날짜를 넣은 항목만 일정표·대시보드에 자동으로 표시돼요</span></div>' + fillBar +
        '<div class="form-grid form-dates">' + dateFields + '</div></div>' +
      '<div class="form-grid">' +
        '<div class="field span2"><label for="fMemo">메모</label><textarea id="fMemo" name="memo" class="input" rows="3" maxlength="2000" placeholder="분양가·특징·확인할 점 등">' + esc(c.memo) + '</textarea></div>' +
        (editing && c.isExample ? '<div class="field span2"><label class="check-line"><input type="checkbox" name="convertReal" id="fConvertReal"> 실제 관심 단지로 전환 ([예시] 라벨 제거)</label></div>' : '') +
      '</div>' +
      modalFoot(editing, 'complex', c.id) +
    '</form>';
    openModal('complex', html, { title: editing ? '관심 단지 수정' : '관심 단지 추가', wide: true });
  }

  function saveComplex(id, form) {
    var fd = new FormData(form);
    var name = fdStr(fd, 'name');
    if (!name) { toast('단지 이름을 입력해 주세요'); return; }
    var c = id ? findById(state.complexes, id) : null;
    var editing = !!c;
    var now = Date.now();
    if (!c) { c = normalizeComplex({ id: uid('cx'), createdAt: now }); state.complexes.push(c); }
    var convertReal = !!(form.elements.convertReal && form.elements.convertReal.checked);
    if (convertReal) {
      c.isExample = false;
      name = name.replace(/^\[예시\]\s*/, '').trim() || name;
    }
    c.name = name.slice(0, 100);
    c.region = REGIONS[fdStr(fd, 'region')] ? fdStr(fd, 'region') : 'seongnam';
    c.location = fdStr(fd, 'location').slice(0, 120);
    c.supplyType = SUPPLY_TYPES[fdStr(fd, 'supplyType')] ? fdStr(fd, 'supplyType') : 'private';
    c.status = CSTATUS[fdStr(fd, 'status')] ? fdStr(fd, 'status') : 'interested';
    c.households = Math.max(0, Math.round(Number(fdStr(fd, 'households').replace(/,/g, '')) || 0));
    c.area = fdStr(fd, 'area').slice(0, 60);
    c.price = Math.max(0, Math.round(Number(fdStr(fd, 'price').replace(/,/g, '')) || 0));
    c.interest = clampInt(fdStr(fd, 'interest'), 1, 5);
    EVENT_ORDER.forEach(function (t) {
      var v = fdStr(fd, EVENT_TYPES[t].field);
      c[EVENT_TYPES[t].field] = isYmd(v) ? v : '';
      if (!c[EVENT_TYPES[t].field]) delete state.eventDone[c.id + '|' + t];
    });
    c.link = fdStr(fd, 'link').slice(0, 500);
    c.memo = fdStr(fd, 'memo').slice(0, 2000);
    c.updatedAt = now;
    if (!editing) {
      if (ui.region !== 'all' && ui.region !== c.region) ui.region = c.region;
      if (ui.cxStatus !== 'all' && ui.cxStatus !== c.status) ui.cxStatus = 'all';
      if (ui.cxSearch) ui.cxSearch = '';
    }
    closeModal();
    afterEdit();
    toast(editing ? '🏠 단지 정보를 수정했어요' : '🏠 관심 단지를 등록했어요');
  }

  /* ============================================================
     삭제 + 실행 취소(Undo) · 완료 체크 · 인라인 빠른 추가
     ============================================================ */
  var DELETE_META = {
    complex:   { list: 'complexes', label: '단지' },
    checklist: { list: 'checklist', label: '체크리스트 항목' }
  };
  function deleteWithUndo(entity, id) {
    var meta = DELETE_META[entity];
    if (!meta) return false;
    var list = state[meta.list];
    var idx = -1;
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) { idx = i; break; } }
    if (idx < 0) { toast('이미 삭제된 항목이에요'); return false; }
    var item = list[idx];
    list.splice(idx, 1);
    var name = truncate(item.name || item.text || '', 22);
    afterEdit();
    showUndoToast('🗑 ' + meta.label + ' 삭제' + (name ? ' · ' + name : ''), { entity: entity, item: item, index: idx });
    return true;
  }
  function deleteEventWithUndo(cid, type) {
    var c = findById(state.complexes, cid);
    var t = EVENT_TYPES[type];
    if (!c || !t) return;
    var prev = c[t.field];
    if (!isYmd(prev)) { toast('이 일정에는 지울 날짜가 없어요'); return; }
    var prevDone = state.eventDone[cid + '|' + type] || 0;
    c[t.field] = '';
    delete state.eventDone[cid + '|' + type];
    c.updatedAt = Date.now();
    afterEdit();
    showUndoToast('🗑 일정 삭제 · ' + t.full + ' ' + fmtShort(prev) + ' · ' + truncate(c.name, 18), { entity: 'event', item: { cid: cid, type: type, date: prev, done: prevDone } });
  }
  function undoDelete() {
    if (!undoState) return;
    var u = undoState;
    undoState = null;
    if (u.entity === 'event') {
      var c = findById(state.complexes, u.item.cid);
      if (c) {
        var t = EVENT_TYPES[u.item.type];
        if (t && !c[t.field]) c[t.field] = u.item.date;
        if (u.item.done) state.eventDone[u.item.cid + '|' + u.item.type] = u.item.done;
        c.updatedAt = Date.now();
        state.updatedAt = Date.now();
        writeLocal();
        render();
        schedulePush();
      }
      toast('↩ 일정 삭제를 되돌렸어요');
      return;
    }
    var meta = DELETE_META[u.entity];
    if (!meta) return;
    var list = state[meta.list];
    if (!findById(list, u.item.id)) {
      list.splice(Math.min(u.index, list.length), 0, u.item);
      state.updatedAt = Date.now();
      writeLocal();
      render();
      schedulePush();
    }
    toast('↩ ' + meta.label + ' 삭제를 되돌렸어요');
  }
  function toggleEventDone(cid, type) {
    var key = cid + '|' + type;
    var c = findById(state.complexes, cid);
    var t = EVENT_TYPES[type];
    if (!c || !t) return;
    if (state.eventDone[key]) {
      delete state.eventDone[key];
      afterEdit();
      toast('↩ ' + t.full + ' 완료 체크를 취소했어요');
    } else {
      state.eventDone[key] = Date.now();
      afterEdit();
      toast('✅ ' + t.full + ' 완료 체크 · ' + truncate(c.name, 18));
    }
  }
  function toggleChecklist(id) {
    var it = findById(state.checklist, id);
    if (!it) return;
    it.done = !it.done;
    it.doneAt = it.done ? todayStr() : '';
    ui.focusId = 'chkToggle-' + id;
    afterEdit();
  }
  function submitQuickAdd(kind, form) {
    var now = Date.now();
    if (kind === 'complex') {
      var inp = form ? form.querySelector('.qadd-input') : null;
      var name = inp ? String(inp.value || '').trim() : '';
      if (!name) {
        toast('단지 이름을 입력해 주세요');
        if (inp) { try { inp.focus(); } catch (e) { /* 무시 */ } }
        return;
      }
      var regEl = form.elements.region;
      var reg = (regEl && REGIONS[regEl.value]) ? regEl.value : 'seongnam';
      var c = normalizeComplex({ id: uid('cx'), name: name.slice(0, 100), region: reg, supplyType: 'private', status: 'interested', interest: 3, createdAt: now, updatedAt: now });
      state.complexes.push(c);
      if (ui.region !== 'all' && ui.region !== c.region) ui.region = c.region;
      if (ui.cxStatus !== 'all' && ui.cxStatus !== c.status) ui.cxStatus = 'all';
      if (ui.cxSearch) ui.cxSearch = '';
      ui.focusId = 'qaddInput-complex';
      afterEdit();
      toast('🏠 관심 단지 추가 · ' + REGIONS[c.region].label + ' · ' + truncate(name, 24));
      return;
    }
    if (kind === 'checklist') {
      var inp2 = form ? form.querySelector('.qadd-input') : null;
      var text = inp2 ? String(inp2.value || '').trim() : '';
      if (!text) {
        toast('체크리스트 항목을 입력해 주세요');
        if (inp2) { try { inp2.focus(); } catch (e) { /* 무시 */ } }
        return;
      }
      state.checklist.push(normalizeCheckItem({ id: uid('chk'), text: text.slice(0, 120), done: false, doneAt: '', createdAt: now }));
      ui.focusId = 'qaddInput-checklist';
      afterEdit();
      toast('📋 체크리스트 항목 추가 · ' + truncate(text, 24));
      return;
    }
  }

  /* ============================================================
     설정 · 백업 · 내보내기 · 인쇄
     ============================================================ */
  function openSettingsModal() {
    var html =
      '<div class="set-sec">' +
        '<h4>실시간 동기화</h4>' +
        '<div class="sync-card" id="syncCardState"></div>' +
        '<div class="board-row"><span class="set-label" style="margin:0">보드 코드</span><code id="setBoardCode">' + esc(sync.boardId) + '</code>' +
          '<button type="button" class="btn btn-sm" data-act="copy-board" aria-label="보드 코드 복사" title="보드 코드 복사">복사</button>' +
          '<button type="button" class="btn btn-sm" data-act="copy-link" aria-label="공유 링크 복사" title="공유 링크 복사">' + icon('link', 13) + ' 링크 복사</button></div>' +
        '<div class="set-row"><label class="set-label" for="setBoardInput">다른 보드로 이동 (같은 코드를 PC·폰에서 열면 함께 써요)</label>' +
          '<div class="join"><input id="setBoardInput" class="input" placeholder="chg_..." value="' + esc(sync.boardId) + '" autocomplete="off" spellcheck="false" aria-label="이동할 보드 코드">' +
          '<button type="button" class="btn btn-sm" data-act="apply-board" aria-label="입력한 보드로 이동" title="입력한 보드로 이동">이동</button></div></div>' +
        '<div class="set-row"><button type="button" class="btn btn-sm" data-act="new-board" aria-label="새 빈 보드 만들기" title="새 빈 보드 만들기">' + icon('plus', 13) + ' 새 보드 만들기 (빈 보드)</button>' +
          '<p class="set-help">새 보드는 완전히 비어 있어요. 지금 보드의 데이터는 새 보드로 <b>복사되지 않아요</b>.</p></div>' +
        '<label class="switch-row"><input type="checkbox" id="setLocalOnly"' + (sync.localOnly ? ' checked' : '') + '><span>동기화 끄고 <b>로컬 전용 모드</b>로 쓰기</span></label>' +
        '<p class="set-help">로컬 모드에서는 이 브라우저(localStorage)에만 저장돼요. 외부에 올리고 싶지 않거나 Firebase가 막힌 환경에서도 그대로 쓸 수 있어요.</p>' +
      '</div>' +
      '<div class="set-sec" id="setAhWrap">' + ahSettingsHtml() + '</div>' +
      '<div class="set-sec">' +
        '<h4>백업 · 내보내기</h4>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn btn-sm" data-act="export-json" aria-label="JSON 백업 내보내기" title="JSON 백업 파일 내려받기">' + icon('download', 13) + ' JSON 내보내기</button>' +
          '<button type="button" class="btn btn-sm" data-act="import-json" aria-label="JSON 백업 가져오기" title="JSON 백업 파일 불러오기">' + icon('upload', 13) + ' JSON 가져오기</button>' +
          '<button type="button" class="btn btn-sm" data-act="print-report" aria-label="A4 인쇄용 청약 요약" title="A4 인쇄용 요약 열기">' + icon('printer', 13) + ' A4 인쇄 · 요약</button>' +
        '</div>' +
      '</div>' +
      '<div class="set-sec">' +
        '<h4>데이터</h4>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn btn-sm btn-danger" data-act="start-empty" aria-label="빈 보드로 시작" title="모든 데이터를 지우고 빈 보드로 시작">🧹 빈 보드로 시작</button>' +
        '</div>' +
        '<p class="set-help">모든 기록은 이 브라우저와 내 보드(Firebase 경로 planners/' + esc(sync.boardId) + ')에 저장돼요. 청약홈 다가오는 공고는 data/applyhome.json에서 자동으로 불러와요.</p>' +
      '</div>';
    openModal('settings', html, { title: '설정 · 백업 · 동기화', wide: true });
    updateSyncPanelState();
    if (!ah.loaded && !ah.loading) loadApplyhome(false);
    updateAhSettingsBox();
  }
  function switchBoard(rawId, opts) {
    opts = opts || {};
    var id = cleanBoardId(rawId);
    if (!id) { toast('보드 코드를 확인해 주세요 (영문 소문자·숫자·_·-)'); return; }
    detachSync();
    try { localStorage.setItem(BOARD_KEY, id); } catch (e) { /* 무시 */ }
    sync.boardId = id;
    sync.seenTs = 0;
    var local = loadLocal();
    hadLocalState = !!local;
    if (local) state = normalize(local);
    else { state = emptyState(); state.updatedAt = Date.now(); writeLocal(); }
    ui.calDate = '';
    try { history.replaceState(null, '', location.pathname + '?b=' + encodeURIComponent(id)); } catch (e) { /* 무시 */ }
    render();
    if (sync.localOnly) setSyncStatus('local'); else startSync();
    if (modalState.type === 'settings') openSettingsModal();
    toast(opts.fresh ? '🆕 새 빈 보드를 만들었어요 · 기존 데이터는 복사되지 않았어요' : '보드 ' + truncate(id, 26) + '로 이동했어요');
  }
  function downloadFile(content, name, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* 무시 */ } }, 1500);
  }
  function compactStamp() {
    var d = new Date();
    return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
  }
  function exportJson() {
    var payload = { app: APP_ID, v: DATA_VERSION, exportedAt: new Date().toISOString(), boardId: sync.boardId, data: state };
    downloadFile(JSON.stringify(payload, null, 2), 'cheongyak-planner-backup-' + compactStamp() + '.json', 'application/json');
    toast('💾 JSON 백업 파일을 내려받았어요');
  }
  function onImportFile(e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result));
        var data = (parsed && typeof parsed === 'object' && parsed.data) ? parsed.data : parsed;
        var valid = data && typeof data === 'object' && (Array.isArray(data.complexes) || Array.isArray(data.checklist));
        if (!valid) throw new Error('format');
        openConfirm('JSON 가져오기', '현재 데이터를 "' + file.name + '" 파일의 내용으로 바꿉니다. 계속할까요?', '가져오기', false, function () {
          state = normalize(data);
          state.updatedAt = Date.now();
          afterEdit();
          toast('📥 JSON 백업을 가져왔어요');
        });
      } catch (err) {
        toast('JSON 파일을 읽지 못했어요. 이 앱에서 내보낸 백업 파일인지 확인해 주세요.');
      }
    };
    reader.readAsText(file);
  }

  /* ---------- A4 인쇄용 요약 ---------- */
  function prTable(headers, rows, emptyText) {
    if (!rows.length) return '<p class="pr-empty">' + esc(emptyText || '해당 없음') + '</p>';
    return '<table class="pr-table"><thead><tr>' + headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr>' + r.map(function (c) { return '<td>' + esc(c == null ? '' : c) + '</td>'; }).join('') + '</tr>';
      }).join('') +
      '</tbody></table>';
  }
  function buildPrintReport() {
    var el = $('printReport');
    if (!el || !state) return;
    var today = todayStr();
    var now = new Date();
    var evs = allEvents().sort(cmpEvent);
    var upcoming = evs.filter(function (e) { return e.date >= today; });
    var soon7 = upcoming.filter(function (e) { return !e.done && e.date <= addDaysStr(today, 7); });
    var recs = evs.filter(function (e) { return RECEIPT_TYPES[e.type]; });
    var recPlan = recs.filter(function (e) { return !e.done && e.date >= today; }).length;
    var recDone = recs.filter(function (e) { return e.done; }).length;

    var cxRows = state.complexes.slice().sort(function (a, b) {
      var ra = REGION_ORDER.indexOf(a.region), rb = REGION_ORDER.indexOf(b.region);
      if (ra !== rb) return ra - rb;
      return String(a.name).localeCompare(String(b.name), 'ko');
    }).map(function (c) {
      var ne = nextEventOf(c);
      var nextTxt = ne ? (EVENT_TYPES[ne.type].label + ' ' + ne.date + ' (' + ddayOf(ne.date).text + ')') : '-';
      return [c.name, (REGIONS[c.region] || REGIONS.etc).label, (SUPPLY_TYPES[c.supplyType] || SUPPLY_TYPES.etc).label, c.area || '-', c.price ? won(c.price) : '-', starsText(c.interest), CSTATUS[c.status].label, nextTxt];
    });
    var soonRows = upcoming.slice(0, 30).map(function (e) {
      return [e.date, ddayOf(e.date).text, EVENT_TYPES[e.type].full, e.complex.name, (REGIONS[e.complex.region] || REGIONS.etc).label, e.done ? '완료' : '예정'];
    });
    var annRows = upcoming.filter(function (e) { return e.type === 'announce'; }).slice(0, 15).map(function (e) {
      return [e.date, ddayOf(e.date).text, e.complex.name, (REGIONS[e.complex.region] || REGIONS.etc).label];
    });
    var n = calcNumbers();
    var calcRows = [
      ['분양가', won(n.price)],
      ['계약금 (' + n.cp + '%)', won(n.contract)],
      ['중도금 (60%)', won(n.middle)],
      ['잔금 (' + n.balancePct + '%)', won(n.balance)],
      ['보유 현금', won(n.cash)],
      ['계약금 대비 보유 현금', n.shortContract > 0 ? '부족 ' + won(n.shortContract) : '여유 ' + won(n.contractLeft)],
      ['총 부족액 (필요 대출액)', n.shortTotal > 0 ? won(n.shortTotal) : '없음 (0원)']
    ];
    var clDone = state.checklist.filter(function (x) { return x.done; }).length;
    var clRows = state.checklist.map(function (x) { return [x.done ? '☑ 완료' : '☐ 미완료', x.text, x.doneAt || '-']; });

    el.innerHTML = '<div class="pr-head"><p class="pr-eyebrow">CHEONGYAK SUMMARY</p><h1>청약 일정 요약</h1>' +
        '<p class="pr-date">' + esc(fmtKoDate(today)) + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ' 기준 · 보드 ' + esc(sync.boardId) + '</p></div>' +
      '<div class="pr-kpis">' +
        '<div class="pr-kpi"><span>관심 단지</span><b>' + state.complexes.length + '</b><small>성남·경기·서울</small></div>' +
        '<div class="pr-kpi"><span>임박 일정 (7일 내)</span><b>' + soon7.length + '</b><small>다가오는 전체 ' + upcoming.length + '건</small></div>' +
        '<div class="pr-kpi"><span>접수 예정</span><b>' + recPlan + '</b><small>특공·1~2순위·무순위</small></div>' +
        '<div class="pr-kpi"><span>접수 완료 체크</span><b>' + recDone + '</b><small>체크리스트 ' + clDone + '/' + state.checklist.length + '</small></div>' +
      '</div>' +
      '<h2>1. 관심 단지 목록</h2>' + prTable(['단지명', '지역', '공급 유형', '평형', '예상 분양가', '관심도', '진행 상태', '다음 일정'], cxRows, '등록된 관심 단지가 없습니다.') +
      '<h2>2. 다가오는 청약 일정</h2>' + prTable(['날짜', 'D-day', '유형', '단지', '지역', '상태'], soonRows, '다가오는 일정이 없습니다.') +
      '<h2>3. 다가오는 당첨 발표</h2>' + prTable(['날짜', 'D-day', '단지', '지역'], annRows, '예정된 당첨 발표가 없습니다.') +
      '<h2>4. 자금 계산 요약</h2>' + prTable(['항목', '금액'], calcRows, '계산 내용이 없습니다.') +
      '<h2>5. 청약 체크리스트</h2>' + prTable(['완료', '항목', '완료일'], clRows, '체크리스트 항목이 없습니다.') +
      '<p class="pr-note">실제 일정·자격·금액은 청약홈과 모집공고문에서 꼭 확인하세요.</p>' +
      '<p class="pr-foot">청약 일정 관리(Cheongyak Planner)에서 자동 생성한 A4 요약입니다. · 인쇄 대화상자에서 "PDF로 저장"을 선택하면 파일로 보관할 수 있어요.</p>';
  }
  function printReport() {
    buildPrintReport();
    try { window.print(); } catch (e) { /* 무시 */ }
  }

  /* ============================================================
     이벤트 처리
     ============================================================ */
  function setView(v) {
    if (VIEWS.indexOf(v) < 0) return;
    ui.view = v;
    try { localStorage.setItem(VIEW_KEY, v); } catch (e) { /* 무시 */ }
    render();
    if (v === 'applyhome' || v === 'dashboard') loadApplyhome(false);
    try { window.scrollTo(0, 0); } catch (e) { /* 무시 */ }
  }
  function shiftMonth(delta) {
    var d = new Date(ui.calYear, ui.calMonth + delta, 1);
    ui.calYear = d.getFullYear();
    ui.calMonth = d.getMonth();
    ui.calDate = '';
    renderView();
  }
  function onDocumentClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');
    var id = t.getAttribute('data-id') || '';
    switch (act) {
      case 'go-view': setView(t.getAttribute('data-view')); break;
      case 'set-region': {
        var rg = t.getAttribute('data-region') || 'all';
        ui.region = REGIONS[rg] ? rg : 'all';
        if (ui.region !== 'all') ui.qaddRegion = ui.region;
        render();
        break;
      }
      case 'new-complex': openComplexModal(null, { presetDate: t.getAttribute('data-date') || '' }); break;
      case 'edit-complex': openComplexModal(id); break;
      case 'delete-row': deleteWithUndo(t.getAttribute('data-entity') || '', id); break;
      case 'delete-entity': {
        var ent = t.getAttribute('data-entity') || '';
        if (modalState.type) closeModal();
        deleteWithUndo(ent, id);
        break;
      }
      case 'delete-event': deleteEventWithUndo(id, t.getAttribute('data-type') || ''); break;
      case 'toggle-event': toggleEventDone(id, t.getAttribute('data-type') || ''); break;
      case 'toggle-check': toggleChecklist(id); break;
      case 'undo-delete': undoDelete(); break;
      case 'cx-view': ui.cxView = (t.getAttribute('data-mode') === 'list') ? 'list' : 'card'; renderView(); break;
      case 'reset-cx-filter': ui.cxSearch = ''; ui.cxStatus = 'all'; ui.region = 'all'; render(); break;
      case 'cx-calendar': {
        var cxcal = findById(state.complexes, id);
        if (cxcal) {
          var ne = nextEventOf(cxcal);
          if (ne) {
            var nd = parseYmd(ne.date);
            ui.calYear = nd.getFullYear(); ui.calMonth = nd.getMonth(); ui.calDate = ne.date;
          } else {
            var nowDate = new Date();
            ui.calYear = nowDate.getFullYear(); ui.calMonth = nowDate.getMonth(); ui.calDate = '';
          }
          setView('calendar');
        }
        break;
      }
      case 'cx-calc': {
        var cxc = findById(state.complexes, id);
        if (cxc) {
          if (cxc.price > 0) {
            state.calc.price = cxc.price;
            state.updatedAt = Date.now();
            writeLocal();
            schedulePush();
          }
          setView('finance');
          toast(cxc.price > 0 ? '「' + truncate(cxc.name, 16) + '」 분양가 ' + won(cxc.price) + '로 계산해요' : '자금 계산기로 이동했어요 — 분양가를 입력해 보세요');
        }
        break;
      }
      case 'cal-prev': shiftMonth(-1); break;
      case 'cal-next': shiftMonth(1); break;
      case 'cal-today': {
        var td = new Date();
        ui.calYear = td.getFullYear(); ui.calMonth = td.getMonth(); ui.calDate = todayStr();
        renderView();
        break;
      }
      case 'cal-pick': {
        var ds = t.getAttribute('data-date') || '';
        if (!isYmd(ds)) break;
        if (ui.calDate === ds) ui.calDate = '';
        else {
          ui.calDate = ds;
          var dd = parseYmd(ds);
          if (dd.getFullYear() !== ui.calYear || dd.getMonth() !== ui.calMonth) { ui.calYear = dd.getFullYear(); ui.calMonth = dd.getMonth(); }
        }
        renderView();
        break;
      }
      case 'cal-clear': ui.calDate = ''; renderView(); break;
      case 'cal-type': {
        var tp = t.getAttribute('data-type') || 'all';
        if (tp === 'all') ui.calType = 'all';
        else ui.calType = (ui.calType === tp) ? 'all' : tp;
        renderView();
        break;
      }
      case 'cal-past': ui.calShowPast = !ui.calShowPast; renderView(); break;
      case 'fill-date': {
        var ft = t.getAttribute('data-type') || '';
        var et = EVENT_TYPES[ft];
        var fi2 = et ? $(et.inputId) : null;
        if (fi2 && modalState.presetDate) {
          fi2.value = modalState.presetDate;
          try { fi2.focus(); } catch (e) { /* 무시 */ }
        }
        break;
      }
      case 'calc-pct': state.calc.contractPct = Number(t.getAttribute('data-pct')) === 20 ? 20 : 10; afterEdit(); break;
      case 'focus-checklist-add': {
        var cli = $('qaddInput-checklist');
        if (cli) {
          try { cli.scrollIntoView({ block: 'center' }); } catch (e) { /* 무시 */ }
          try { cli.focus(); } catch (e2) { /* 무시 */ }
        }
        break;
      }
      case 'copy-board': copyAny(sync.boardId, '보드 코드를 복사했어요'); break;
      case 'copy-link': copyAny(boardLink(), '공유 링크를 복사했어요 — 다른 기기에서 열면 같은 보드로 이어져요'); break;
      case 'apply-board': {
        var bi = $('setBoardInput');
        switchBoard(bi ? bi.value : '', {});
        break;
      }
      case 'new-board':
        openConfirm('새 빈 보드 만들기', '새 빈 보드를 만들고 그 보드로 이동해요.\n지금 보드의 데이터는 새 보드로 복사되지 않아요. 계속할까요?', '새 보드 만들기', false, function () {
          switchBoard(makeBoardId(), { fresh: true });
        });
        break;
      case 'export-json': exportJson(); break;
      case 'import-json': { var fi3 = $('importFile'); if (fi3) fi3.click(); break; }
      case 'print-report': printReport(); break;
      case 'ah-view-all': {
        var viewRg = t.getAttribute('data-region') || 'all';
        var viewAhRg = (viewRg === 'all') ? 'all' : ahRegionLabelOf(viewRg);
        ui.ahRegion = (viewAhRg === 'all' || AH_REGION_LABELS.indexOf(viewAhRg) >= 0) ? viewAhRg : 'all';
        ui.ahType = 'all';
        ui.ahSearch = '';
        setView('applyhome');
        break;
      }
      case 'start-empty':
        openConfirm('빈 보드로 시작', '지금 보드의 모든 단지·일정·메모를 지우고 빈 보드로 시작합니다.\n되돌릴 수 없으니 필요하면 먼저 설정에서 JSON 내보내기로 백업해 두세요.', '모두 지우고 시작', true, function () {
          state = emptyState();
          state.updatedAt = Date.now();
          afterEdit();
          setView('dashboard');
          toast('🧹 빈 보드로 시작했어요');
        });
        break;
      case 'settings': openSettingsModal(); break;
      case 'close-modal': closeModal(); break;
      case 'set-ah-region': {
        var ahr = t.getAttribute('data-region') || 'all';
        ui.ahRegion = (ahr === 'all' || AH_REGION_LABELS.indexOf(ahr) >= 0) ? ahr : 'all';
        renderView();
        break;
      }
      case 'ah-type': {
        var aht = t.getAttribute('data-type') || 'all';
        if (aht === 'all') ui.ahType = 'all';
        else ui.ahType = (ui.ahType === aht) ? 'all' : aht;
        renderView();
        break;
      }
      case 'ah-reset-filter': ui.ahRegion = 'all'; ui.ahType = 'all'; ui.ahSearch = ''; renderView(); break;
      case 'ah-add': addApplyhomeToComplex(id); break;
      case 'ah-refresh': loadApplyhome(true, true); break;
      case 'confirm-ok': {
        var fn = pendingConfirm;
        closeModal();
        if (typeof fn === 'function') fn();
        break;
      }
      default: break;
    }
  }
  function onChange(e) {
    var el = e.target;
    if (!el || !el.id) return;
    var id = el.id;
    if (id === 'cxStatusSel') { ui.cxStatus = el.value; renderView(); }
    else if (id === 'cxSortSel') { ui.cxSort = el.value; renderView(); }
    else if (id === 'qaddRegion') { if (REGIONS[el.value]) ui.qaddRegion = el.value; }
    else if (id === 'calcComplex') {
      var cid = el.value; el.value = '';
      if (cid) {
        var cx = findById(state.complexes, cid);
        if (cx && cx.price > 0) {
          state.calc.price = cx.price;
          afterEdit();
          toast('「' + truncate(cx.name, 16) + '」 예상 분양가를 불러왔어요 · ' + won(cx.price));
        }
      }
    }
    else if (id === 'setLocalOnly') { setLocalOnly(el.checked); }
  }
  function onInput(e) {
    var el = e.target;
    if (!el || !el.id) return;
    var id = el.id;
    if (id === 'cxSearch') { ui.cxSearch = el.value; ui.focusId = 'cxSearch'; renderView(); }
    else if (id === 'ahSearch') { ui.ahSearch = el.value; ui.focusId = 'ahSearch'; renderView(); }
    else if (id === 'calcPrice' || id === 'calcCash') { syncCalcFromDom(); }
    else if (id === 'fPrice') { var fo = $('fPriceOut'); if (fo) fo.textContent = won(el.value); }
  }
  function onSubmit(e) {
    var form = e.target;
    if (!form) return;
    if (form.id === 'qaddForm') { e.preventDefault(); submitQuickAdd(form.getAttribute('data-kind') || '', form); return; }
    if (form.id !== 'modalForm') return;
    e.preventDefault();
    var kind = form.getAttribute('data-form');
    var id = form.getAttribute('data-id') || '';
    if (kind === 'complex') saveComplex(id, form);
  }
  function onKeydown(e) {
    if (e.key === 'Escape' && $('modalBackdrop') && !$('modalBackdrop').hidden) closeModal();
  }

  /* ============================================================
     초기화
     ============================================================ */
  function init() {
    sync.localOnly = (function () { try { return localStorage.getItem(LOCAL_ONLY_KEY) === '1'; } catch (e) { return false; } })();
    sync.boardId = resolveBoardId();
    var local = loadLocal();
    hadLocalState = !!local;
    if (local) {
      state = normalize(local);
      if (sanitizeLegacyExamples(state)) { state.updatedAt = Date.now(); writeLocal(); }
    } else {
      state = emptyState();
      writeLocal();
    }

    var savedView = '';
    try { savedView = localStorage.getItem(VIEW_KEY) || ''; } catch (e) { savedView = ''; }
    if (VIEWS.indexOf(savedView) >= 0) ui.view = savedView;

    var now = new Date();
    ui.calYear = now.getFullYear();
    ui.calMonth = now.getMonth();

    var badge = $('syncBadge');
    if (badge) badge.addEventListener('click', openSettingsModal);
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('keydown', onKeydown);
    var fi = $('importFile');
    if (fi) fi.addEventListener('change', onImportFile);
    var mb = $('modalBackdrop');
    if (mb) mb.addEventListener('click', function (e) { if (e.target === mb) closeModal(); });
    window.addEventListener('beforeprint', buildPrintReport);
    window.addEventListener('offline', function () {
      if (!sync.localOnly && sync.status === 'online') setSyncStatus('offline');
    });

    render();
    if (sync.localOnly) setSyncStatus('local');
    else startSync();
    loadApplyhome(false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})();
