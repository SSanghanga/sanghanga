#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""액티브 ETF 모니터 수집기 (표준 라이브러리만 사용).

수집원
- ETF 구성종목·비중·시세·수익률: navercomp.wisereport.co.kr ETF 페이지 (ETF 1종당 1회 요청)
- 종목코드: KRX KIND 상장법인목록
- 종목 등락률·지수: 네이버 금융 (실패해도 나머지는 정상 갱신)

이전 data.json 을 읽어 비중 추이와 편입·편출 기록을 이어 붙인다.
"""
import argparse, datetime as dt, json, os, re, sys, time, urllib.request

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
HERE = os.path.dirname(os.path.abspath(__file__))
CASH = ("원화현금", "현금")
LOG = {"errors": [], "notes": []}
# KIND 상장법인목록의 정식 회사명과 구성종목 표기가 다른 종목
ALIASES = {"KCC": "002380", "KT": "030200", "KT&G": "033780", "LS ELECTRIC": "010120", "SK바이오팜": "326030",
           "TKG휴켐스": "069260", "롯데칠성": "005300", "삼성화재": "000810", "한국전력": "015760", "현대차": "005380"}


def fetch(url, enc="utf-8", tries=3, referer=None, timeout=40):
    last = None
    for i in range(tries):
        try:
            h = {"User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9", "Accept": "*/*"}
            if referer:
                h["Referer"] = referer
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
                return r.read().decode(enc, errors="replace")
        except Exception as e:  # noqa
            last = e
            time.sleep(2 + 3 * i)
    raise RuntimeError("%s -> %s" % (url, last))


def js_var(html, name):
    m = re.search(r"var\s+%s\s*=\s*" % re.escape(name), html)
    if not m:
        return None
    try:
        return json.JSONDecoder().raw_decode(html, m.end())[0]
    except Exception:
        return None


def num(v):
    try:
        return float(str(v).replace(",", "").strip())
    except Exception:
        return None


def get_etf(code):
    html = fetch("https://navercomp.wisereport.co.kr/v2/ETF/index.aspx?cmp_cd=" + code, tries=2, timeout=90)
    cu = js_var(html, "CU_data")
    if not cu or not cu.get("grid_data"):
        raise RuntimeError("구성종목 없음: " + code)
    status = js_var(html, "status_data") or {}
    prod = js_var(html, "product_summary_data") or {}
    chart = js_var(html, "stock_price_relative_chart_data") or {}
    rows, asof = [], ""
    for g in cu["grid_data"]:
        w = g.get("ETF_WEIGHT")
        name = (g.get("STK_NM_KOR") or "").strip()
        if w is None or not name:
            continue  # 선물 등 비중 없는 항목
        asof = max(asof, (g.get("TRD_DT") or "")[:10])
        rows.append([name, round(float(w), 2), g.get("AGMT_STK_CNT") or 0])
    rows.sort(key=lambda r: -r[1])
    prices = []
    for ts, px in chart.get("CMP_CLS") or []:
        if px is None:
            continue
        d = dt.datetime.fromtimestamp(ts / 1000, dt.timezone.utc).strftime("%Y-%m-%d")
        prices.append([d, px])
    return {"rows": rows, "asof": asof, "status": status, "prod": prod, "prices": prices}


def kind_codes():
    out = {}
    try:
        html = fetch("https://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13", enc="euc-kr")
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S):
            td = [re.sub(r"<[^>]+>", "", x).strip() for x in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
            if len(td) >= 3 and re.fullmatch(r"[0-9A-Z]{6}", td[2]):
                out[td[0]] = td[2]
        LOG["notes"].append("KIND 종목코드 %d개" % len(out))
    except Exception as e:
        LOG["errors"].append("KIND 종목코드 실패: %s" % e)
    return out


def naver_lookup(names):
    """KIND 목록에 없는 표기는 네이버 종목 자동완성에서 이름이 정확히 같은 종목만 받아 온다."""
    import urllib.parse
    out = {}
    for n in names[:80]:
        try:
            js = json.loads(fetch("https://ac.stock.naver.com/ac?q=%s&target=stock" % urllib.parse.quote(n), tries=1, timeout=15,
                                  referer="https://m.stock.naver.com/"))
            for it in js.get("items", []):
                if it.get("name") == n and re.fullmatch(r"[0-9A-Z]{6}", it.get("code") or ""):
                    out[n] = it["code"]
                    break
        except Exception:
            pass
        time.sleep(0.2)
    if names:
        LOG["notes"].append("이름 검색으로 코드 보완 %d/%d개" % (len(out), len(names)))
    return out


def naver_changes(codes):
    out = {}
    codes = sorted(set(c for c in codes if c))
    try:
        for i in range(0, len(codes), 40):
            js = json.loads(fetch("https://polling.finance.naver.com/api/realtime/domestic/stock/" + ",".join(codes[i:i + 40]),
                                  referer="https://m.stock.naver.com/"))
            for d in js.get("datas", []):
                v = num(d.get("fluctuationsRatio"))
                if v is not None and d.get("itemCode"):
                    out[d["itemCode"]] = v
            time.sleep(0.3)
        LOG["notes"].append("종목 등락률 %d/%d개" % (len(out), len(codes)))
    except Exception as e:
        LOG["errors"].append("종목 등락률 실패(무시): %s" % e)
    return out


def naver_index(symbol):
    try:
        end = dt.datetime.utcnow() + dt.timedelta(hours=9)
        start = end - dt.timedelta(days=400)
        txt = fetch("https://api.finance.naver.com/siseJson.naver?symbol=%s&requestType=1&startTime=%s&endTime=%s&timeframe=day"
                    % (symbol, start.strftime("%Y%m%d"), end.strftime("%Y%m%d")), referer="https://finance.naver.com/")
        rows = []
        for m in re.finditer(r'\[\s*"?(\d{8})"?\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)', txt):
            d = m.group(1)
            rows.append(["%s-%s-%s" % (d[:4], d[4:6], d[6:]), float(m.group(5))])
        if not rows:
            raise RuntimeError("빈 응답")
        return rows
    except Exception as e:
        LOG["errors"].append("지수 %s 실패(무시): %s" % (symbol, e))
        return []


def etf_universe():
    """국내 주식형 ETF 전체 목록 (네이버 금융 ETF 목록: 국내 시장지수 + 국내 업종/테마)."""
    js = json.loads(fetch("https://finance.naver.com/api/sise/etfItemList.nhn", enc="euc-kr", referer="https://finance.naver.com/sise/etf.naver"))
    out = []
    for it in js["result"]["etfItemList"]:
        if it.get("etfTabCode") in (1, 2) and re.fullmatch(r"[0-9A-Z]{6}", str(it.get("itemcode") or "")):
            out.append([it["itemcode"], it.get("itemname") or ""])
    return out


def watch_pass(out, fetched):
    """관심 종목을 보유한 국내 주식형 ETF 전체를 훑어 일자별 비중을 watch_data.json 에 쌓는다."""
    from concurrent.futures import ThreadPoolExecutor
    wpath = os.path.join(HERE, "..", "watch.json")
    names = json.load(open(wpath, encoding="utf-8")) if os.path.exists(wpath) else []
    if not names:
        return
    dpath = os.path.join(out, "watch_data.json")
    prev = {}
    if os.path.exists(dpath):
        try:
            prev = json.load(open(dpath, encoding="utf-8"))
        except Exception:
            prev = {}
    try:
        uni = etf_universe()
    except Exception as e:
        uni = prev.get("universe") or []
        LOG["errors"].append("ETF 전체 목록 실패(이전 목록 사용 %d종): %s" % (len(uni), e))
    if not uni:
        return
    want = set(names)
    t0 = time.time()
    # 이번 기준일을 이미 훑은 적이 있으면 그때 못 읽은 ETF(와 새로 생긴 ETF)만 다시 읽는다
    held = (prev.get("days") or []) + ([prev["pending"]] if prev.get("pending") else [])
    known = set(u[0] for u in (prev.get("universe") or []))
    expect = max([f.get("asof") or "" for f in fetched.values()] or [""])
    base = None
    if expect:
        for d in held:  # 관심 종목 목록이 같을 때만 이어 읽는다
            if d.get("date") == expect and d.get("names") == names:
                base = d
    if base:
        redo = set(base.get("failed") or []) | set(base.get("stale") or []) | set(u[0] for u in uni if u[0] not in known)
        todo = [u for u in uni if u[0] in redo]
    else:
        todo = list(uni)

    def one(item):
        code, nm = item
        if time.time() - t0 > 1500:  # 25분 넘으면 중단
            return code, nm, None
        f = fetched.get(code)
        if not f:
            try:
                html = fetch("https://navercomp.wisereport.co.kr/v2/ETF/index.aspx?cmp_cd=" + code, tries=1, timeout=30)
                cu = js_var(html, "CU_data") or {}
                rows, asof = [], ""
                for g in cu.get("grid_data") or []:
                    n = (g.get("STK_NM_KOR") or "").strip()
                    asof = max(asof, (g.get("TRD_DT") or "")[:10])
                    if n in want and g.get("ETF_WEIGHT") is not None:
                        rows.append([n, round(float(g["ETF_WEIGHT"]), 2), g.get("AGMT_STK_CNT") or 0])
                if not cu.get("grid_data"):
                    return code, nm, "empty"
                f = {"rows": rows, "asof": asof}
            except Exception:
                return code, nm, None
        return code, nm, {"asof": f["asof"], "rows": [r for r in f["rows"] if r[0] in want]}

    with ThreadPoolExecutor(max_workers=4) as ex:
        res = list(ex.map(one, todo))
    for _ in range(2):  # 실패한 ETF만 천천히 다시
        bad = [(c, nm) for c, nm, r in res if r is None]
        if not bad or time.time() - t0 > 1500:
            break
        time.sleep(20)
        with ThreadPoolExecutor(max_workers=2) as ex:
            again = {c: (c, nm, r) for c, nm, r in ex.map(one, bad)}
        res = [again.get(c, (c, nm, r)) if r is None else (c, nm, r) for c, nm, r in res]
    failed = [c for c, _, r in res if r is None]
    ok = [(c, nm, r) for c, nm, r in res if isinstance(r, dict)]
    cnt = {}
    for _, _, r in ok:
        if r["asof"]:
            cnt[r["asof"]] = cnt.get(r["asof"], 0) + 1
    if base:
        asof = expect
    elif cnt:
        asof = max(cnt, key=lambda k: cnt[k])
    else:
        LOG["errors"].append("관심 종목: 수집된 ETF 없음")
        return
    old = base
    if not old:
        for d in held:
            if d.get("date") == asof:
                old = d
    stocks = {n: [] for n in names}
    for c, nm, r in ok:
        for n, w, sh in r["rows"]:
            stocks[n].append([c, nm, w, sh, r["asof"]])
    # 같은 기준일을 다시 수집한 경우: 이번에 읽지 않았거나 실패한 ETF는 앞선 수집 결과를 그대로 둔다
    if old:
        got = set(c for c, _, r in res if r is not None)
        old_failed = set(old.get("failed") or [])
        for n in names:
            stocks[n] += [x for x in (old.get("stocks", {}).get(n) or []) if x[0] not in got]
        if old.get("names") == names:  # 목록이 바뀐 날은 못 읽은 ETF를 그대로 미확인으로 남겨 다시 읽는다
            failed = [c for c in failed if c in old_failed or c not in known]
    for n in stocks:
        stocks[n].sort(key=lambda x: -x[2])
    live = set(u[0] for u in uni)
    failed = [c for c in failed if c in live]
    stale = [c for c, _, r in ok if r["asof"] and r["asof"] < asof]  # 아직 전일 자료인 ETF: 다음 실행에서 다시 읽는다
    day = {"date": asof, "names": names, "failed": failed, "stale": stale, "scanned": len(uni) - len(failed), "stocks": stocks}
    days = [d for d in (prev.get("days") or []) if d.get("date") != asof]
    # 80%도 못 읽은 날은 화면에 내지 않고 보관해 두었다가 다음 실행에서 이어 읽는다
    partial = bool(days) and day["scanned"] * 10 < len(uni) * 8
    if not partial:
        days.append(day)
    days.sort(key=lambda d: d["date"])
    json.dump({"asOf": days[-1]["date"], "collectedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"), "names": names,
               "universe": uni, "pending": day if partial else None, "days": days[-40:]},
              open(dpath, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    LOG["notes"].append("관심 종목: 국내 주식형 ETF %d종 중 이번 실행 %d종 확인, 기준일 누적 미확인 %d종, 기준일 %s%s, %s"
                        % (len(uni), len(ok), len(failed), asof, " (80% 미만이라 화면에는 전일 유지)" if partial else "",
                           ", ".join("%s %d곳" % (n, len(v)) for n, v in stocks.items())))


def merge_rows(old, new):
    m = {r[0]: r[1] for r in (old or [])}
    m.update({r[0]: r[1] for r in (new or [])})
    return [[k, m[k]] for k in sorted(m)]


def is_cash(name):
    return any(c in name for c in CASH)


def apply_seed(w, sw):
    """수집 시작 이전의 비중 기록(seed.json)을 한 번만 앞에 이어 붙인다."""
    if not sw or w.get("seeded") or not w.get("dates") or not sw.get("dates") or w["dates"][0] <= sw["dates"][-1]:
        return w
    n_old, n_new, first = len(sw["dates"]), len(w["dates"]), w["dates"][0]
    cur = {s[0]: s[1] for s in w["stocks"]}
    old = {s[0]: s[1] for s in sw["stocks"] if not is_cash(s[0])}
    before = {n: v[-1] for n, v in old.items() if v and v[-1]}
    at_first = {n: v[0] for n, v in cur.items() if v and v[0]}
    bridge = [[first, "편입", n, x] for n, x in at_first.items() if n not in before]
    bridge += [[first, "편출", n, x] for n, x in before.items() if n not in at_first]
    bridge.sort(key=lambda c: (c[1] != "편입", -c[3]))
    stocks = {}
    for n in list(old) + [k for k in cur if k not in old]:
        stocks[n] = list(old.get(n) or [0] * n_old) + list(cur.get(n) or [0] * n_new)
    w["stocks"] = [[n, v] for n, v in stocks.items()]
    w["dates"] = list(sw["dates"]) + w["dates"]
    w["changes"] = [c for c in w["changes"] if c[0] > first] + bridge + list(sw.get("changes") or [])
    w["seeded"] = True
    return w


def update_weights(prev, etf, asof, rows, seed):
    w = prev or {"dates": [], "changes": list(seed or []), "stocks": []}
    w.update({"name": etf["name"], "short": etf["short"], "code": etf["code"]})
    cur = {r[0]: r[1] for r in rows if not is_cash(r[0])}
    stocks = {s[0]: s[1] for s in w["stocks"]}
    dates = w["dates"]
    if dates and asof <= dates[-1]:
        if asof == dates[-1]:  # 같은 기준일 재수집: 마지막 값만 갱신
            for n, v in stocks.items():
                v[-1] = cur.get(n, 0)
            for n, x in cur.items():
                if n not in stocks:
                    stocks[n] = [0] * (len(dates) - 1) + [x]
        w["stocks"] = [[n, v] for n, v in stocks.items()]
        return w
    if dates:
        before = {n: v[-1] for n, v in stocks.items() if v and v[-1]}
        ch = [[asof, "편입", n, x] for n, x in cur.items() if n not in before]
        ch += [[asof, "편출", n, x] for n, x in before.items() if n not in cur]
        ch.sort(key=lambda c: (c[1] != "편입", -c[3]))
        w["changes"] = ch + w["changes"]
    for n, v in stocks.items():
        v.append(cur.get(n, 0))
    for n, x in cur.items():
        if n not in stocks:
            stocks[n] = [0] * len(dates) + [x]
    dates.append(asof)
    keep = 400
    if len(dates) > keep:
        cut = len(dates) - keep
        w["dates"] = dates[cut:]
        stocks = {n: v[cut:] for n, v in stocks.items() if any(v[cut:])}
    w["stocks"] = [[n, v] for n, v in stocks.items()]
    w["changes"] = w["changes"][:600]
    return w


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=".")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    cfg = json.load(open(os.path.join(HERE, "config.json"), encoding="utf-8"))
    spath = os.path.join(HERE, "seed.json")
    SEED = json.load(open(spath, encoding="utf-8")) if os.path.exists(spath) else {}
    out_path = os.path.join(a.out, "data.json")
    prev = {}
    if os.path.exists(out_path):
        try:
            prev = {r["key"]: r for r in json.load(open(out_path, encoding="utf-8"))}
        except Exception as e:
            LOG["errors"].append("이전 data.json 읽기 실패: %s" % e)

    codes = {}
    for r in prev.values():
        for e in r.get("etfs", []):
            for h in e.get("h", []):
                if h[1]:
                    codes[h[0]] = h[1]
    codes.update(kind_codes())

    fetched, failed = {}, 0
    todo = [e for m in cfg["markets"] for e in m["etfs"]]
    total = len(todo)
    for rnd in range(3):  # 실패한 ETF는 두 번 더 재시도
        left = []
        for e in todo:
            try:
                fetched[e["code"]] = get_etf(e["code"])
            except Exception as ex:
                left.append(e)
                if rnd == 2:
                    LOG["errors"].append("%s 수집 실패: %s" % (e["short"], ex))
            time.sleep(0.8)
        todo = left
        if not todo:
            break
        time.sleep(15)
    failed = len(todo)
    if failed * 2 > total:
        LOG["ok"] = False
        return finish(a.out, 1)

    codes.update(ALIASES)
    missing = sorted({r[0] for f in fetched.values() for r in f["rows"] if r[0] not in codes and not is_cash(r[0])})
    codes.update(naver_lookup(missing))
    still = [n for n in missing if n not in codes]
    if still:
        LOG["notes"].append("코드 없음: " + ", ".join(still[:30]))
    held = set()
    for f in fetched.values():
        for r in f["rows"]:
            c = codes.get(r[0])
            if c:
                held.add(c)
    chg = naver_changes(held)

    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    result = []
    for m in cfg["markets"]:
        p = prev.get(m["key"], {})
        p_etf = {e["code"]: e for e in p.get("etfs", [])}
        p_w = {w["code"]: w for w in p.get("weights", [])}
        p_px = {x["code"]: x for x in p.get("prices", [])}
        etfs, weights, prices = [], [], []
        for e in m["etfs"]:
            f = fetched.get(e["code"])
            if not f:
                if e["code"] in p_etf:
                    etfs.append(p_etf[e["code"]])
                if e["code"] in p_w:
                    weights.append(p_w[e["code"]])
                if e["code"] in p_px:
                    prices.append(p_px[e["code"]])
                continue
            st = f["status"]
            rows = merge_rows((p_px.get(e["code"]) or {}).get("rows"), f["prices"])
            w1 = None
            if len(rows) >= 6 and rows[-6][1]:
                w1 = round((rows[-1][1] / rows[-6][1] - 1) * 100, 2)
            h = []
            for name, wgt, sh in f["rows"]:
                c = "" if is_cash(name) else codes.get(name, "")
                h.append([name, c, wgt, sh, None if is_cash(name) else chg.get(c, 0)])
            # 전 영업일 구성(좌수·비중): 기준일이 바뀔 때 직전 구성을 넘겨 둔다
            pe, sd = p_etf.get(e["code"]) or {}, SEED.get(e["code"]) or {}
            if pe.get("asOf") and pe["asOf"] < f["asof"]:
                prev_h = {"date": pe["asOf"], "h": [[x[0], x[2], x[3]] for x in pe.get("h", [])]}
            elif pe.get("prev") and pe.get("asOf") == f["asof"]:
                prev_h = pe["prev"]
            else:
                prev_h = None
            if (not prev_h or prev_h["date"] < (sd.get("asOf") or "")) and sd.get("asOf") and sd["asOf"] < f["asof"]:
                prev_h = {"date": sd["asOf"], "h": sd["h"]}
            etfs.append({"code": e["code"], "name": e["name"], "short": e["short"], "issuer": e["issuer"], "prev": prev_h,
                         "listed": (f["prod"].get("LIST_DT") or "").replace("-", "") or (p_etf.get(e["code"]) or {}).get("listed", ""),
                         "cap": int(num(st.get("MKT_VAL")) or 0), "nav": "", "asOf": f["asof"],
                         "day": num(st.get("ADJ_CHG")), "w1": w1, "m1": num(st.get("ERN1")), "m3": num(st.get("ERN3")),
                         "total": len(h), "h": h})
            weights.append(apply_seed(update_weights(p_w.get(e["code"]), e, f["asof"], f["rows"], cfg.get("seedChanges", {}).get(e["code"])),
                                      (SEED.get(e["code"]) or {}).get("weights")))
            prices.append({"name": e["name"], "short": e["short"], "code": e["code"], "rows": rows})
        idx_prev = (p_px.get(m["index"]) or {}).get("rows")
        idx = merge_rows(idx_prev, naver_index(m["index"]))
        if idx:
            first = min([x["rows"][0][0] for x in prices if x["rows"]] or ["0000"])
            last = max([x["rows"][-1][0] for x in prices if x["rows"]] or ["9999"])  # 장중 미확정 지수 제외
            prices.append({"name": m["indexName"], "short": m["indexName"], "code": m["index"],
                           "rows": [r for r in idx if first <= r[0] <= last]})
        agg = {}
        for e in etfs:
            for hh in e["h"]:
                if is_cash(hh[0]):
                    continue
                k = hh[1] or hh[0]
                x = agg.setdefault(k, [hh[0], hh[1], 0, 0.0, hh[4] or 0])
                x[2] += 1
                x[3] += hh[2]
        common = [[x[0], x[1], x[2], round(x[3] / x[2], 2), x[4]] for x in agg.values()]
        common.sort(key=lambda c: (-c[2], -c[3]))
        asof = max([e.get("asOf") or "" for e in etfs] + [w["dates"][-1] for w in weights if w["dates"]] or [""])
        since = min([w["dates"][0] for w in weights if w["dates"]] or [asof])
        result.append({"key": m["key"], "type": m["type"], "asOf": asof, "collectedAt": now, "tracked": len(etfs), "since": since,
                       "etfs": etfs, "common": common, "prices": prices, "weights": weights})

    if not all(r["etfs"] for r in result):
        LOG["ok"] = False
        LOG["errors"].append("ETF 목록이 비어 저장하지 않음")
        return finish(a.out, 1)
    tmp = out_path + ".tmp"
    json.dump(result, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, out_path)
    LOG["ok"] = True
    LOG["asOf"] = {r["key"]: r["asOf"] for r in result}
    LOG["etfs"] = {e["short"]: [e.get("asOf"), e["total"]] for r in result for e in r["etfs"]}
    try:
        watch_pass(a.out, fetched)
    except Exception as ex:
        LOG["errors"].append("관심 종목 수집 실패: %s" % ex)
    return finish(a.out, 0)


def finish(out, code):
    LOG["ranAt"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    json.dump(LOG, open(os.path.join(out, "status.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(LOG, ensure_ascii=False, indent=1))
    return code


if __name__ == "__main__":
    sys.exit(main())
