#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
청약홈 공식 API 자동 수집 스크립트 (의존성 0 · 표준 라이브러리만 사용)

  데이터 출처 : 공공데이터포털(data.go.kr) 15098547
                한국부동산원_청약홈 분양정보 조회 서비스
                Base URL: https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1
  엔드포인트  : getAPTLttotPblancDetail        (APT 분양정보)
                getRemndrLttotPblancDetail      (APT 무순위/잔여세대)
                getUrbtyOfctlLttotPblancDetail  (오피스텔/도시형/민간임대/생활숙박시설)

  환경변수    : DATA_GO_KR_API_KEY  (GitHub Actions Secret)
  결과 파일   : data/applyhome.json

동작
  - 키가 없으면: 기존에 성공(ok) 데이터가 있으면 그대로 두고, 없으면
    status="needs_key" 안내 파일을 만들어 두고 exit 0 (워크플로우 실패 방지)
  - 키가 있으면 : 최근 90일 모집공고를 받아 성남/경기/서울/기타로 분류·정규화 후 저장
  - 일부/전체 실패 시: status="error" 와 message 를 저장(기존 items 는 보존)하고 exit 1

테스트용 옵션
  --mock <file>      HTTP 대신 로컬 JSON(엔드포인트별 {"matchCount","data"} 또는 row 목록) 사용
  --out <path>       출력 파일 경로 지정 (기본: <repo>/data/applyhome.json)
  --days <n>         최근 며칠 공고까지 (기본 90)
  --today YYYY-MM-DD 기준일 고정 (테스트 재현용)
"""

from __future__ import annotations

import argparse
import datetime as _dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "data" / "applyhome.json"

BASE_URL = "https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1"
SOURCE = "한국부동산원_청약홈 분양정보 조회 서비스 (공공데이터포털 data.go.kr 15098547)"
SOURCE_URL = "https://www.data.go.kr/data/15098547/openapi.do"
KST = _dt.timezone(_dt.timedelta(hours=9))

# (엔드포인트, category 라벨)
ENDPOINTS = [
    ("getAPTLttotPblancDetail", "APT"),
    ("getRemndrLttotPblancDetail", "잔여세대"),
    ("getUrbtyOfctlLttotPblancDetail", "오피스텔 등"),
]

REGION_ORDER = ["성남", "경기", "서울", "기타"]
CATEGORY_ORDER = ["APT", "잔여세대", "오피스텔 등"]

NEEDS_KEY_MESSAGE = "GitHub Actions Secret(DATA_GO_KR_API_KEY) 등록 후 자동 수집됩니다."

_DATE_RE = re.compile(r"(\d{4})\s*[-./]?\s*(\d{1,2})\s*[-./]?\s*(\d{1,2})")


class ApiError(Exception):
    """청약홈 API 호출/응답 오류."""

    def __init__(self, message, code=""):
        super().__init__(message)
        self.code = str(code or "")


# ---------------------------------------------------------------------------
# 날짜 · 분류 · 정규화 (단위 테스트 대상)
# ---------------------------------------------------------------------------
def normalize_date(value):
    """'2026-12-01', '2026.12.01', '20261201', '2026-12-01 09:00' 등을 'YYYY-MM-DD' 로."""
    if value is None:
        return ""
    text = str(value).strip()
    if not text:
        return ""
    m = _DATE_RE.search(text)
    if not m:
        return ""
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    try:
        date = _dt.date(y, mo, d)
    except ValueError:
        return ""
    if not (2000 <= date.year <= 2100):
        return ""
    return date.isoformat()


def classify_region(address, area_name=""):
    """공급위치(HSSPLY_ADRES) 기준 성남 > 경기 > 서울 > 기타.

    '경기도 성남시 …' 처럼 경기와 성남이 함께 들어 있으므로 성남을 먼저 봅니다.
    """
    text = "%s %s" % (address or "", area_name or "")
    if "성남" in text:
        return "성남"
    if "경기" in text:
        return "경기"
    if "서울" in text:
        return "서울"
    return "기타"


def _pick(raw, *keys):
    for key in keys:
        val = raw.get(key)
        if val is None:
            continue
        sval = str(val).strip()
        if sval:
            return sval
    return ""


def map_supply_type(category, raw):
    """API 원본 값 → 앱에서 읽기 쉬운 공급 유형 라벨."""
    house_secd_nm = _pick(raw, "HOUSE_SECD_NM")
    dtl_nm = _pick(raw, "HOUSE_DTL_SECD_NM", "HOUSE_DETAIL_SECD_NM")
    search_nm = _pick(raw, "SEARCH_HOUSE_SECD_NM")
    joined = " ".join([house_secd_nm, dtl_nm, search_nm])

    if category == "잔여세대":
        if "불법" in joined or "계약취소" in joined:
            return "기타"
        return "무순위(줍줍)"

    if category == "APT":
        if "사전청약" in joined:
            return "사전청약"
        if "신혼희망" in joined:
            return "공공분양"
        if "국민" in dtl_nm or "공공" in joined:
            return "공공분양"
        if "민영" in dtl_nm or "민간" in joined or house_secd_nm.upper().startswith("APT"):
            return "민간분양"
        return "민간분양"

    # 오피스텔/도시형/민간임대/생활숙박시설
    if "오피스텔" in joined:
        return "오피스텔"
    if "도시형" in joined:
        return "도시형생활주택"
    if "생활숙박" in joined or "생활형숙박" in joined:
        return "생활숙박시설"
    if "민간임대" in joined or "공공지원" in joined:
        return "민간임대"
    return "기타"


def _extract_dates(category, raw):
    """공고 7종 일정으로 정규화: announce/special/first/second/remndr/winner/contract."""
    announce = normalize_date(_pick(raw, "RCRIT_PBLANC_DE"))
    winner = normalize_date(_pick(raw, "PRZWNER_PRESNATN_DE"))
    contract = normalize_date(_pick(raw, "CNTRCT_CNCLS_BGNDE"))

    if category == "APT":
        special = normalize_date(_pick(raw, "SPSPLY_RCEPT_BGNDE"))
        first = normalize_date(_pick(
            raw,
            "GNRL_RNK1_CRSPAREA_RCPTDE",
            "GNRL_RNK1_ETC_GG_RCPTDE",
            "GNRL_RNK1_ETC_AREA_RCPTDE",
            "RCEPT_BGNDE",
        ))
        second = normalize_date(_pick(
            raw,
            "GNRL_RNK2_CRSPAREA_RCPTDE",
            "GNRL_RNK2_ETC_GG_RCPTDE",
            "GNRL_RNK2_ETC_AREA_RCPTDE",
            "GNRL_RNK2_CRSPAREA_ENDDE",
        ))
        remndr = ""
    elif category == "잔여세대":
        special = normalize_date(_pick(raw, "SPSPLY_RCEPT_BGNDE"))
        first = ""
        second = ""
        remndr = normalize_date(_pick(
            raw,
            "SUBSCRPT_RCEPT_BGNDE",
            "GNRL_RCEPT_BGNDE",
            "SPSPLY_RCEPT_BGNDE",
            "RCEPT_BGNDE",
        ))
    else:
        # 오피스텔/도시형 등은 1·2순위 구분 없이 단일 청약접수일
        special = normalize_date(_pick(raw, "SPSPLY_RCEPT_BGNDE"))
        first = normalize_date(_pick(raw, "SUBSCRPT_RCEPT_BGNDE", "RCEPT_BGNDE", "GNRL_RCEPT_BGNDE"))
        second = ""
        remndr = ""

    return {
        "announce": announce,
        "special": special,
        "first": first,
        "second": second,
        "remndr": remndr,
        "winner": winner,
        "contract": contract,
    }


def _to_int(value):
    if value is None:
        return 0
    text = re.sub(r"[^0-9-]", "", str(value))
    if not text:
        return 0
    try:
        n = int(text)
    except ValueError:
        return 0
    return max(0, n)


def normalize_item(raw, category):
    """API row 하나 → data/applyhome.json item (정규화 불가하면 None)."""
    if not isinstance(raw, dict):
        return None
    pblanc_no = _pick(raw, "PBLANC_NO", "HOUSE_MANAGE_NO")
    name = _pick(raw, "HOUSE_NM")
    if not pblanc_no or not name:
        return None

    address = _pick(raw, "HSSPLY_ADRES")
    area_name = _pick(raw, "SUBSCRPT_AREA_CODE_NM")
    region = classify_region(address, area_name)
    dates = _extract_dates(category, raw)

    url = _pick(raw, "PBLANC_URL")
    if url and not re.match(r"^https?://", url, re.I):
        url = ""

    item = {
        "id": pblanc_no,
        "name": name,
        "region": region,
        "location": address,
        "supplyType": map_supply_type(category, raw),
        "units": _to_int(_pick(raw, "TOT_SUPLY_HSHLDCO")),
        "dates": dates,
        "url": url,
        "category": category,
    }
    # 참고 정보(있을 때만)
    house_type = _pick(raw, "HOUSE_SECD_NM")
    if house_type and house_type.upper() != category.upper():
        item["houseType"] = house_type
    detail_type = _pick(raw, "HOUSE_DTL_SECD_NM", "HOUSE_DETAIL_SECD_NM")
    if detail_type:
        item["detailType"] = detail_type
    area_code_nm = area_name
    if area_code_nm:
        item["areaName"] = area_code_nm
    contact = _pick(raw, "MDHS_TELNO")
    if contact:
        item["contact"] = contact
    move_in = _pick(raw, "MVN_PREARNGE_YM")
    if move_in:
        item["moveIn"] = move_in
    homepage = _pick(raw, "HMPG_ADRES")
    if homepage and re.match(r"^https?://", homepage, re.I):
        item["homepage"] = homepage
    return item


def _latest_date(item):
    """item 안에서 가장 늦은 일정 날짜(없으면 '')."""
    dates = item.get("dates") or {}
    vals = [v for v in dates.values() if v]
    return max(vals) if vals else ""


def filter_and_dedupe(items, today_str, days=90):
    """최근 days일 이내 모집공고만 남기고 (category, id) 중복 제거 후 정렬."""
    today = _dt.date.fromisoformat(today_str)
    cutoff = (today - _dt.timedelta(days=days)).isoformat()
    seen = set()
    out = []
    for item in items:
        if not item:
            continue
        dates = item.get("dates") or {}
        announce = dates.get("announce") or ""
        ref = announce or _latest_date(item)
        if not ref or ref < cutoff:
            continue
        key = (item.get("category") or "", item.get("id") or "")
        if key in seen:
            continue
        seen.add(key)
        out.append(item)

    def _sort_key(it):
        dates = it.get("dates") or {}
        announce = dates.get("announce") or "0000-00-00"
        region_idx = REGION_ORDER.index(it.get("region")) if it.get("region") in REGION_ORDER else 99
        cat_idx = CATEGORY_ORDER.index(it.get("category")) if it.get("category") in CATEGORY_ORDER else 99
        # 최신 공고일 순 → 성남·경기·서울·기타 순 → 이름 순
        return (-int(announce.replace("-", "") or 0), region_idx, cat_idx, it.get("name") or "")

    out.sort(key=_sort_key)
    return out


def build_payload(items, now_kst, days=90, message=None):
    region_counts = {r: 0 for r in REGION_ORDER}
    category_counts = {}
    for it in items:
        region_counts[it.get("region", "기타")] = region_counts.get(it.get("region", "기타"), 0) + 1
        category_counts[it.get("category", "기타")] = category_counts.get(it.get("category", "기타"), 0) + 1
    return {
        "updatedAt": now_kst.isoformat(timespec="seconds"),
        "source": SOURCE,
        "sourceUrl": SOURCE_URL,
        "status": "ok",
        "message": message or ("최근 %d일 청약홈 공고 %d건을 불러왔어요." % (days, len(items))),
        "days": days,
        "regionCounts": region_counts,
        "categoryCounts": category_counts,
        "items": items,
    }


def needs_key_payload():
    return {
        "updatedAt": None,
        "source": SOURCE,
        "sourceUrl": SOURCE_URL,
        "status": "needs_key",
        "message": NEEDS_KEY_MESSAGE,
        "items": [],
    }


# ---------------------------------------------------------------------------
# HTTP · 키 처리
# ---------------------------------------------------------------------------
USER_AGENT = "cheongyak-planner/1.0 (+https://nkpine1115-del.github.io/cheongyak-planner/)"


def normalize_key(raw):
    """Encoding 키(%2B 등) → Decoding 키. Decoding 키의 '+' 는 unquote 가 건드리지 않음."""
    key = (raw or "").strip()
    if not key:
        return ""
    return urllib.parse.unquote(key)


def build_url(base_url, endpoint, key, page, per_page, start_date, key_encoded=True):
    params = [
        ("page", str(page)),
        ("perPage", str(per_page)),
        ("cond[RCRIT_PBLANC_DE::GTE]", start_date),
    ]
    query = urllib.parse.urlencode(params, quote_via=urllib.parse.quote)
    if key_encoded:
        query += "&serviceKey=" + urllib.parse.quote(key, safe="")
    else:
        # 원문(Encoding 키) 그대로 붙이는 재시도용
        query += "&serviceKey=" + key
    return "%s/%s?%s" % (base_url.rstrip("/"), endpoint, query)


def http_get_json(url, timeout=25):
    req = urllib.request.Request(url, headers={
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
    })
    status = 0
    body = ""
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = getattr(resp, "status", 200)
            body = resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        status = exc.code
        try:
            body = exc.read().decode("utf-8", errors="replace")
        except Exception:  # pragma: no cover - 방어
            body = ""
    except urllib.error.URLError as exc:
        raise ApiError("네트워크 오류: %s" % (getattr(exc, "reason", exc),))
    except Exception as exc:  # pragma: no cover - 방어
        raise ApiError("요청 오류: %s" % (exc,))

    parsed = None
    try:
        parsed = json.loads(body) if body.strip() else None
    except ValueError:
        parsed = None

    if isinstance(parsed, dict):
        # data.go.kr 게이트웨이 오류 형식 1
        if "OpenAPI_ServiceResponse" in parsed:
            header = (parsed.get("OpenAPI_ServiceResponse") or {}).get("cmmMsgHeader") or {}
            reason = header.get("returnAuthMsg") or header.get("errMsg") or "API 오류"
            code = header.get("returnReasonCode") or ""
            raise ApiError("%s (코드 %s)" % (reason, code) if code else reason, code)
        # odcloud 오류 형식 2: {"code": -4, "message": "..."}
        if parsed.get("data") is None and "code" in parsed and "message" in parsed:
            raise ApiError(str(parsed.get("message") or "API 오류"), parsed.get("code"))

    if status >= 400:
        snippet = (body or "").strip().replace("\n", " ")[:180]
        raise ApiError("HTTP %d %s" % (status, snippet), str(status))
    if parsed is None:
        snippet = (body or "").strip().replace("\n", " ")[:180]
        raise ApiError("JSON 응답이 아니에요: %s" % snippet)
    return parsed


def fetch_endpoint(endpoint, raw_key, start_date, base_url=BASE_URL, per_page=100, max_pages=20,
                   getter=http_get_json, sleep_sec=0.0):
    """엔드포인트 하나의 최근 공고를 페이지 단위로 모두 가져옵니다.

    키를 먼저 Decoding 키로 정리해 인코딩하는 방식으로 요청하고,
    인증 오류가 나면 원문 키를 그대로 붙여 한 번 더 시도합니다.
    """
    decoded = normalize_key(raw_key)

    def _collect(key, key_encoded):
        rows_all = []
        page = 1
        total_pages = 1
        while page <= total_pages and page <= max_pages:
            url = build_url(base_url, endpoint, key, page, per_page, start_date, key_encoded=key_encoded)
            data = getter(url)
            if not isinstance(data, dict):
                raise ApiError("응답 형식이 올바르지 않아요")
            rows = data.get("data") or []
            if not isinstance(rows, list):
                rows = []
            rows_all.extend(rows)
            total = data.get("matchCount")
            if total is None:
                total = data.get("totalCount") or 0
            try:
                total = int(total)
            except (TypeError, ValueError):
                total = len(rows_all)
            total_pages = max(1, (total + per_page - 1) // per_page)
            if len(rows) < per_page:
                break
            page += 1
            if sleep_sec:
                time.sleep(sleep_sec)
        return rows_all

    first_url = build_url(base_url, endpoint, decoded, 1, per_page, start_date, key_encoded=True)
    retry_url = build_url(base_url, endpoint, raw_key.strip(), 1, per_page, start_date, key_encoded=False)

    try:
        return _collect(decoded, True)
    except ApiError as first_err:
        if retry_url == first_url:
            # 두 방식의 URL 이 같으면 같은 요청을 반복하지 않고 바로 실패 처리
            raise
        try:
            return _collect(raw_key.strip(), False)
        except ApiError:
            raise first_err


# ---------------------------------------------------------------------------
# 파일 입출력 · main
# ---------------------------------------------------------------------------
def read_json(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return None


def write_json(path, payload):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    tmp = path.with_suffix(path.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)
    return text


def load_mock(mock_path):
    """--mock 파일 → {endpoint: rows[]} 로 변환."""
    data = read_json(mock_path)
    if not isinstance(data, dict):
        raise ApiError("mock 파일을 읽지 못했어요: %s" % mock_path)
    out = {}
    for endpoint, _cat in ENDPOINTS:
        v = data.get(endpoint)
        if isinstance(v, dict):
            out[endpoint] = v.get("data") or []
        elif isinstance(v, list):
            out[endpoint] = v
        else:
            out[endpoint] = []
    return out


def make_mock_getter(mock_map):
    def _getter(url):
        for endpoint, _cat in ENDPOINTS:
            if ("/%s?" % endpoint) in url:
                rows = mock_map.get(endpoint) or []
                return {"page": 1, "perPage": 100, "matchCount": len(rows), "currentCount": len(rows), "data": rows}
        raise ApiError("mock 에 없는 엔드포인트: %s" % url)
    return _getter


def parse_args(argv=None):
    p = argparse.ArgumentParser(description="청약홈 분양정보 공식 API 수집 → data/applyhome.json")
    p.add_argument("--out", default=str(DEFAULT_OUT), help="출력 JSON 경로")
    p.add_argument("--days", type=int, default=90, help="최근 며칠 모집공고까지 (기본 90)")
    p.add_argument("--today", default="", help="기준일 YYYY-MM-DD (기본: 오늘 KST)")
    p.add_argument("--mock", default="", help="HTTP 대신 로컬 mock JSON 사용")
    p.add_argument("--base-url", default=BASE_URL, help="API base URL")
    return p.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    now_kst = _dt.datetime.now(KST)
    if args.today:
        try:
            today = _dt.date.fromisoformat(args.today)
        except ValueError:
            print("[오류] --today 형식이 YYYY-MM-DD 가 아니에요: %s" % args.today, file=sys.stderr)
            return 2
    else:
        today = now_kst.date()
    today_str = today.isoformat()
    start_date = (today - _dt.timedelta(days=args.days)).isoformat()
    out_path = Path(args.out)
    existing = read_json(out_path)
    dispatch = os.environ.get("GITHUB_EVENT_NAME", "") == "workflow_dispatch"

    raw_key = os.environ.get("DATA_GO_KR_API_KEY", "").strip()

    # ---- 1) 키가 없는 경우: graceful skip ----
    if not raw_key and not args.mock:
        if dispatch:
            print("[경고] GitHub Actions Secret 'DATA_GO_KR_API_KEY' 이 비어 있어요. "
                  "저장소 Settings › Secrets and variables › Actions 에 인증키를 등록해 주세요.")
        else:
            print("[안내] DATA_GO_KR_API_KEY 환경변수(Secret)가 없어 청약홈 공고 수집을 건너뛰어요.")
        if isinstance(existing, dict) and existing.get("status") == "ok" and existing.get("items"):
            print("[안내] 이미 수집된 공고 %d건이 있어 data/applyhome.json 을 그대로 유지합니다." % len(existing["items"]))
            return 0
        payload = needs_key_payload()
        if existing != payload:
            write_json(out_path, payload)
            print("[안내] %s 에 status=needs_key 안내 파일을 기록했어요." % out_path)
        else:
            print("[안내] %s 는 이미 needs_key 상태예요." % out_path)
        return 0

    # ---- 2) 수집 ----
    getter = http_get_json
    if args.mock:
        try:
            getter = make_mock_getter(load_mock(args.mock))
        except ApiError as exc:
            print("[오류] %s" % exc, file=sys.stderr)
            return 1

    raw_items = []
    errors = []
    ok_endpoints = 0
    for endpoint, category in ENDPOINTS:
        try:
            rows = fetch_endpoint(endpoint, raw_key, start_date, base_url=args.base_url, getter=getter,
                                  sleep_sec=0.0 if args.mock else 0.25)
            ok_endpoints += 1
            for row in rows:
                item = normalize_item(row, category)
                if item:
                    raw_items.append(item)
            print("[수집] %-32s %4d건" % (endpoint, len(rows)))
        except ApiError as exc:
            msg = "%s: %s" % (endpoint, exc)
            errors.append(msg)
            print("[실패] %s" % msg, file=sys.stderr)
        except Exception as exc:  # pragma: no cover - 방어
            msg = "%s: 예상치 못한 오류 %s" % (endpoint, exc)
            errors.append(msg)
            print("[실패] %s" % msg, file=sys.stderr)

    if ok_endpoints == 0:
        # 전체 실패 → 기존 items 는 보존, status=error 기록
        prev_items = existing.get("items") if isinstance(existing, dict) and isinstance(existing.get("items"), list) else []
        payload = {
            "updatedAt": now_kst.isoformat(timespec="seconds"),
            "source": SOURCE,
            "sourceUrl": SOURCE_URL,
            "status": "error",
            "message": "청약홈 API를 불러오지 못했어요: " + "; ".join(errors)[:400],
            "items": prev_items,
        }
        write_json(out_path, payload)
        print("[오류] 청약홈 API에서 아무것도 받지 못했어요. status=error 로 기록했습니다.", file=sys.stderr)
        return 1

    items = filter_and_dedupe(raw_items, today_str, days=args.days)
    message = None
    if errors:
        message = "최근 %d일 청약홈 공고 %d건을 불러왔어요. (일부 엔드포인트 오류: %d건)" % (args.days, len(items), len(errors))
    payload = build_payload(items, now_kst, days=args.days, message=message)
    write_json(out_path, payload)

    rc = {r: 0 for r in REGION_ORDER}
    for it in items:
        rc[it.get("region", "기타")] += 1
    print("[완료] 최근 %d일 공고 %d건 → %s (성남 %d · 경기 %d · 서울 %d · 기타 %d)" % (
        args.days, len(items), out_path, rc["성남"], rc["경기"], rc["서울"], rc["기타"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
