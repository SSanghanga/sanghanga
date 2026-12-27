#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""차트 판독실 시세 수집기 (표준 라이브러리만 사용).

수집원
- 종목 목록·업종: KRX KIND 상장법인목록 (코스피·코스닥)
- ETF 목록: 네이버 금융 ETF 목록
- 일봉(수정주가)·지수: 네이버 금융 siseJson

출력 (--out 폴더)
- d/<종목코드>.json : 종목별 일봉 약 3년치
- list.json         : 검색용 종목 목록 + 종목별 요약(평균선 위치 유형, 상대강도 순위 등)
- market.json       : 지수 일봉, 시장 폭(B20·B60·B200) 추이, 업종별 요약
"""
import argparse, concurrent.futures as cf, datetime as dt, json, os, re, sys, time, urllib.request

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
YEARS = 3.2
LOG = {"errors": [], "notes": []}


def fetch(url, enc="utf-8", tries=3, referer=None, timeout=30):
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
            time.sleep(1.5 + 2.5 * i)
    raise RuntimeError("%s -> %s" % (url, last))


def kind_list(market):
    """market: stockMkt(코스피) / kosdaqMkt(코스닥). 반환 {코드: [회사명, 업종]}"""
    out = {}
    html = fetch("https://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13&marketType=" + market,
                 enc="euc-kr", timeout=60)
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S):
        td = [re.sub(r"<[^>]+>", "", x).strip() for x in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
        code = next((x for x in td[1:4] if re.fullmatch(r"[0-9A-Z]{6}", x)), None)
        if not code:
            continue
        i = td.index(code)
        out[code] = [td[0], td[i + 1] if len(td) > i + 1 else ""]
    return out


def etf_list():
    js = json.loads(fetch("https://finance.naver.com/api/sise/etfItemList.nhn", enc="euc-kr",
                          referer="https://finance.naver.com/sise/etf.naver"))
    out = {}
    for it in js["result"]["etfItemList"]:
        code = str(it.get("itemcode") or "")
        if re.fullmatch(r"[0-9A-Z]{6}", code):
            out[code] = [it.get("itemname") or "", "ETF"]
    return out


ROW = re.compile(r'\[\s*"?(\d{8})"?\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)')


def daily(symbol, start, end):
    txt = fetch("https://api.finance.naver.com/siseJson.naver?symbol=%s&requestType=1&startTime=%s&endTime=%s&timeframe=day"
                % (symbol, start, end), referer="https://finance.naver.com/")
    t, o, h, l, c, v = [], [], [], [], [], []
    for m in ROW.finditer(txt):
        cl = float(m.group(5))
        if cl <= 0:
            continue
        op, hi, lo = float(m.group(2)), float(m.group(3)), float(m.group(4))
        if op <= 0 or hi <= 0 or lo <= 0:  # 거래정지일: 시가·고가·저가가 0으로 온다
            op = hi = lo = cl
        t.append(int(m.group(1)))
        o.append(op); h.append(hi); l.append(lo); c.append(cl); v.append(float(m.group(6)))
    return {"t": t, "o": o, "h": h, "l": l, "c": c, "v": v}


def clean(a):
    return [int(x) if float(x).is_integer() else round(x, 2) for x in a]


def sma_last(c, n, back=0):
    end = len(c) - back
    if end < n:
        return None
    return sum(c[end - n:end]) / n


def ret(c, n):
    if len(c) <= n or c[-1 - n] <= 0:
        return None
    return c[-1] / c[-1 - n] - 1


def _rma(a, n):
    """와일더식 평균(사이트 ind.js의 rma와 같은 계산)."""
    out, prev, sm, cnt = [None] * len(a), None, 0.0, 0
    for i, x in enumerate(a):
        if x is None:
            continue
        if prev is None:
            sm += x
            cnt += 1
            if cnt == n:
                prev = sm / n
                out[i] = prev
        else:
            prev = (prev * (n - 1) + x) / n
            out[i] = prev
    return out


def mj_pattern(c, h, l, v, t, ix):
    """명재종목: 크게 빠진 뒤 바닥에서 변동성이 말라붙은 채 횡보하는데 지수보다는 강한 자리.

    두 책의 지표로 정의한다(계산식은 사이트 ind.js와 같다).
    - 볼린저 밴드폭(20일·2배)이 최근 120일 가운데 하위 25%  … 지표로 판단한다 12장(수축 기준은 사이트 값)
    - 볼린저밴드가 켈트너 채널(20일·ATR 2배) 안            … 13장 동시 수축
    - ADX(14) 25 이하                                      … 6장 박스권(20 아래, 관례 20~25)
    - 20일 수익률이 소속 지수보다 높음                      … 21장 · 차트로 결정한다 12장 상대강도
    - 1년 고점 대비 -30% 이하(바닥권), 최근 20일 중 18일 이상 거래
    반환 [점수, 밴드폭 백분위%, ADX, RSI, 20일 지수 대비%p, 60일 지수 대비%p, 20일 고가까지%, 1년 고점 대비%, 20일 종가 폭%, 저점 지킴 0·1]
    """
    n = len(c)
    if n < 160 or not ix:
        return None
    if sum(1 for x in v[-20:] if x > 0) < 18:
        return None
    dd = c[-1] / max(h[-252:]) - 1
    if dd > -0.30:
        return None

    def ex(k):
        if n <= k:
            return None
        a, b = ix.get(t[-1]), ix.get(t[-1 - k])
        if not a or not b or c[-1 - k] <= 0:
            return None
        return (c[-1] / c[-1 - k] - 1) - (a / b - 1)
    e20, e60 = ex(20), ex(60)
    if e20 is None or e20 <= 0:
        return None
    # 볼린저 밴드폭과 120일 내 백분위
    bw = []
    for i in range(n - 120, n):
        w = c[i - 19:i + 1]
        m = sum(w) / 20
        sd = (sum((x - m) ** 2 for x in w) / 20) ** 0.5
        bw.append((4 * sd / m, m, sd))
    cur, m20, sd20 = bw[-1]
    bwq = sum(1 for x in bw if x[0] <= cur) / 120.0
    if bwq > 0.25:
        return None
    # 와일더 지표는 최근 300봉으로 계산(값이 충분히 수렴한다)
    k0 = max(0, n - 300)
    C, H, Lo = c[k0:], h[k0:], l[k0:]
    m_ = len(C)
    tr, pdm, mdm = [None], [None], [None]
    for i in range(1, m_):
        tr.append(max(H[i] - Lo[i], abs(H[i] - C[i - 1]), abs(Lo[i] - C[i - 1])))
        u, d = H[i] - H[i - 1], Lo[i - 1] - Lo[i]
        pdm.append(u if (u > d and u > 0) else 0.0)
        mdm.append(d if (d > u and d > 0) else 0.0)
    a14, p14, q14 = _rma(tr, 14), _rma(pdm, 14), _rma(mdm, 14)
    dx = []
    for i in range(m_):
        if not a14[i]:
            dx.append(None)
            continue
        P, Q = 100 * p14[i] / a14[i], 100 * q14[i] / a14[i]
        dx.append(0.0 if P + Q == 0 else 100 * abs(P - Q) / (P + Q))
    adx = _rma(dx, 14)[-1]
    if adx is None or adx > 25:
        return None
    # 켈트너(20일 지수평균 ± 2×ATR20) 안에 볼린저가 들어왔는가
    atr20 = _rma(tr, 20)[-1]
    kk, e = 2.0 / 21, sum(C[:20]) / 20
    for x in C[20:]:
        e = x * kk + e * (1 - kk)
    if atr20 is None or not (m20 + 2 * sd20 < e + 2 * atr20 and m20 - 2 * sd20 > e - 2 * atr20):
        return None
    # RSI(14)
    up, dn = [None], [None]
    for i in range(1, m_):
        x = C[i] - C[i - 1]
        up.append(max(x, 0.0))
        dn.append(max(-x, 0.0))
    au, ad = _rma(up, 14)[-1], _rma(dn, 14)[-1]
    rsi = 100.0 if not ad else 100 - 100 / (1 + au / ad)
    # 상대강도선(종목 ÷ 지수)이 60일 고점의 5% 안인가
    rs = [c[i] / ix[t[i]] for i in range(n - 60, n) if ix.get(t[i])]
    rs_near = bool(rs) and rs[-1] >= max(rs) * 0.95
    lows = l[-60:]
    hold = 1 if (len(lows) - 1 - lows.index(min(lows))) >= 10 else 0   # 60일 최저가가 10거래일보다 전에 나왔다
    trig = max(h[-21:-1]) / c[-1] - 1                                  # 돈치안: 오늘을 뺀 직전 20일 최고가까지
    w = c[-20:]
    rng = max(w) / min(w) - 1
    score = 30 * (0.25 - bwq) / 0.25 + 20 * max(0.0, min(1.0, (25 - adx) / 10.0))
    score += 20 * min(1.0, e20 / 0.15) + (10 if (e60 or 0) > 0 else 0) + (10 if rs_near else 0) + 10 * hold
    return [round(score), round(bwq * 100), round(adx, 1), round(rsi, 1), round(e20 * 100, 1),
            None if e60 is None else round(e60 * 100, 1), round(trig * 100, 1), round(dd * 100, 1), round(rng * 100, 1), hold]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    os.makedirs(os.path.join(a.out, "d"), exist_ok=True)
    now = dt.datetime.utcnow() + dt.timedelta(hours=9)
    # 정규장 마감(15:30) 전에는 오늘 봉이 미완성이다. 두 책 모두 완성 종가로만 판정하므로 어제까지만 받는다.
    if now.hour * 60 + now.minute < 15 * 60 + 40:
        end = (now - dt.timedelta(days=1)).strftime("%Y%m%d")
    else:
        end = now.strftime("%Y%m%d")
    start = (now - dt.timedelta(days=int(365 * YEARS))).strftime("%Y%m%d")

    uni = {}  # code -> [name, market, sector]
    for mk, label in (("stockMkt", "KOSPI"), ("kosdaqMkt", "KOSDAQ")):
        try:
            for code, (name, sec) in kind_list(mk).items():
                uni[code] = [name, label, sec]
        except Exception as e:
            LOG["errors"].append("KIND %s 실패: %s" % (label, e))
    n_stock = len(uni)
    try:
        for code, (name, sec) in etf_list().items():
            uni.setdefault(code, [name, "ETF", "ETF"])
    except Exception as e:
        LOG["errors"].append("ETF 목록 실패: %s" % e)
    LOG["notes"].append("종목 %d개, ETF %d개" % (n_stock, len(uni) - n_stock))
    if n_stock < 1500:
        # 목록을 못 받았으면 이전 목록으로 이어 간다
        try:
            old = json.load(open(os.path.join(a.out, "list.json"), encoding="utf-8"))
            for r in old["rows"]:
                uni.setdefault(r[0], [r[1], r[2], r[3]])
            LOG["notes"].append("이전 목록으로 보충: %d개" % len(uni))
        except Exception:
            pass
    if not uni:
        print(json.dumps(LOG, ensure_ascii=False))
        sys.exit(1)

    index = {}
    for sym in ("KOSPI", "KOSDAQ"):
        try:
            index[sym] = daily(sym, start, end)
        except Exception as e:
            LOG["errors"].append("지수 %s 실패: %s" % (sym, e))
    ref_days = index.get("KOSPI", {}).get("t") or []
    last_day = ref_days[-1] if ref_days else None

    codes = sorted(uni)
    if a.limit:
        codes = codes[:a.limit]
    data, fail = {}, 0

    def one(code):
        try:
            return code, daily(code, start, end)
        except Exception as e:
            return code, e

    with cf.ThreadPoolExecutor(max_workers=8) as ex:
        for code, r in ex.map(one, codes):
            if isinstance(r, Exception) or not r["t"]:
                fail += 1
                continue
            data[code] = r
    LOG["notes"].append("일봉 수집 %d개, 실패 %d개" % (len(data), fail))
    if len(data) < len(codes) * 0.6:
        LOG["errors"].append("수집 성공률이 낮아 이번 회차는 저장하지 않음")
        print(json.dumps(LOG, ensure_ascii=False))
        sys.exit(1)

    for code, r in data.items():
        name, mk, sec = uni[code]
        body = {"code": code, "name": name, "market": mk, "sector": sec, "t": r["t"]}
        for k in "ohlcv":
            body[k] = clean(r[k])
        with open(os.path.join(a.out, "d", code + ".json"), "w", encoding="utf-8") as f:
            json.dump(body, f, ensure_ascii=False, separators=(",", ":"))
    # 상장폐지 등으로 목록에서 빠진 종목 파일 정리
    for fn in os.listdir(os.path.join(a.out, "d")):
        if fn[:-5] not in data:
            os.remove(os.path.join(a.out, "d", fn))

    # ── 종목별 요약 ──────────────────────────────────────────────
    rows, live = [], {}
    for code, r in data.items():
        c, v, t = r["c"], r["v"], r["t"]
        name, mk, sec = uni[code]
        cur = last_day is None or t[-1] == last_day      # 최신 거래일 자료가 있는 종목만 시장 통계에 넣는다
        m20, m60, m200 = sma_last(c, 20), sma_last(c, 60), sma_last(c, 200)
        chg = (c[-1] / c[-2] - 1) if len(c) > 1 and c[-2] > 0 else None
        val20 = sum(x * y for x, y in zip(c[-20:], v[-20:])) / max(1, len(c[-20:]))  # 20일 평균 거래대금
        typ = None
        if m20 and m60 and m200:
            typ = "".join("1" if c[-1] >= m else "0" for m in (m20, m60, m200))
        rr = {n: ret(c, n) for n in (20, 60, 120, 252)}
        live[code] = {"cur": cur, "mk": mk, "sec": sec, "typ": typ, "ret": rr, "val20": val20}
        rows.append([code, name, mk, sec, c[-1], None if chg is None else round(chg * 100, 2), t[-1], typ,
                     round(val20 / 1e8, 1)])

    # 상대강도 순위(백분위): 같은 시장 보통주 가운데 기간 수익률 순위
    def pct_rank(key, pool):
        vals = sorted(live[k]["ret"][key] for k in pool if live[k]["ret"][key] is not None)
        out = {}
        if not vals:
            return out
        import bisect
        for k in pool:
            x = live[k]["ret"][key]
            if x is not None:
                out[k] = round(100.0 * bisect.bisect_right(vals, x) / len(vals), 1)
        return out

    rs = {}
    for mk in ("KOSPI", "KOSDAQ"):
        pool = [k for k in live if live[k]["mk"] == mk and live[k]["cur"]]
        for key in (20, 60, 120, 252):
            for k, p in pct_rank(key, pool).items():
                rs.setdefault(k, {})[key] = p
    for r in rows:
        x = rs.get(r[0], {})
        r.append([x.get(20), x.get(60), x.get(120), x.get(252)])
        rr = live[r[0]]["ret"]
        r.append([None if rr[n] is None else round(rr[n] * 100, 1) for n in (20, 60, 120, 252)])
    # 명재종목 판정(최신 거래일 자료가 있는 종목만)
    imap = {sym: dict(zip(r["t"], r["c"])) for sym, r in index.items()}
    n_mj = 0
    for r in rows:
        d, x = data[r[0]], live[r[0]]
        m = mj_pattern(d["c"], d["h"], d["l"], d["v"], d["t"], imap.get("KOSDAQ" if x["mk"] == "KOSDAQ" else "KOSPI")) if x["cur"] else None
        n_mj += 1 if m else 0
        r.append(m)
    LOG["notes"].append("명재종목 %d개" % n_mj)
    rows.sort(key=lambda r: -(r[8] or 0))

    with open(os.path.join(a.out, "list.json"), "w", encoding="utf-8") as f:
        json.dump({"asof": last_day, "updated": now.strftime("%Y-%m-%d %H:%M"),
                   "cols": ["code", "name", "market", "sector", "close", "chg", "last", "type", "val20", "rs", "ret", "mj"],
                   "rows": rows}, f, ensure_ascii=False, separators=(",", ":"))

    # ── 시장 폭(B20·B60·B200) 추이: 최근 260거래일 ───────────────
    market = {"asof": last_day, "updated": now.strftime("%Y-%m-%d %H:%M"), "index": {}, "breadth": {}, "sectors": {}}
    for sym, r in index.items():
        market["index"][sym] = {k: (r[k] if k == "t" else clean(r[k])) for k in ("t", "o", "h", "l", "c", "v")}
    days = ref_days[-260:]
    pos = {d: i for i, d in enumerate(days)}
    for mk in ("KOSPI", "KOSDAQ"):
        above = {n: [0] * len(days) for n in (20, 60, 200)}
        total = {n: [0] * len(days) for n in (20, 60, 200)}
        adv, dec, nh, nl = [0] * len(days), [0] * len(days), [0] * len(days), [0] * len(days)
        for code, r in data.items():
            if uni[code][1] != mk:
                continue
            c, t, hh, ll = r["c"], r["t"], r["h"], r["l"]
            pre = [0.0]
            for x in c:
                pre.append(pre[-1] + x)
            for i in range(len(c)):
                j = pos.get(t[i])
                if j is None:
                    continue
                for n in (20, 60, 200):
                    if i + 1 >= n:
                        total[n][j] += 1
                        if c[i] >= (pre[i + 1] - pre[i + 1 - n]) / n:
                            above[n][j] += 1
                if i > 0:
                    if c[i] > c[i - 1]:
                        adv[j] += 1
                    elif c[i] < c[i - 1]:
                        dec[j] += 1
                if i >= 250:
                    if hh[i] >= max(hh[i - 250:i + 1]):
                        nh[j] += 1
                    if ll[i] <= min(ll[i - 250:i + 1]):
                        nl[j] += 1
        market["breadth"][mk] = {
            "t": days,
            "b20": [round(100.0 * x / y, 1) if y else None for x, y in zip(above[20], total[20])],
            "b60": [round(100.0 * x / y, 1) if y else None for x, y in zip(above[60], total[60])],
            "b200": [round(100.0 * x / y, 1) if y else None for x, y in zip(above[200], total[200])],
            "n": total[20], "adv": adv, "dec": dec, "nh": nh, "nl": nl,
        }
    # 업종별 요약: 구성 종목 수, 20일선 위 비율, 60일 수익률 중앙값
    by = {}
    for code, x in live.items():
        if x["mk"] in ("KOSPI", "KOSDAQ") and x["cur"] and x["sec"]:
            by.setdefault(x["sec"], []).append(code)
    for sec, ks in by.items():
        if len(ks) < 5:
            continue
        a20 = [k for k in ks if live[k]["typ"] and live[k]["typ"][0] == "1"]
        typed = [k for k in ks if live[k]["typ"]]

        def med(n):
            vals = sorted(live[k]["ret"][n] for k in ks if live[k]["ret"][n] is not None)
            return round(100 * vals[len(vals) // 2], 1) if vals else None
        market["sectors"][sec] = {"n": len(ks), "b20": round(100.0 * len(a20) / len(typed), 1) if typed else None,
                                  "r20": med(20), "r60": med(60), "r120": med(120)}
    market["log"] = LOG
    with open(os.path.join(a.out, "market.json"), "w", encoding="utf-8") as f:
        json.dump(market, f, ensure_ascii=False, separators=(",", ":"))
    print(json.dumps(LOG, ensure_ascii=False))


if __name__ == "__main__":
    main()
