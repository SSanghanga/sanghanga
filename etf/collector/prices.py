#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""메모리·원자재 가격 수집기 (표준 라이브러리만 사용).

수집원
- 메모리 현물가·고정가: TrendForce(DRAMeXchange) 공개 가격 페이지. 과거 값은 회원 전용이라 수집한 날부터 쌓는다.
- 원자재: 야후 파이낸스 선물 근월물 일봉(1년치). 실패하면 stooq 로 다시 받는다.

이전 prices.json 을 읽어 이어 붙이므로, 한 곳이 실패해도 나머지와 앞선 기록은 그대로 남는다.
"""
import argparse, datetime as dt, html, json, os, re, sys, time, urllib.parse, urllib.request

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
LOG = {"errors": [], "notes": []}

MEM_PAGES = ["https://www.trendforce.com/price/dram/dram_spot", "https://www.trendforce.com/price/flash/flash_spot"]
MEM_SECTIONS = [  # (페이지 안의 구역 id, 화면 이름, 성격)
    ("dram_spot", "D램 현물가", "spot"),
    ("module_spot", "D램 모듈 현물가", "spot"),
    ("gddr_spot", "그래픽 D램 현물가", "spot"),
    ("flash_spot", "낸드 플래시 현물가", "spot"),
    ("wafer_spot", "낸드 웨이퍼 현물가", "spot"),
    ("dram_contract", "D램 고정거래가", "contract"),
    ("flash_contract", "낸드 고정거래가 (메모리카드·UFD)", "contract"),
]

COMMODITIES = [  # (묶음, key, 이름, 단위, 야후 기호, stooq 기호)
    ("원유·가스", "wti", "WTI 원유", "$/배럴", "CL=F", "cl.f"),
    ("원유·가스", "brent", "브렌트 원유", "$/배럴", "BZ=F", "cb.f"),
    ("원유·가스", "natgas", "미국 천연가스", "$/MMBtu", "NG=F", "ng.f"),
    ("정제유·정제마진", "gasoline", "휘발유 (RBOB)", "$/갤런", "RB=F", "rb.f"),
    ("정제유·정제마진", "diesel", "경유 (ULSD)", "$/갤런", "HO=F", "ho.f"),
    ("철강", "hrc", "미국 열연강판 (HRC)", "$/숏톤", "HRC=F", None),
    ("철강", "ironore", "철광석 62%", "$/톤", "TIO=F", None),
    ("비철·귀금속", "copper", "구리", "$/파운드", "HG=F", "hg.f"),
    ("비철·귀금속", "aluminum", "알루미늄", "$/톤", "ALI=F", None),
    ("비철·귀금속", "gold", "금", "$/온스", "GC=F", "gc.f"),
    ("비철·귀금속", "silver", "은", "$/온스", "SI=F", "si.f"),
]
DERIVED = [  # 미국 선물로 계산한 정제마진(크랙 스프레드), 배럴당 달러
    ("정제유·정제마진", "crack_gas", "휘발유 크랙 (휘발유−WTI)", "$/배럴", lambda v: v["gasoline"] * 42 - v["wti"], ("gasoline", "wti")),
    ("정제유·정제마진", "crack_diesel", "경유 크랙 (경유−WTI)", "$/배럴", lambda v: v["diesel"] * 42 - v["wti"], ("diesel", "wti")),
    ("정제유·정제마진", "crack_321", "3-2-1 크랙 스프레드", "$/배럴",
     lambda v: (2 * v["gasoline"] * 42 + v["diesel"] * 42 - 3 * v["wti"]) / 3, ("gasoline", "diesel", "wti")),
]
GROUP_ORDER = ["원유·가스", "정제유·정제마진", "철강", "비철·귀금속"]


def fetch(url, tries=2, timeout=30, referer=None):
    last = None
    for i in range(tries):
        try:
            h = {"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9,ko;q=0.8", "Accept": "text/html,application/json,*/*"}
            if referer:
                h["Referer"] = referer
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
                return r.read().decode("utf-8", errors="replace")
        except Exception as e:  # noqa
            last = e
            time.sleep(2 + 3 * i)
    raise RuntimeError("%s -> %s" % (url, last))


def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def num(s):
    m = re.search(r"-?\d[\d,]*\.?\d*", str(s))
    if not m:
        return None
    try:
        return float(m.group(0).replace(",", ""))
    except Exception:
        return None


def parse_trendforce(page):
    """가격 페이지 한 장에서 구역별 표를 꺼낸다: {구역 id: {"updated": "YYYY-MM-DD HH:MM", "items": [...]}}"""
    out = {}
    parts = re.split(r'<div\s+id="(\w+)"\s+class="price-content"', page)
    for i in range(1, len(parts) - 1, 2):
        sid, body = parts[i], parts[i + 1]
        tb = re.search(r'<table[^>]*class="price-table"[^>]*>(.*?)</table>', body, re.S)
        if not tb:
            continue
        upd = re.search(r"Last Update\s*(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?", body[:tb.start()])
        head = [clean(x).lower() for x in re.findall(r"<th[^>]*>(.*?)</th>", tb.group(1), re.S)]

        def col(*names):
            for n in names:
                if n in head:
                    return head.index(n)
            return None
        c_avg, c_hi, c_lo = col("session average", "average"), col("session high", "high"), col("session low", "low")
        c_chg = col("session change", "average change")
        if c_avg is None:
            continue
        items = []
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", tb.group(1), re.S):
            td = [clean(x) for x in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
            if len(td) <= c_avg or not td[0] or num(td[c_avg]) is None:
                continue
            chg = num(td[c_chg]) if c_chg is not None and len(td) > c_chg else None
            items.append({"name": td[0], "avg": num(td[c_avg]),
                          "high": num(td[c_hi]) if c_hi is not None and len(td) > c_hi else None,
                          "low": num(td[c_lo]) if c_lo is not None and len(td) > c_lo else None, "chg": chg})
        if items:
            out[sid] = {"updated": (upd.group(1) + (" " + upd.group(2) if upd.group(2) else "")) if upd else "", "items": items}
    return out


def collect_memory(prev):
    mem = prev or {"sections": [], "hist": {}}
    found = {}
    for url in MEM_PAGES:
        try:
            got = parse_trendforce(fetch(url, referer="https://www.trendforce.com/price"))
            if not got:
                raise RuntimeError("표를 찾지 못함")
            for k, v in got.items():
                found.setdefault(k, v)
        except Exception as e:
            LOG["errors"].append("메모리 가격 실패: %s" % e)
        time.sleep(1)
    old = {s["id"]: s for s in mem.get("sections") or []}
    hist = mem.get("hist") or {}
    sections = []
    for sid, title, kind in MEM_SECTIONS:
        s = found.get(sid)
        if not s:
            if sid in old:
                sections.append(old[sid])
            continue
        sections.append({"id": sid, "title": title, "kind": kind, "updated": s["updated"], "items": s["items"]})
        day = s["updated"][:10]
        if not day:
            continue
        for it in s["items"]:
            h = hist.setdefault(sid + "|" + it["name"], [])
            if h and h[-1][0] == day:
                h[-1][1] = it["avg"]
            elif not h or h[-1][0] < day:
                h.append([day, it["avg"]])
            del h[:-400]
    if found:
        LOG["notes"].append("메모리: " + ", ".join("%s %s(%d)" % (s["id"], s["updated"][:10], len(s["items"])) for s in sections))
    return {"sections": sections, "hist": hist}


def yahoo(sym):
    js = json.loads(fetch("https://query1.finance.yahoo.com/v8/finance/chart/%s?range=1y&interval=1d" % urllib.parse.quote(sym),
                          referer="https://finance.yahoo.com/"))
    r = js["chart"]["result"][0]
    off = r.get("meta", {}).get("gmtoffset") or 0
    rows = []
    for ts, px in zip(r.get("timestamp") or [], r["indicators"]["quote"][0].get("close") or []):
        if px is None:
            continue
        d = dt.datetime.fromtimestamp(ts + off, dt.timezone.utc).strftime("%Y-%m-%d")
        if rows and rows[-1][0] == d:
            rows[-1][1] = round(px, 4)
        else:
            rows.append([d, round(px, 4)])
    if not rows:
        raise RuntimeError("빈 응답")
    return rows


def stooq(sym):
    txt = fetch("https://stooq.com/q/d/l/?s=%s&i=d" % sym)
    rows = []
    for ln in txt.splitlines()[1:]:
        p = ln.split(",")
        if len(p) >= 5 and re.fullmatch(r"\d{4}-\d{2}-\d{2}", p[0]) and num(p[4]) is not None:
            rows.append([p[0], round(float(p[4]), 4)])
    if not rows:
        raise RuntimeError("빈 응답")
    return rows[-260:]


def merge(old, new):
    m = {r[0]: r[1] for r in (old or [])}
    m.update({r[0]: r[1] for r in (new or [])})
    return [[k, m[k]] for k in sorted(m)][-400:]


def collect_commodity(prev):
    old = {it["key"]: it for g in (prev or {}).get("groups") or [] for it in g["items"]}
    items, okc = {}, 0
    for grp, key, name, unit, ysym, ssym in COMMODITIES:
        rows, src = None, ""
        try:
            rows, src = yahoo(ysym), "야후 파이낸스 " + ysym
        except Exception as e1:
            if ssym:
                try:
                    rows, src = stooq(ssym), "stooq " + ssym
                except Exception as e2:
                    LOG["errors"].append("%s 실패: %s / %s" % (name, e1, e2))
            else:
                LOG["errors"].append("%s 실패: %s" % (name, e1))
        if rows:
            okc += 1
        o = old.get(key) or {}
        items[key] = {"key": key, "group": grp, "name": name, "unit": unit, "src": src or o.get("src", ""),
                      "rows": merge(o.get("rows"), rows)}
        time.sleep(0.6)
    for grp, key, name, unit, fn, need in DERIVED:
        maps = {k: dict(items[k]["rows"]) for k in need}
        days = sorted(set.intersection(*[set(m) for m in maps.values()])) if all(maps.values()) else []
        rows = [[d, round(fn({k: maps[k][d] for k in need}), 2)] for d in days]
        items[key] = {"key": key, "group": grp, "name": name, "unit": unit, "src": "미국 선물 가격으로 계산", "rows": rows}
    LOG["notes"].append("원자재 %d/%d개" % (okc, len(COMMODITIES)))
    groups = [{"name": g, "items": [it for it in items.values() if it["group"] == g and it["rows"]]} for g in GROUP_ORDER]
    return {"groups": [g for g in groups if g["items"]]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=".")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, "prices.json")
    prev = {}
    if os.path.exists(path):
        try:
            prev = json.load(open(path, encoding="utf-8"))
        except Exception as e:
            LOG["errors"].append("이전 prices.json 읽기 실패: %s" % e)
    res = {"collectedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")}
    for key, fn in (("memory", collect_memory), ("commodity", collect_commodity)):
        try:
            res[key] = fn(prev.get(key))
        except Exception as e:
            LOG["errors"].append("%s 수집 실패: %s" % (key, e))
            res[key] = prev.get(key) or {}
    tmp = path + ".tmp"
    json.dump(res, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)
    LOG["ranAt"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    json.dump(LOG, open(os.path.join(a.out, "prices_status.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(LOG, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
