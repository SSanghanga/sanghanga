/* 두 책의 기준을 일봉 자료에 적용하는 판독 엔진.
   B1 = 『지표로 판단한다』, B2 = 『차트로 결정한다』. 모든 판정은 완성된 일봉(종가) 기준이다. */
(function (root) {
  "use strict";
  var I = root.IND;

  function won(x) { return x == null || isNaN(x) ? "-" : Math.round(x).toLocaleString("ko-KR") + "원"; }
  function num(x, d) { return x == null || isNaN(x) ? "-" : x.toFixed(d == null ? 1 : d); }
  function pct(x, d) { return x == null || isNaN(x) ? "-" : (x > 0 ? "+" : "") + x.toFixed(d == null ? 1 : d) + "%"; }
  function pp(x) { return x == null || isNaN(x) ? "-" : (x > 0 ? "+" : "") + x.toFixed(1) + "%p"; }
  function dstr(t) { var s = String(t); return s.slice(4, 6) + "/" + s.slice(6, 8); }
  function ck(label, pass, value, note) { return { label: label, pass: pass, value: value || "", note: note || "" }; }
  function ret(c, i, n) { return i - n < 0 || !c[i - n] ? null : (c[i] / c[i - n] - 1) * 100; }
  function slope(a, i, n) { return a[i] == null || i - n < 0 || a[i - n] == null ? null : (a[i] / a[i - n] - 1) * 100; }
  function lastOf(arr, pred) { for (var k = arr.length - 1; k >= 0; k--) if (pred(arr[k])) return arr[k]; return null; }

  var TYPES = {
    "111": { code: "A", name: "A유형", desc: "20·60·200일선 모두 위" },
    "011": { code: "B", name: "B유형", desc: "20일선 아래, 60·200일선 위" },
    "101": { code: "C", name: "C유형", desc: "20일선 위, 60일선 아래, 200일선 위" },
    "001": { code: "D", name: "D유형", desc: "20·60일선 아래, 200일선 위" },
    "110": { code: "E", name: "E유형", desc: "20·60일선 위, 200일선 아래" },
    "000": { code: "F", name: "F유형", desc: "20·60·200일선 모두 아래" },
    "100": { code: "관찰", name: "관심종목으로 관찰해야 한다", desc: "20일선 위, 60·200일선 아래" },
    "010": { code: "비관심", name: "관심 가질 필요가 없다", desc: "20일선 아래, 60일선 위, 200일선 아래" }
  };
  function typeKey(c, m20, m60, m200) {
    if (m20 == null || m60 == null || m200 == null) return null;
    return (c >= m20 ? "1" : "0") + (c >= m60 ? "1" : "0") + (c >= m200 ? "1" : "0");
  }

  function analyze(d, ctx) {
    ctx = ctx || {};
    var o = d.o, h = d.h, l = d.l, c = d.c, v = d.v, t = d.t, n = c.length, i = n - 1;
    var R = { n: n, date: t[i], close: c[i], ok: n >= 30 };
    if (n < 30) { R.msg = "상장 후 거래일이 30일 미만이라 판독할 수 없습니다."; return R; }

    // ── 지표 ─────────────────────────────────────────
    var ma5 = I.sma(c, 5), ma20 = I.sma(c, 20), ma60 = I.sma(c, 60), ma120 = I.sma(c, 120), ma200 = I.sma(c, 200);
    var vma20 = I.sma(v, 20), rsi = I.rsi(c, 14), macd = I.macd(c, 12, 26, 9), st = I.stoch(h, l, c, 14, 3, 3);
    var bb = I.bb(c, 20, 2), atr = I.atr(h, l, c, 14), dmi = I.dmi(h, l, c, 14), ichi = I.ichimoku(h, l, c);
    var kel = I.keltner(h, l, c, 20, 2), don = I.donchian(h, l, 20), chand = I.chandelier(h, l, c, 22, 3), sar = I.psar(h, l, 0.02, 0.2);
    var obv = I.obv(c, v), adl = I.adl(h, l, c, v), cmf = I.cmf(h, l, c, v, 20), mfi = I.mfi(h, l, c, v, 14);
    var roc = I.roc(c, 20), cci = I.cci(h, l, c, 20), clv = I.clv(h, l, c), rv20 = I.relvol(v, 20), rv5 = I.relvol(v, 5);
    var pvMajor = I.pivots(h, l, 5).filter(function (p) { return p.confirmedAt <= i; });
    var pvMinor = I.pivots(h, l, 2).filter(function (p) { return p.confirmedAt <= i; });
    var zz = I.zigzag(pvMajor), zzm = I.zigzag(pvMinor);
    R.ind = { ma5: ma5, ma20: ma20, ma60: ma60, ma120: ma120, ma200: ma200, vma20: vma20, rsi: rsi, macd: macd, stoch: st, bb: bb, atr: atr,
      dmi: dmi, ichi: ichi, kel: kel, don: don, chand: chand, sar: sar, obv: obv, adl: adl, cmf: cmf, mfi: mfi, roc: roc, cci: cci, clv: clv, rv20: rv20 };
    R.pivots = { major: zz, minor: zzm };

    var C = c[i], A = atr[i] || (h[i] - l[i]);
    var bull = c[i] > o[i];
    var gap20 = ma20[i] ? (C / ma20[i] - 1) * 100 : null;
    var s20 = slope(ma20, i, 5), s60 = slope(ma60, i, 10), s200 = slope(ma200, i, 20);
    var val20 = 0, cnt = 0; for (var k = Math.max(0, i - 19); k <= i; k++) { val20 += c[k] * v[k]; cnt++; } val20 = val20 / cnt / 1e8;

    // ── 저자 유형(B2 13장) ───────────────────────────
    var tk = typeKey(C, ma20[i], ma60[i], ma200[i]), typ = { key: tk };
    if (!tk) { typ.code = "판정 불가"; typ.name = "자료 부족으로 판정 불가"; typ.desc = "200거래일 종가가 쌓이지 않아 200일선을 계산할 수 없습니다."; }
    else {
      typ.code = TYPES[tk].code; typ.name = TYPES[tk].name; typ.desc = TYPES[tk].desc;
      var days = 1, j = i - 1;
      while (j >= 0 && typeKey(c[j], ma20[j], ma60[j], ma200[j]) === tk) { days++; j--; }
      typ.days = days;
      var pk = j >= 0 ? typeKey(c[j], ma20[j], ma60[j], ma200[j]) : null;
      typ.prev = pk ? TYPES[pk].code : null; typ.since = t[j + 1];
      typ.bits = [C >= ma20[i], C >= ma60[i], C >= ma200[i]];
    }
    typ.align = ma20[i] != null && ma60[i] != null && ma200[i] != null ?
      (ma20[i] > ma60[i] && ma60[i] > ma200[i] ? "정배열(20>60>200)" : ma20[i] < ma60[i] && ma60[i] < ma200[i] ? "역배열(200>60>20)" : "혼합 배열") : "-";
    R.type = typ;

    // ── 고점·저점 구조와 추세 상태 ───────────────────
    var lows = zz.filter(function (p) { return p.type === "L"; }), highs = zz.filter(function (p) { return p.type === "H"; });
    var L1 = lows[lows.length - 1], L0 = lows[lows.length - 2], H1 = highs[highs.length - 1], H0 = highs[highs.length - 2];
    var hl = L1 && L0 ? L1.price > L0.price : null, hh = H1 && H0 ? (H1.price > H0.price || C > H1.price) : null;
    var ll = L1 && L0 ? (L1.price < L0.price || C < L1.price) : null, lh = H1 && H0 ? H1.price < H0.price : null;
    var structure = hl && hh ? "up" : ll && lh ? "down" : "mixed";
    if (L1 && C < L1.price && structure === "up") structure = "mixed";
    var adx = dmi.adx[i], flat = s20 != null && Math.abs(s20) < 1.2 && s60 != null && Math.abs(s60) < 2.5;
    var hi40 = -Infinity, lo40 = Infinity; for (k = Math.max(0, i - 40); k < i; k++) { if (h[k] > hi40) hi40 = h[k]; if (l[k] < lo40) lo40 = l[k]; }
    var boxW = (hi40 - lo40) / ((hi40 + lo40) / 2) * 100;
    var state;
    if (adx != null && adx < 20 && flat && C <= hi40 && C >= lo40) state = "side";
    else if (ma60[i] != null && C >= ma60[i] && (s60 >= 0 || structure === "up") && structure !== "down") state = "up";
    else if (ma60[i] != null && C < ma60[i] && (s60 < 0 || structure === "down") && structure !== "up") state = "down";
    else state = "mixed";
    var stateName = { up: "상승 추세", down: "하락 추세", side: "박스권 횡보", mixed: "방향 혼조(전환 시도 또는 불명확)" }[state];
    R.trend = { state: state, name: stateName, structure: structure, hl: hl, hh: hh, L1: L1, L0: L0, H1: H1, H0: H0, s20: s20, s60: s60, s200: s200, adx: adx };

    // ── 가격 기준선 ──────────────────────────────────
    var mLow = lastOf(zzm, function (p) { return p.type === "L"; }), mHigh = lastOf(zzm, function (p) { return p.type === "H"; });
    var hi20p = don.up[i], lo20p = don.lo[i];
    var hi60p = -Infinity; for (k = Math.max(0, i - 60); k < i; k++) if (h[k] > hi60p) hi60p = h[k];
    var hi252 = -Infinity; for (k = Math.max(0, i - 251); k <= i; k++) if (h[k] > hi252) hi252 = h[k];
    // 기준일 누적 평균단가의 기준일: 가장 최근 확정된 주요 스윙 저점(상승 출발점). 없으면 120일 최저가 날.
    var anchor = L1 ? L1.i : 0;
    if (!L1) { var mn = Infinity; for (k = Math.max(0, i - 120); k <= i; k++) if (l[k] < mn) { mn = l[k]; anchor = k; } }
    var av = I.avwap(h, l, c, v, anchor);
    R.ind.avwap = av; R.anchor = anchor;
    var vpFrom = Math.max(0, i - 119), vp = I.volProfile(h, l, v, vpFrom, i, 24);
    R.vp = vp;

    // ── 최근 사건 탐지 ───────────────────────────────
    // 20일 신고가 종가 돌파가 최근 5봉 안에 있었는가
    var bo = null;
    for (k = i; k >= Math.max(21, i - 4); k--) {
      if (don.up[k] != null && c[k] > don.up[k] && !(c[k - 1] > don.up[k - 1])) { bo = { i: k, level: don.up[k], rv: rv20[k], clv: clv[k], hi60: false }; break; }
    }
    if (bo) { var m60 = -Infinity; for (k = Math.max(0, bo.i - 60); k < bo.i; k++) if (h[k] > m60) m60 = h[k]; bo.hi60 = c[bo.i] > m60; bo.held = C >= bo.level; }
    // 최근 60봉의 돌파 실패 횟수: 20일 고가를 종가로 넘은 뒤 5봉 안에 그 선 아래로 종가 복귀
    var fails = 0;
    for (k = Math.max(21, i - 60); k <= i - 1; k++) {
      if (don.up[k] != null && c[k] > don.up[k] && !(c[k - 1] > don.up[k - 1])) {
        for (var q = k + 1; q <= Math.min(i, k + 5); q++) if (c[q] < don.up[k]) { fails++; break; }
      }
    }
    // 밴드 수축: 돌파(또는 오늘) 직전 10봉의 최소 밴드폭이 최근 120봉 하위 25% 안인가
    var ref = bo ? bo.i : i, bws = [];
    for (k = Math.max(0, ref - 120); k <= ref; k++) if (bb.bw[k] != null) bws.push(bb.bw[k]);
    var sorted = bws.slice().sort(function (a, b) { return a - b; }), q25 = sorted[Math.floor(sorted.length * 0.25)];
    var minBw = Infinity; for (k = Math.max(0, ref - 10); k < ref; k++) if (bb.bw[k] != null && bb.bw[k] < minBw) minBw = bb.bw[k];
    var squeezed = q25 != null && minBw <= q25;
    var bwRank = sorted.length ? sorted.filter(function (x) { return x <= bb.bw[i]; }).length / sorted.length * 100 : null;
    var kSqueeze = bb.up[i] != null && kel.up[i] != null && bb.up[i] < kel.up[i] && bb.lo[i] > kel.lo[i];
    // 눌림: 최근 20봉 최고 종가 이후 흐름
    var pk = i, pkv = -Infinity; for (k = Math.max(0, i - 20); k <= i; k++) if (h[k] >= pkv) { pkv = h[k]; pk = k; }
    var sincePeak = i - pk, draw = (C / pkv - 1) * 100, downStreak = 0;
    for (k = i; k > 0 && c[k] < c[k - 1]; k--) downStreak++;
    var maxDownStreak = 0, cur = 0; for (k = pk + 1; k <= i; k++) { if (c[k] < c[k - 1]) { cur++; maxDownStreak = Math.max(maxDownStreak, cur); } else cur = 0; }
    var pbVol = null, pbMinRsi = null, pbLow = Infinity;
    if (sincePeak >= 1) { var sv = 0; pbMinRsi = 100; for (k = pk + 1; k <= i; k++) { sv += v[k]; if (rsi[k] != null && rsi[k] < pbMinRsi) pbMinRsi = rsi[k]; if (l[k] < pbLow) pbLow = l[k]; } pbVol = vma20[pk] ? sv / sincePeak / vma20[pk] : null; }
    // 다이버전스(확정된 단기 스윙 기준, 최근 60봉)
    var mLows = zzm.filter(function (p) { return p.type === "L" && p.i >= i - 60; }), mHighs = zzm.filter(function (p) { return p.type === "H" && p.i >= i - 60; });
    var bullDiv = null, bearDiv = null;
    if (mLows.length >= 2) { var a1 = mLows[mLows.length - 2], a2 = mLows[mLows.length - 1]; if (a2.price < a1.price && rsi[a2.i] != null && rsi[a1.i] != null && rsi[a2.i] > rsi[a1.i]) bullDiv = { a: a1, b: a2 }; }
    if (mHighs.length >= 2) { var b1 = mHighs[mHighs.length - 2], b2 = mHighs[mHighs.length - 1]; if (b2.price > b1.price && rsi[b2.i] != null && rsi[b1.i] != null && rsi[b2.i] < rsi[b1.i]) bearDiv = { a: b1, b: b2 }; }
    var histDiv = false;
    if (mHighs.length >= 2) { b1 = mHighs[mHighs.length - 2]; b2 = mHighs[mHighs.length - 1]; histDiv = b2.price > b1.price && macd.hist[b2.i] != null && macd.hist[b1.i] != null && macd.hist[b2.i] < macd.hist[b1.i]; }
    // MACD·스토캐스틱 교차(최근 3봉)
    function crossUp(a, b) { for (var z = i; z >= Math.max(1, i - 2); z--) if (a[z] != null && b[z] != null && a[z - 1] != null && b[z - 1] != null && a[z] > b[z] && a[z - 1] <= b[z - 1]) return z; return null; }
    function crossDn(a, b) { for (var z = i; z >= Math.max(1, i - 2); z--) if (a[z] != null && b[z] != null && a[z - 1] != null && b[z - 1] != null && a[z] < b[z] && a[z - 1] >= b[z - 1]) return z; return null; }
    var mGC = crossUp(macd.line, macd.signal), mDC = crossDn(macd.line, macd.signal), sGC = crossUp(st.k, st.d), sDC = crossDn(st.k, st.d);

    R.levels = { ma5: ma5[i], ma20: ma20[i], ma60: ma60[i], ma200: ma200[i], hi20: hi20p, lo20: lo20p, hi60: hi60p, hi252: hi252, boxTop: hi40, boxBot: lo40,
      majorLow: L1 ? L1.price : null, majorHigh: H1 ? H1.price : null, minorLow: mLow ? mLow.price : null, minorHigh: mHigh ? mHigh.price : null,
      avwap: av[i], poc: vp ? vp.poc : null, vaLo: vp ? vp.vaLo : null, vaHi: vp ? vp.vaHi : null, atr: A, chand: chand[i], sar: sar.sar[i] };
    R.facts = { gap20: gap20, val20: val20, rv20: rv20[i], rv5: rv5[i], clv: clv[i], bull: bull, rsi: rsi[i], adx: adx, bw: bb.bw[i], bwRank: bwRank, pb: bb.pb[i],
      squeezed: squeezed, kSqueeze: kSqueeze, draw: draw, sincePeak: sincePeak, fails: fails, bo: bo, bullDiv: bullDiv, bearDiv: bearDiv };

    // ── 5대 국면별 점검(B1 25~29장) ──────────────────
    var PB = [];
    // 25장 상승 추세 초입
    (function () {
      var below60 = 0; for (var z = Math.max(0, i - 60); z < i - 5; z++) if (ma60[z] != null && c[z] < ma60[z]) below60++;
      var s60old = slope(ma60, Math.max(0, i - 10), 20);
      var base = below60 >= 25 || (s60old != null && s60old <= 0.5);
      var brk = C > hi40, d = null;
      for (z = i; z >= Math.max(1, i - 5); z--) { var top = -Infinity; for (var y = Math.max(0, z - 40); y < z; y++) if (h[y] > top) top = h[y]; if (c[z] > top && !(c[z - 1] > top)) { d = { i: z, top: top }; break; } }
      var rvB = d ? rv20[d.i] : rv20[i];
      var checks = [
        ck("배경: 긴 하락·횡보 뒤인가", base, "최근 60일 중 " + below60 + "일이 60일선 아래", "하락이 멈춘 것만으로는 전환이 아니다. 박스 상단을 종가로 넘어야 후보가 된다."),
        ck("박스 상단 종가 돌파", d ? C >= d.top : brk, d ? dstr(t[d.i]) + " 종가가 " + won(d.top) + " 돌파" + (C >= d.top ? ", 현재 유지" : ", 현재 다시 안쪽") : "직전 40일 고가 " + won(hi40) + " / 종가 " + won(C), "장중 고가 터치가 아니라 마감 종가로 판정한다."),
        ck("5일선 > 20일선, 두 선 상승", ma5[i] > ma20[i] && s20 > 0, "5일선 " + won(ma5[i]) + " / 20일선 " + won(ma20[i]) + " (20일선 5일 변화 " + pct(s20) + ")"),
        ck("거래량: 평소(20일 평균)의 1.5~2배 이상", rvB != null ? rvB >= 1.5 : null, (d ? "돌파일 " : "오늘 ") + num(rvB, 2) + "배"),
        ck("RSI 50 위", rsi[i] != null ? rsi[i] > 50 : null, "RSI " + num(rsi[i])),
        ck("MACD 0선 돌파(또는 0선 위)", macd.line[i] != null ? macd.line[i] > 0 : null, "MACD " + num(macd.line[i], 0)),
        ck("ADX 20 위로 상승", adx != null ? adx >= 20 && dmi.adx[i] > dmi.adx[Math.max(0, i - 3)] : null, "ADX " + num(adx) + ", +DI " + num(dmi.pdi[i]) + " / -DI " + num(dmi.mdi[i])),
        ck("기준일 누적 평균단가 위", av[i] != null ? C >= av[i] : null, "평균단가 " + won(av[i]) + " (기준일 " + dstr(t[anchor]) + ")"),
        ck("60일선 방향(전략 구분)", s60 != null ? s60 > 0 : null, "60일선 10일 변화 " + pct(s60), s60 > 0 ? "장기선 확인 전략 조건까지 충족" : "60일선이 아직 하락·횡보 → '초기 진입 전략'에만 해당. 역풍으로 기록하고 수량을 줄인다.")
      ];
      PB.push({ key: "p25", name: "상승 추세 초입", ref: "B1 25장", fit: base && (state !== "side") && (C >= hi40 * 0.97),
        signal: base && (d ? C >= d.top : false) && (rvB >= 1.5), checks: checks,
        entry: "박스 상단 종가 안착 확인 → 다음 날 상한가격 이하에서만 진입", stop: d ? d.top : hi40, stopLabel: "박스 상단 안쪽 복귀(종가)", stop2: mLow ? mLow.price : null, stop2Label: "직전 눌림 저점" });
    })();
    // 26장 저항·밴드 돌파
    (function () {
      var lv = bo ? bo.level : hi20p, bi = bo ? bo.i : i;
      var checks = [
        ck("사전 저항선 종가 돌파", bo ? bo.held : (C > hi20p), bo ? dstr(t[bo.i]) + " 종가가 직전 20일 고가 " + won(bo.level) + " 돌파" + (bo.hi60 ? " (60일 고가도 돌파)" : "") + (bo.held ? ", 유지 중" : ", 현재 재이탈") : "직전 20일 고가 " + won(hi20p) + " / 60일 고가 " + won(hi60p) + (h[i] > hi20p && C <= hi20p ? " — 오늘 고가만 넘고 종가는 아래" : ""), "저항선은 돌파 전에 미리 정한다."),
        ck("돌파 전 밴드 수축", squeezed, "직전 10일 최소 밴드폭 " + num(minBw) + "% (120일 하위 25% 기준 " + num(q25) + "%)", "수축은 방향을 알려 주지 않는다. 종가 돌파를 기다린다."),
        ck("거래량 평소 대비 1.5배 이상", rv20[bi] != null ? rv20[bi] >= 1.5 : null, (bo ? "돌파일 " : "오늘 ") + num(rv20[bi], 2) + "배"),
        ck("종가 위치 75% 이상(윗꼬리 짧음)", clv[bi] != null ? clv[bi] >= 0.75 : null, (bo ? "돌파일 " : "오늘 ") + num(clv[bi] * 100, 0) + "%", "저가 0%, 고가 100%로 본 종가 위치."),
        ck("기준일 누적 평균단가 위", av[i] != null ? C >= av[i] : null, "평균단가 " + won(av[i])),
        ck("볼린저 상단 종가 돌파 + 밴드폭 확대", bb.up[bi] != null ? c[bi] > bb.up[bi] && bb.bw[bi] > bb.bw[bi - 1] : null, "상단 " + won(bb.up[i]) + ", 밴드폭 " + num(bb.bw[i]) + "%"),
        ck("머리 위 매물벽 통과", vp ? C > vp.vaHi : null, vp ? "120일 주요 매물 구간 " + won(vp.vaLo) + " ~ " + won(vp.vaHi) : "")
      ];
      var core = (bo ? bo.held : false) && rv20[bi] >= 1.5 && clv[bi] >= 0.75 && (av[i] == null || C >= av[i]);
      PB.push({ key: "p26", name: "저항·밴드 돌파", ref: "B1 26장", fit: (state === "up" || state === "mixed") && (!!bo || C > hi20p * 0.97), signal: core, checks: checks,
        entry: "네 조건(종가 돌파·거래량·종가 위치·평균단가)을 모두 통과한 날만, 다음 날 상한 안쪽에서", stop: lv, stopLabel: "돌파선 재이탈", stop2: null });
    })();
    // 27장 상승장 눌림목
    (function () {
      var upOk = (hl === true || s60 > 0) && ma60[i] != null && C >= ma60[i] * 0.98 && structure !== "down";
      var inPb = sincePeak >= 2 && draw <= -3;
      var rec = bull && c[i] > h[i - 1] && c[i] > ma5[i] && (av[i] == null || c[i] >= av[i]);
      var fibTxt = "", fibOk = null;
      if (L1 && pkv > L1.price && pk > L1.i) { var rr = (pkv - Math.min(C, pbLow)) / (pkv - L1.price) * 100; fibOk = rr >= 30 && rr <= 65; fibTxt = "직전 상승폭(" + won(L1.price) + "→" + won(pkv) + ")의 " + num(rr, 0) + "% 되돌림"; }
      var checks = [
        ck("상승 추세 확인(저점이 높아지는가)", upOk, L1 && L0 ? "확정 저점 " + won(L0.price) + " → " + won(L1.price) : "확정 저점 자료 부족", "하락장 반등·박스권은 눌림목 후보에서 뺀다."),
        ck("조정 관찰 구간 진입", inPb, "최근 고가 " + won(pkv) + "(" + dstr(t[pk]) + ") 이후 " + sincePeak + "일, 고가 대비 " + pct(draw) + ", 연속 하락 최대 " + maxDownStreak + "일", "떨어지는 음봉에서 미리 사지 않는다."),
        ck("조정 중 거래량 감소", pbVol != null ? pbVol < 1 : null, pbVol != null ? "조정 구간 평균 거래량 = 고점 무렵 20일 평균의 " + num(pbVol, 2) + "배" : "-", "거래 감소만으로 매집을 단정하지 않는다."),
        ck("RSI 40~50선 지지", pbMinRsi != null && sincePeak >= 1 ? pbMinRsi >= 40 : null, sincePeak >= 1 ? "조정 중 RSI 최저 " + num(pbMinRsi) + ", 현재 " + num(rsi[i]) : "현재 " + num(rsi[i])),
        ck("되돌림 38~62% 관심 구간", fibOk, fibTxt || "-", "눈금은 관심 구간일 뿐. 61.8%가 종가로 깨지면 끊는다."),
        ck("회복 신호: 양봉 종가가 전일 고가·5일선·평균단가 동시 탈환", inPb || sincePeak >= 1 ? rec : null, (bull ? "양봉" : "음봉") + " / 전일 고가 " + won(h[i - 1]) + " / 5일선 " + won(ma5[i]) + " / 평균단가 " + won(av[i]), "하루 늦더라도 되찾는 양봉 종가를 보고 움직인다.")
      ];
      PB.push({ key: "p27", name: "상승장 눌림목", ref: "B1 27장", fit: upOk && (inPb || sincePeak >= 2), signal: upOk && inPb && rec, checks: checks,
        entry: "회복 양봉 확인 → 다음 날 추격 금지 상한선 안쪽 지정가", stop: isFinite(pbLow) ? pbLow : (mLow ? mLow.price : null), stopLabel: "단기 손절: 이번 눌림 저점", stop2: L1 ? L1.price : null, stop2Label: "큰 추세 붕괴선: 직전 확정 스윙 저점" });
    })();
    // 28장 바닥 추세 반전
    (function () {
      var downBg = (ma60[i] != null && c[Math.max(0, i - 10)] < ma60[Math.max(0, i - 10)]) && (s60 < 0 || structure === "down" || (ma200[i] != null && C < ma200[i]));
      var lowI = i, lowV = Infinity; for (var z = Math.max(0, i - 60); z <= i; z++) if (l[z] < lowV) { lowV = l[z]; lowI = z; }
      var rh = lastOf(zzm, function (p) { return p.type === "H" && p.i < i - 1; });
      var above3 = rh ? c[i] > rh.price && c[i - 1] > rh.price && c[i - 2] > rh.price : null;
      var nAbove = 0; if (rh) for (z = i; z >= 0 && c[z] > rh.price; z--) nAbove++;
      var avLow = I.avwap(h, l, c, v, lowI);
      var bigVol = false; for (z = Math.max(1, lowI - 3); z <= Math.min(i, lowI + 3); z++) if (rv20[z] >= 2) bigVol = true;
      var checks = [
        ck("배경: 하락 추세였는가", downBg, "60일선 10일 변화 " + pct(s60) + ", 구조 " + (structure === "down" ? "고점·저점 하락" : structure === "up" ? "고점·저점 상승" : "혼조")),
        ck("징후(경고등): RSI 상승 다이버전스", !!bullDiv, bullDiv ? "저점 " + won(bullDiv.a.price) + "→" + won(bullDiv.b.price) + " 하락, RSI " + num(rsi[bullDiv.a.i]) + "→" + num(rsi[bullDiv.b.i]) + " 상승" : "확정된 두 저점에서 다이버전스 없음", "징후는 관찰 신호일 뿐, 매수 신호가 아니다."),
        ck("징후: 바닥권 대량 거래", bigVol, "60일 최저가(" + dstr(t[lowI]) + " " + won(lowV) + ") 전후 2배 이상 거래 " + (bigVol ? "있음" : "없음")),
        ck("확인: 직전 반등 고점을 종가로 3일 연속 상회", above3, rh ? "반등 고점 " + won(rh.price) + "(" + dstr(t[rh.i]) + "), 연속 상회 " + nAbove + "일" : "확정된 반등 고점 없음", "같은 가격에 닿은 것은 돌파가 아니다."),
        ck("확인: 5일선·누적 평균단가 동시 회복", ma5[i] != null ? C > ma5[i] && C > avLow[i] : null, "5일선 " + won(ma5[i]) + " / 저점일 기준 평균단가 " + won(avLow[i]))
      ];
      PB.push({ key: "p28", name: "바닥 추세 반전", ref: "B1 28장", fit: downBg && (i - lowI <= 30), signal: downBg && above3 === true && C > ma5[i] && C > avLow[i], checks: checks,
        entry: "징후가 켜지면 관심종목에만 두고, 반등 고점 3일 안착 + 두 선 회복을 종가로 확인한 뒤", stop: lowV, stopLabel: "우측 저점(최근 60일 저가)", stop2: null });
    })();
    // 29장 박스권
    (function () {
      var w = hi40 - lo40, loZone = lo40 + w * 0.2, hiZone = hi40 - w * 0.2;
      var pos = C > hi40 ? "상단 이탈" : C < lo40 ? "하단 이탈" : C <= loZone ? "하단 접근 구간" : C >= hiZone ? "상단 접근 구간" : "박스 중앙";
      var touched = false; for (var z = Math.max(0, i - 5); z < i; z++) if (l[z] <= loZone) touched = true;
      var reb = touched && C > loZone && bull && rsi[i] > rsi[i - 1];
      var out2 = (c[i] > hi40 && c[i - 1] > hi40) || (c[i] < lo40 && c[i - 1] < lo40);
      var checks = [
        ck("박스권으로 볼 수 있는가", state === "side", "ADX " + num(adx) + ", 20일선 5일 변화 " + pct(s20) + ", 40일 고저 폭 " + num(boxW) + "%", "ADX가 20 아래로 누운 수평 구간에서는 추세 지표 교차를 걸러 낸다."),
        ck("박스 경계(오늘을 뺀 직전 40일 고저)", null, "상단 " + won(hi40) + " / 중앙 " + won((hi40 + lo40) / 2) + " / 하단 " + won(lo40), "경계는 확정한 날 이후에만 쓰고, 물렸다고 하단을 내려 긋지 않는다."),
        ck("현재 위치", null, pos + " (하단 접근 ~" + won(loZone) + ", 상단 접근 " + won(hiZone) + "~), %B " + num(bb.pb[i], 2)),
        ck("하단 반등 확인(안쪽 회복 양봉 + RSI 상승)", C <= hiZone ? reb : null, touched ? "최근 5일 내 하단 접근 구간 진입" + (reb ? ", 오늘 회복 양봉" : ", 회복 미확인") : "최근 하단 접근 없음", "하단에 닿았다고 미리 줍지 않는다."),
        ck("경계 밖 종가(나오면 박스 매매 중단)", !(C > hi40 || C < lo40), C > hi40 || C < lo40 ? pos + (out2 ? " — 2일 연속" : " — 첫날") : "경계 안", "첫 이탈 종가에서 신규 주문을 멈추고 2봉 이상 관찰한 뒤 추세 매매 전환을 검토한다.")
      ];
      PB.push({ key: "p29", name: "박스권 횡보장", ref: "B1 29장", fit: state === "side", signal: state === "side" && reb, checks: checks,
        entry: "하단 안쪽 반등 완성 종가 확인 후, 상단 앞 여유 목표가로 대응", stop: lo40, stopLabel: "박스 하단 이탈", stop2: null, target: hiZone });
    })();
    // 대표 국면 선택
    var primary = null, why = "";
    function P(key) { return PB.filter(function (x) { return x.key === key; })[0]; }
    if (state === "side") { primary = P("p29"); why = "ADX가 낮고 평균선이 수평이라 박스권 규칙이 맞는 자리"; }
    else if (state === "up") {
      if (bo && bo.held && i - bo.i <= 4) { primary = P("p26"); why = "상승 추세에서 최근 20일 고가를 종가로 넘은 직후"; }
      else if (P("p27").fit) { primary = P("p27"); why = "상승 추세 중 고점 뒤 조정이 진행 중"; }
      else if (P("p25").fit && P("p25").signal) { primary = P("p25"); why = "긴 하락·횡보 뒤 박스 상단을 넘어선 초기 구간"; }
      else { primary = P("p26"); why = "상승 추세 진행 중 — 다음 저항 돌파 또는 눌림을 기다리는 자리"; }
    } else if (state === "down") {
      if (P("p28").fit && (bullDiv || P("p28").signal)) { primary = P("p28"); why = "하락 추세 뒤 반전 징후가 관찰됨"; }
      else { primary = null; why = "하락 추세가 이어지는 중 — 두 책 모두 관망을 먼저 검토하는 자리"; }
    } else {
      if (P("p25").fit && C > hi40) { primary = P("p25"); why = "하락·횡보 뒤 박스 상단 돌파 시도"; }
      else if (P("p28").fit) { primary = P("p28"); why = "하락 뒤 방향이 섞인 구간 — 반전 확인이 필요"; }
      else if (P("p27").fit) { primary = P("p27"); why = "상승 구조가 남아 있는 조정"; }
      else { primary = null; why = "추세가 불명확 — 조건이 갖춰질 때까지 관망"; }
    }
    R.playbooks = PB; R.primary = primary ? primary.key : null; R.primaryWhy = why;

    // ── 시장·업종·상대강도(B2 10~12장, B1 21~22장) ───
    var mk = ctx.index, M = null;
    if (mk && mk.c && mk.c.length > 200) {
      var mi = mk.c.length - 1, m20 = I.sma(mk.c, 20), m60a = I.sma(mk.c, 60), m200 = I.sma(mk.c, 200);
      var mt = typeKey(mk.c[mi], m20[mi], m60a[mi], m200[mi]);
      M = { name: ctx.indexName, close: mk.c[mi], type: TYPES[mt], bits: mt, s20: slope(m20, mi, 5), s60: slope(m60a, mi, 10), r20: ret(mk.c, mi, 20), r60: ret(mk.c, mi, 60), r120: ret(mk.c, mi, 120), r252: ret(mk.c, mi, 252) };
      // 날짜를 맞춰 초과수익률 계산
      var pos = {}; mk.t.forEach(function (x, z) { pos[x] = z; });
      M.ex = {};
      [20, 60, 120, 252].forEach(function (p) {
        if (i - p < 0) { M.ex[p] = null; return; }
        var z1 = pos[t[i]], z0 = pos[t[i - p]];
        var sr = ret(c, i, p), ir = z1 != null && z0 != null ? (mk.c[z1] / mk.c[z0] - 1) * 100 : null;
        M.ex[p] = sr != null && ir != null ? { s: sr, m: ir, x: sr - ir } : null;
      });
      // 상대강도선(종목/지수)이 주가보다 먼저 60일 신고가인가
      var rs = []; for (k = 0; k < n; k++) { var z = pos[t[k]]; rs.push(z != null ? c[k] / mk.c[z] : null); }
      var rsMax = -Infinity, pMax = -Infinity; for (k = Math.max(0, i - 60); k < i; k++) { if (rs[k] != null && rs[k] > rsMax) rsMax = rs[k]; if (c[k] > pMax) pMax = c[k]; }
      M.rsLine = rs; M.rsNewHigh = rs[i] != null && rs[i] > rsMax; M.priceNewHigh = C > pMax;
    }
    R.market = M;
    var B = ctx.breadth, BR = null;
    if (B && B.t && B.t.length > 6) {
      var bi = B.t.length - 1;
      BR = { b20: B.b20[bi], b60: B.b60[bi], b200: B.b200[bi], d20: B.b20[bi] - B.b20[bi - 5], d60: B.b60[bi] - B.b60[bi - 5], d200: B.b200[bi] - B.b200[bi - 5],
        adv: B.adv[bi], dec: B.dec[bi], nh: B.nh[bi], nl: B.nl[bi], n: B.n[bi] };
      if (M && bi >= 20) BR.diverge = M.r20 > 0 && B.b20[bi] < B.b20[bi - 20] - 5;
    }
    R.breadth = BR;

    // ── 일곱 단계(B2 2장) ────────────────────────────
    var S = [], row = ctx.row || {}, sec = ctx.sector;
    // 1 시장
    (function () {
      var ch = [], tone = "info";
      if (M) {
        ch.push(ck(M.name + " 지수의 세 평균선 위치", M.bits === "111" ? true : M.bits === "000" ? false : null, M.type.code.length === 1 ? M.type.code + "유형 자리(" + M.type.desc + ")" : M.type.desc, "20일선 5일 변화 " + pct(M.s20) + ", 60일선 10일 변화 " + pct(M.s60)));
        tone = M.bits === "111" || M.bits === "110" ? "good" : M.bits === "000" || M.bits === "001" ? "bad" : "warn";
      }
      if (BR) {
        ch.push(ck("시장 폭 B20 (20일선 위 종목 비율)", BR.b20 >= 50, num(BR.b20) + "% (5일 전 대비 " + pp(BR.d20) + ")", "50% 초과는 과반이라는 관찰 사실이다. 현재 값과 변화를 함께 본다."));
        ch.push(ck("B60 / B200", BR.b60 >= 50 && BR.b200 >= 50 ? true : BR.b60 < 50 && BR.b200 < 50 ? false : null, num(BR.b60) + "% (" + pp(BR.d60) + ") / " + num(BR.b200) + "% (" + pp(BR.d200) + ")"));
        ch.push(ck("상승·하락 종목, 52주 신고가·신저가", null, "상승 " + BR.adv + " / 하락 " + BR.dec + ", 신고가 " + BR.nh + " / 신저가 " + BR.nl + " (유효 " + BR.n + "종목)"));
        if (BR.diverge != null) ch.push(ck("지수와 시장 폭의 괴리", !BR.diverge, BR.diverge ? "지수는 20일간 올랐는데 B20은 내려감 — 소수 종목 쏠림 가능" : "뚜렷한 괴리 없음", "괴리는 후보 정보다. 후발주 추격 기준을 엄격하게 한다."));
        if (BR.b20 < 40 && tone === "good") tone = "warn";
      }
      S.push({ no: 1, title: "지금 시장은 매수하기에 유리한가", ref: "B2 10·11장 · B1 22장", tone: tone, checks: ch });
    })();
    // 2 업종
    (function () {
      var ch = [], tone = "info";
      if (sec) {
        ch.push(ck("업종: " + d.sector, null, "구성 " + sec.n + "종목, 20일선 위 비율 " + num(sec.b20) + "%"));
        ch.push(ck("업종 수익률 중앙값(20/60/120일)", sec.r60 != null && M ? sec.r60 > M.r60 : null, pct(sec.r20) + " / " + pct(sec.r60) + " / " + pct(sec.r120) + (M ? "  (지수 " + pct(M.r20) + " / " + pct(M.r60) + " / " + pct(M.r120) + ")" : ""), "업종 강세는 후보를 좁히는 조건이지 매수 신호가 아니다."));
        if (ctx.sectorRank) ch.push(ck("업종 순위(60일 중앙값 기준)", ctx.sectorRank.rank <= ctx.sectorRank.total * 0.3, ctx.sectorRank.rank + "위 / " + ctx.sectorRank.total + "개 업종"));
        tone = M && sec.r60 > M.r60 && sec.b20 >= 50 ? "good" : M && sec.r60 < M.r60 && sec.b20 < 40 ? "bad" : "warn";
      } else ch.push(ck("업종 비교 자료 없음", null, d.market === "ETF" ? "ETF는 업종 비교를 생략합니다." : "구성 종목이 5개 미만인 업종"));
      S.push({ no: 2, title: "어느 업종에 자금이 몰리는가", ref: "B2 12장", tone: tone, checks: ch });
    })();
    // 3 상대강도
    (function () {
      var ch = [], tone = "info";
      if (M) {
        [20, 60, 120, 252].forEach(function (p, z) {
          var e = M.ex[p]; if (!e) return;
          var rk = row.rs ? row.rs[z] : null;
          ch.push(ck(p + "거래일 " + M.name + " 대비 초과수익률", e.x > 0, pp(e.x) + " (종목 " + pct(e.s) + ", 지수 " + pct(e.m) + ")" + (rk != null ? " · 시장 내 수익률 상위 " + num(100 - rk, 0) + "%" : "")));
        });
        var e60 = M.ex[60];
        if (e60) {
          var g1 = e60.x > 0, g2 = ma20[i] != null && C >= ma20[i], g3 = val20 >= 20;
          ch.push(ck("3관문: ① 60일 초과수익 양수 ② 종가 20일선 위 ③ 20일 평균 거래대금 20억 이상", g1 && g2 && g3, (g1 ? "①통과 " : "①미달 ") + (g2 ? "②통과 " : "②미달 ") + (g3 ? "③통과" : "③미달") + " (거래대금 " + num(val20, 0) + "억)", "관문을 먼저 통과시킨 뒤 순위를 본다."));
          if (e60.x > 0 && e60.s < 0 && !g2) ch.push(ck("'덜 빠진 착시' 주의", false, "시장보다 덜 내렸을 뿐 종목 자체는 하락 중이고 20일선 아래", "초과수익률이 양수여도 후보에서 뺀다."));
          if (M.rsNewHigh && !M.priceNewHigh) ch.push(ck("상대강도선이 주가보다 먼저 60일 신고가", true, "선행 포착 — 진입은 지지 구간 눌림에서", ""));
          tone = g1 && g2 && g3 ? "good" : !g1 && !g2 ? "bad" : "warn";
        }
      }
      S.push({ no: 3, title: "이 종목은 시장·업종보다 강한가", ref: "B2 12장 · B1 21장", tone: tone, checks: ch });
    })();
    // 4 추세와 위치
    (function () {
      var ch = [];
      ch.push(ck("저자 유형", null, typ.code.length === 1 ? typ.name + " — " + typ.desc : typ.name + (typ.desc ? " (" + typ.desc + ")" : ""), typ.days ? "이 상태 " + typ.days + "거래일째" + (typ.prev ? " (직전 " + (typ.prev.length === 1 ? typ.prev + "유형" : typ.prev) + ", " + dstr(typ.since) + " 전환)" : "") : ""));
      ch.push(ck("평균선 배열·기울기(유형과 별개 정보)", null, typ.align + " · 20일선 " + pct(s20) + "(5일) · 60일선 " + pct(s60) + "(10일) · 200일선 " + pct(s200) + "(20일)"));
      ch.push(ck("20일선 이격률", gap20 != null ? Math.abs(gap20) < 15 : null, pct(gap20), "이격이 크면 손절 거리가 넓어진다."));
      ch.push(ck("고점·저점 구조", structure === "up" ? true : structure === "down" ? false : null, (H0 && H1 ? "고점 " + won(H0.price) + "→" + won(H1.price) : "고점 자료 부족") + " / " + (L0 && L1 ? "저점 " + won(L0.price) + "→" + won(L1.price) : "저점 자료 부족"), "스윙 고점·저점은 오른쪽 봉이 마감된 뒤에야 확정된다(여기서는 좌우 5봉)."));
      ch.push(ck("현재 상태 판독", state === "up" ? true : state === "down" ? false : null, stateName + " · ADX " + num(adx)));
      S.push({ no: 4, title: "현재 주가는 상승·하락·횡보 중 어디인가", ref: "B2 5·6·13장 · B1 3장", tone: state === "up" ? "good" : state === "down" ? "bad" : "warn", checks: ch });
    })();
    // 5 진입
    (function () {
      var ch = [], tone = "warn";
      if (primary) {
        var pass = primary.checks.filter(function (x) { return x.pass === true; }).length, tot = primary.checks.filter(function (x) { return x.pass !== null; }).length;
        ch.push(ck("해당 국면: " + primary.name + " (" + primary.ref + ")", primary.signal ? true : null, why + " · 점검 " + pass + "/" + tot + " 충족", primary.entry));
        tone = primary.signal ? "good" : "warn";
      } else { ch.push(ck("해당 국면 없음 — 관망", false, why, "거래하지 않는 것도 결정이다. 다시 볼 조건을 적어 둔다.")); tone = "bad"; }
      S.push({ no: 5, title: "어느 가격에서 어떤 조건으로 살 것인가", ref: "B2 20~24장 · B1 25~29장", tone: tone, checks: ch });
    })();
    // 6 손절
    var stops = [];
    function addStop(label, price, ref2) { if (price != null && isFinite(price) && price < C && price > 0) stops.push({ label: label, price: price, dist: (price / C - 1) * 100, ref: ref2 }); }
    if (primary) { addStop(primary.stopLabel, primary.stop, primary.ref); if (primary.stop2) addStop(primary.stop2Label, primary.stop2, primary.ref); }
    addStop("직전 확정 단기 저점", mLow ? mLow.price : null, "B1 4장");
    addStop("직전 확정 주요 스윙 저점", L1 ? L1.price : null, "B2 5장");
    addStop("20일선", ma20[i], "B2 27장");
    addStop("ATR 1.5배 거리", C - 1.5 * A, "B2 16장");
    addStop("ATR 2배 거리", C - 2 * A, "B2 16장");
    addStop("샹들리에 손절선(22일 고가 − 3ATR)", chand[i], "B1 14장");
    stops.sort(function (a, b) { return b.price - a.price; });
    R.stops = stops;
    S.push({ no: 6, title: "틀렸을 때 어디서 손절하고 몇 주를 살 것인가", ref: "B2 3장 · B1 4·31장", tone: "info", checks: [
      ck("손절 후보", null, stops.length ? stops.slice(0, 4).map(function (s) { return s.label + " " + won(s.price) + "(" + pct(s.dist) + ")"; }).join(" · ") : "종가 아래 기준선 없음", "손절선을 먼저 정하고, 수량은 '허용 손실 ÷ 주당 손실폭'으로 거꾸로 계산한다. 아래 계산기 참고."),
      ck("하루 평균 진폭(ATR 14)", null, won(A) + " (종가의 " + num(A / C * 100) + "%)", "진폭이 크면 같은 손실 한도에서 수량이 줄어든다.")
    ] });
    // 7 보유·청산
    (function () {
      var ch = [];
      ch.push(ck("샹들리에 손절선(느긋한 추세 보유용)", chand[i] != null ? C > chand[i] : null, won(chand[i]) + (chand[i] != null ? (C > chand[i] ? " 위" : " 아래로 이탈") : ""), "올린 방어선은 내리지 않는다. 오늘 계산한 선은 내일부터 적용."));
      ch.push(ck("파라볼릭 SAR(빠른 시세 익절용)", sar.dir[i] === 1, won(sar.sar[i]) + (sar.dir[i] === 1 ? " — 상승 방향" : " — 하락 방향")));
      ch.push(ck("20일 중심선(밴드 타기 익절 기준)", ma20[i] != null ? C >= ma20[i] : null, won(ma20[i])));
      if (L1) ch.push(ck("큰 추세 붕괴선(직전 확정 스윙 저점)", C >= L1.price, won(L1.price) + " (" + dstr(t[L1.i]) + ")", "일봉 기준이 깨졌는데 주봉 핑계로 장기 보유로 바꾸지 않는다."));
      if (bearDiv || histDiv) ch.push(ck("상승 둔화 경보", false, (bearDiv ? "RSI 하락 다이버전스 " : "") + (histDiv ? "MACD 막대 고점 낮아짐" : ""), "즉시 매도 신호가 아니라 새 추격을 멈추고 방어선을 점검하라는 뜻."));
      S.push({ no: 7, title: "보유·청산은 어떤 기준으로 할 것인가", ref: "B2 27장 · B1 14장", tone: "info", checks: ch });
    })();
    R.steps = S;

    // ── 매매하지 않아야 하는 차트 점검(B2 25장) ──────
    var wick = h[i] - Math.max(o[i], c[i]), body = Math.abs(c[i] - o[i]);
    R.avoid = [
      { label: "추세가 불명확", hit: state === "mixed", value: stateName },
      { label: "거래대금·유동성 부족", hit: val20 < 20, value: "20일 평균 거래대금 " + num(val20, 0) + "억 (기준 20억)" },
      { label: "급등 후 과도한 이격", hit: gap20 != null && gap20 >= 15, value: "20일선 이격 " + pct(gap20) + " (이 화면 기준 +15% 이상이면 표시)" },
      { label: "주요 지지선 붕괴", hit: !!(L1 && C < L1.price), value: L1 ? "직전 확정 스윙 저점 " + won(L1.price) : "-" },
      { label: "반복되는 돌파 실패", hit: fails >= 2, value: "최근 60일 돌파 실패 " + fails + "회" },
      { label: "상승 말기 위험 신호", hit: C >= hi252 * 0.97 && (!!bearDiv || (rv20[i] >= 2 && wick > body * 1.5 && clv[i] < 0.5)), value: C >= hi252 * 0.97 ? "52주 고가 부근" + (bearDiv ? ", RSI 하락 다이버전스" : "") + (rv20[i] >= 2 && clv[i] < 0.5 ? ", 대량 거래 윗꼬리" : "") : "52주 고가 대비 " + pct((C / hi252 - 1) * 100) },
      { label: "하락 추세 속 일시 반등", hit: state === "down" && ma20[i] != null && C > ma20[i], value: state === "down" ? "60일선 아래·하락 구조에서 20일선만 회복" : "해당 없음" }
    ];

    // ── 도구별 판독(B1 5~23장) ───────────────────────
    var T = [];
    function tool(key, name, ref2, tone, facts, read, trap) { T.push({ key: key, name: name, ref: ref2, tone: tone, facts: facts, read: read, trap: trap }); }
    // MACD
    (function () {
      var above = macd.line[i] > 0, hs = macd.hist[i], hp = macd.hist[i - 1], read, tone;
      if (above && mGC != null) { read = "0선 위에서 눌림 뒤 다시 골든크로스 — 책이 꼽는 가장 유리한 타점. 양봉 지지와 직전 눌림 저점 손절을 세트로 확인."; tone = "good"; }
      else if (!above && mGC != null) { read = "0선 아래 골든크로스 — 하락 우위 구간의 반등일 수 있어 추격 대상이 아니다."; tone = "warn"; }
      else if (above) { read = "0선 위(단기 평균이 장기 평균보다 앞선 상승 우위). " + (hs > 0 && hs < hp ? "막대가 줄어드는 중 — 가속 둔화일 뿐 폭락 신호가 아니다. 지지선이 살아 있으면 보유." : hs > 0 ? "막대 확대 — 가속 중." : "신호선 아래 — 쉬어 가는 구간."); tone = hs > 0 ? "good" : "info"; }
      else { read = "0선 아래(하락 우위). 이 구간의 교차는 반등 신호로만 다룬다."; tone = "bad"; }
      if (histDiv) read += " 주가는 고점을 높였는데 막대 고점은 낮아짐(둔화 경보).";
      tool("macd", "MACD (12·26·9)", "B1 5장", tone, ["MACD " + num(macd.line[i], 0) + " / 신호선 " + num(macd.signal[i], 0) + " / 막대 " + num(hs, 0), mGC != null ? dstr(t[mGC]) + " 골든크로스" : mDC != null ? dstr(t[mDC]) + " 데드크로스" : "최근 3일 교차 없음"], read, "0선 한참 아래나 좁은 횡보장의 골든크로스를 대세 상승으로 믿는 것.");
    })();
    // DMI·ADX
    (function () {
      var p = dmi.pdi[i], m = dmi.mdi[i], rising = dmi.adx[i] > dmi.adx[Math.max(0, i - 3)], read, tone;
      if (adx < 20) { read = "ADX가 20 아래로 누움 — 박스권. 이 구간의 +DI 교차는 무시하고 상단 돌파와 ADX 상승이 겹칠 때를 기다린다."; tone = "info"; }
      else if (p > m && rising) { read = "+DI 우위에 ADX가 20 위에서 상승 — 위쪽 추세에 힘이 붙는 구간."; tone = "good"; }
      else if (m > p && rising) { read = "-DI 우위에 ADX 상승 — 하락 추세가 강해지는 중. ADX가 높다고 강세가 아니다."; tone = "bad"; }
      else if (p > m) { read = "+DI 우위지만 ADX가 꺾이는 중 — 새 추격 매수를 멈추고 지지선을 확인."; tone = "warn"; }
      else { read = "-DI 우위, ADX 둔화 — 하락 힘은 줄었지만 방향 전환은 주가로 확인."; tone = "warn"; }
      tool("adx", "DMI·ADX (14)", "B1 6장", tone, ["ADX " + num(adx) + (rising ? " ↑" : " ↓") + " / +DI " + num(p) + " / -DI " + num(m)], read, "ADX는 방향 없는 세기 온도계. 폭락장에서도 높게 치솟는다.");
    })();
    // 일목균형표
    (function () {
      if (ichi.spanA[i] == null || ichi.spanB[i] == null) return;
      var top = Math.max(ichi.spanA[i], ichi.spanB[i]), bot = Math.min(ichi.spanA[i], ichi.spanB[i]);
      var c1 = C > top, c2 = ichi.tenkan[i] > ichi.kijun[i], c3 = i >= 25 && C > c[i - 25], kUp = ichi.kijun[i] > ichi.kijun[Math.max(0, i - 5)];
      var read = c1 && c2 && c3 ? "구름 위 + 전환선>기준선 + 후행스팬이 과거 주가 위 — 세 겹 균형(삼역호전) 충족." + (kUp ? " 기준선 우상향이라 눌림 지지를 볼 수 있다." : " 기준선이 수평이면 횡보 경보.") :
        C < bot ? "구름 아래 — 구름 하단과 전저점이 종가로 깨진 상태면 철수가 원칙." : "세 겹 중 " + [c1, c2, c3].filter(Boolean).length + "가지만 충족 — 구름 돌파 하나만 보고 판단하지 않는다.";
      tool("ichi", "일목균형표 (9·26·52)", "B1 7장", c1 && c2 && c3 ? "good" : C < bot ? "bad" : "warn", ["전환선 " + won(ichi.tenkan[i]) + " / 기준선 " + won(ichi.kijun[i]), "오늘 자리 구름 " + won(bot) + " ~ " + won(top), (c1 ? "구름 위" : C < bot ? "구름 아래" : "구름 안") + " · 전환선" + (c2 ? ">" : "≤") + "기준선 · 후행스팬 " + (c3 ? "위" : "아래")], read, "앞쪽에 그려진 두꺼운 구름을 미래 지지선으로 믿는 것. 오늘 주가는 오늘 발밑 구름으로 판정한다.");
    })();
    // 스토캐스틱
    (function () {
      var K = st.k[i], D = st.d[i], read, tone;
      if (state === "up" && sGC != null && K < 60) { read = "상승 구조 속 조정 뒤 %K가 %D를 상향 돌파 — 눌림목 타이밍 신호. 완성 종가와 전저점 손절을 함께."; tone = "good"; }
      else if (state === "up" && K > 80) { read = "80 위 과열권이지만 강한 추세에서는 오래 머문다. 숫자만 보고 일찍 팔지 않고 지지선 종가 이탈 때 정리."; tone = "info"; }
      else if (state === "down" && K < 20) { read = "하락 추세의 20 아래 — 바겐세일이 아니라 약세 지속 구간. 다이버전스와 고점 돌파 확인 전에는 받지 않는다."; tone = "bad"; }
      else { read = "%K " + (K > D ? "가 %D 위" : "가 %D 아래") + ". 큰 추세 방향을 먼저 가른 뒤 눌림 교차만 쓴다."; tone = "info"; }
      tool("stoch", "스토캐스틱 (14·3·3)", "B1 8장", tone, ["%K " + num(K) + " / %D " + num(D), sGC != null ? dstr(t[sGC]) + " 상향 교차" : sDC != null ? dstr(t[sDC]) + " 하향 교차" : "최근 3일 교차 없음"], read, "20 아래 매수·80 위 매도를 기계적으로 적용하는 것.");
    })();
    // RSI
    (function () {
      var r = rsi[i], read, tone;
      if (state === "up" && r >= 40 && r <= 55) { read = "상승 추세의 40~55 구간 — 건강한 눌림이 지지받는 50선 부근. 50선 위 안착을 확인."; tone = "good"; }
      else if (r >= 70) { read = "70 위 — 강한 주도주는 여기서 오래 달린다. 70 돌파만으로 팔지 않고 추세선·직전 저점 이탈 때 정리."; tone = state === "up" ? "good" : "info"; }
      else if (r <= 30) { read = "30 아래 — 최근 하락폭이 훨씬 컸다는 사실일 뿐 바닥 신호가 아니다. 다이버전스 뒤 중간 고점 양봉 돌파를 기다린다."; tone = "bad"; }
      else if (r > 50) { read = "50선 위 — 매수 체력 우위."; tone = "good"; }
      else { read = "50선 아래 — 매수 체력이 밀리는 구간."; tone = "warn"; }
      if (bullDiv) read += " 확정 저점 기준 상승 다이버전스 관찰(징후).";
      if (bearDiv) read += " 확정 고점 기준 하락 다이버전스 관찰(둔화 경보).";
      tool("rsi", "RSI (14)", "B1 9장", tone, ["RSI " + num(r) + " (5일 전 " + num(rsi[Math.max(0, i - 5)]) + ")"], read, "30·70 숫자만 보고 역매매하는 것.");
    })();
    // ROC·CCI
    (function () {
      var r = roc[i], q = cci[i], read, tone;
      if (r > 0 && q > 100) { read = "20일 전보다 위(순풍)이고 CCI가 +100 위로 분출 — 추세 출발·가속 구간. 조기 매도 금지."; tone = "good"; }
      else if (r > 0 && q > -20 && q < 40) { read = "순풍 구간에서 CCI가 0선 부근 — 지지 회복이면 눌림 공략 자리."; tone = "good"; }
      else if (r < 0 && q < -100) { read = "역풍에 CCI -100 아래 — 투매 가속 구간. 섣불리 받지 않는다."; tone = "bad"; }
      else if (r < 0) { read = "20일 전 주가보다 아래(역풍) — 반짝 반등을 걸러 내는 구간."; tone = "warn"; }
      else { read = "20일 전보다 위(순풍). CCI는 평소 범위 안."; tone = "info"; }
      tool("roc", "ROC(20)·CCI(20)", "B1 10장", tone, ["ROC " + pct(r) + " / CCI " + num(q, 0)], read, "20일 전 옛 가격이 계산에서 빠지며 수치가 튀는 기저효과를 오늘 변화로 읽는 것.");
    })();
    // 볼린저·켈트너·돈치안
    (function () {
      var read, tone, expanding = bb.bw[i] > bb.bw[i - 1];
      if (C > bb.up[i] && expanding && squeezed) { read = "밴드 수축 뒤 종가가 상단 밖에서 폭을 넓히며 마감 — 새 추세의 출발문 후보. 중심선·전저점 아래에 손절."; tone = "good"; }
      else if (C > bb.up[i]) { read = "상단 밖 마감. 수평 박스권 상단이면 저항, 수축 뒤 확장이면 추세 — 밴드폭과 중심선 기울기로 가른다."; tone = "info"; }
      else if (C < bb.lo[i] && expanding) { read = "밴드가 아래로 벌어지는 하락 — 저가 매수를 멈추고 안쪽 복귀와 중심선 회복을 기다린다."; tone = "bad"; }
      else if (bwRank != null && bwRank <= 25) { read = "밴드폭이 120일 하위 " + num(bwRank, 0) + "% — 응축 구간. 방향은 아직 모른다."; tone = "info"; }
      else if (C >= bb.mid[i] && s20 > 0) { read = "우상향 중심선 위 — 밴드 타기 구간이면 20일 중심선 종가 이탈을 익절 기준으로."; tone = "good"; }
      else { read = "중심선 " + (C >= bb.mid[i] ? "위" : "아래") + ", %B " + num(bb.pb[i], 2) + "."; tone = "info"; }
      if (kSqueeze) read += " 볼린저가 켈트너 안으로 들어간 동시 수축 상태 — 돈치안 20일 고가 종가 돌파가 급소.";
      tool("bb", "볼린저(20·2) · 켈트너(20·2ATR) · 돈치안(20)", "B1 12·13장", tone, ["볼린저 " + won(bb.lo[i]) + " ~ " + won(bb.up[i]) + ", 밴드폭 " + num(bb.bw[i]) + "%, %B " + num(bb.pb[i], 2), "켈트너 " + won(kel.lo[i]) + " ~ " + won(kel.up[i]), "돈치안(직전 20일) " + won(lo20p) + " ~ " + won(hi20p)], read, "상단은 무조건 매도, 하단은 무조건 매수라고 보는 것.");
    })();
    // 거래량·종가 위치
    (function () {
      var r20 = rv20[i], pos = clv[i], read, tone;
      if (r20 >= 1.5 && pos >= 0.75 && bull) { read = "평소보다 많은 거래에 고가 근처 마감 — 수급이 실린 양봉."; tone = "good"; }
      else if (r20 >= 2 && pos != null && pos < 0.5) { read = "대량 거래인데 종가가 하루 범위 아래쪽 — 윗꼬리 매물 출회 경보. 색깔보다 종가 위치."; tone = "bad"; }
      else if (r20 >= 2 && body < (h[i] - l[i]) * 0.3) { read = "거래만 폭발하고 몸통이 짧은 맞섬 캔들 — 해석을 붙이지 말고 다음 날 방향을 확인."; tone = "warn"; }
      else if (r20 < 0.7 && c[i] < c[i - 1]) { read = "하락에 거래 감소 — 눌림 후보의 한 조건이지만 추세 확인이 먼저."; tone = "info"; }
      else { read = "평소 수준의 거래."; tone = "info"; }
      tool("vol", "거래량·캔들 종가 위치", "B1 15·23장 · B2 7장", tone, ["20일 평균 대비 " + num(r20, 2) + "배 / 직전 5일 평균 대비 " + num(rv5[i], 2) + "배", "종가 위치 " + (pos == null ? "-" : num(pos * 100, 0) + "%") + " (저가 0 ~ 고가 100)"], read, "대량 거래가 터지면 무조건 매집이라고 믿는 것.");
    })();
    // 거래량 지표
    (function () {
      var o20 = obv[i] - obv[Math.max(0, i - 20)], a20 = adl[i] - adl[Math.max(0, i - 20)], split = (o20 > 0) !== (a20 > 0);
      tool("volind", "OBV · A/D 라인 · CMF(20) · MFI(14)", "B1 16장", split ? "warn" : (o20 > 0 ? "good" : "info"), ["OBV 20일 변화 " + (o20 > 0 ? "증가" : "감소") + " / A/D 라인 " + (a20 > 0 ? "증가" : "감소"), "CMF " + num(cmf[i], 2) + " / MFI " + num(mfi[i], 0)],
        split ? "OBV와 A/D가 엇갈림 — 종가는 올랐지만 윗꼬리로 밀린 날이 많았다는 뜻(또는 그 반대). 캔들과 대조한다." : "두 누적 지표가 같은 방향. 네 지표를 다수결로 세지 말고 주력 하나만 골라 주가 구조와 짝짓는다.", "CMF·MFI가 갑자기 꺼질 때 옛 대량봉이 계산 구간에서 빠진 착시인지 먼저 확인.");
    })();
    // 평균 매수단가·매물대·피보나치
    (function () {
      var facts = ["기준일 " + dstr(t[anchor]) + " 이후 누적 평균단가 " + won(av[i]) + " — 종가가 " + (C >= av[i] ? "위" : "아래")];
      if (vp) facts.push("120일 최대 매물대 " + won(vp.poc) + ", 주요 매물 구간(70%) " + won(vp.vaLo) + " ~ " + won(vp.vaHi) + " — 종가가 " + (C > vp.vaHi ? "구간 위" : C < vp.vaLo ? "구간 아래" : "구간 안"));
      var fib = null;
      if (L1 && H1 && H1.i > L1.i && H1.price > L1.price) { var w = H1.price - L1.price; fib = { hi: H1.price, lo: L1.price, f382: H1.price - w * 0.382, f5: H1.price - w * 0.5, f618: H1.price - w * 0.618 }; facts.push("확정 파동 " + won(L1.price) + "→" + won(H1.price) + " 되돌림 38.2% " + won(fib.f382) + " / 50% " + won(fib.f5) + " / 61.8% " + won(fib.f618)); }
      R.fib = fib;
      tool("avwap", "평균 매수단가 · 매물대 · 피보나치", "B1 17·18·20장", C >= av[i] ? "good" : "warn", facts,
        "기준일은 한 번 정하면 주가가 밀려도 옮기지 않는다(이 화면은 가장 최근 확정된 주요 스윙 저점을 기준일로 씀). 평균단가·두꺼운 매물벽·되돌림 눈금이 겹치는 합류 구간에서 양봉 종가 지지를 확인한 뒤 손절선과 함께 진입한다.", "매물대는 과거 체결 기록이지 지금 대기 중인 주문이 아니다. 매물 공백을 무저항 구간으로 믿지 않는다. (일봉으로 어림한 값입니다.)");
    })();
    R.tools = T;
    R.fmt = { won: won, num: num, pct: pct, pp: pp, dstr: dstr };
    return R;
  }

  root.ENGINE = { analyze: analyze, TYPES: TYPES, typeKey: typeKey, fmt: { won: won, num: num, pct: pct, pp: pp, dstr: dstr } };
})(typeof window !== "undefined" ? window : globalThis);
