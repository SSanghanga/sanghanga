/* 지표 계산 모음. 모든 함수는 길이가 같은 배열을 돌려주고, 계산할 수 없는 구간은 null 이다. */
(function (root) {
  "use strict";
  var N = null;

  function sma(a, n) {
    var out = new Array(a.length).fill(N), s = 0, cnt = 0;
    for (var i = 0; i < a.length; i++) {
      if (a[i] == null) { s = 0; cnt = 0; continue; }
      s += a[i]; cnt++;
      if (cnt > n) { s -= a[i - n]; cnt = n; }
      if (cnt === n) out[i] = s / n;
    }
    return out;
  }
  function ema(a, n) {
    var out = new Array(a.length).fill(N), k = 2 / (n + 1), prev = N, s = 0, cnt = 0;
    for (var i = 0; i < a.length; i++) {
      if (a[i] == null) continue;
      if (prev == null) {
        s += a[i]; cnt++;
        if (cnt === n) { prev = s / n; out[i] = prev; }
      } else { prev = a[i] * k + prev * (1 - k); out[i] = prev; }
    }
    return out;
  }
  // 와일더식 평균
  function rma(a, n) {
    var out = new Array(a.length).fill(N), prev = N, s = 0, cnt = 0;
    for (var i = 0; i < a.length; i++) {
      if (a[i] == null) continue;
      if (prev == null) {
        s += a[i]; cnt++;
        if (cnt === n) { prev = s / n; out[i] = prev; }
      } else { prev = (prev * (n - 1) + a[i]) / n; out[i] = prev; }
    }
    return out;
  }
  function highest(a, n) {
    var out = new Array(a.length).fill(N);
    for (var i = n - 1; i < a.length; i++) { var m = -Infinity; for (var j = i - n + 1; j <= i; j++) if (a[j] > m) m = a[j]; out[i] = m; }
    return out;
  }
  function lowest(a, n) {
    var out = new Array(a.length).fill(N);
    for (var i = n - 1; i < a.length; i++) { var m = Infinity; for (var j = i - n + 1; j <= i; j++) if (a[j] < m) m = a[j]; out[i] = m; }
    return out;
  }
  function stdev(a, n) {
    var m = sma(a, n), out = new Array(a.length).fill(N);
    for (var i = n - 1; i < a.length; i++) {
      if (m[i] == null) continue;
      var s = 0; for (var j = i - n + 1; j <= i; j++) s += (a[j] - m[i]) * (a[j] - m[i]);
      out[i] = Math.sqrt(s / n);
    }
    return out;
  }
  function rsi(c, n) {
    var up = [N], dn = [N];
    for (var i = 1; i < c.length; i++) { var d = c[i] - c[i - 1]; up.push(d > 0 ? d : 0); dn.push(d < 0 ? -d : 0); }
    var au = rma(up, n), ad = rma(dn, n);
    return c.map(function (_, i) { return au[i] == null ? N : (ad[i] === 0 ? 100 : 100 - 100 / (1 + au[i] / ad[i])); });
  }
  function macd(c, f, s, g) {
    var ef = ema(c, f), es = ema(c, s);
    var line = c.map(function (_, i) { return ef[i] == null || es[i] == null ? N : ef[i] - es[i]; });
    var sig = ema(line, g);
    var hist = line.map(function (v, i) { return v == null || sig[i] == null ? N : v - sig[i]; });
    return { line: line, signal: sig, hist: hist };
  }
  function stoch(h, l, c, n, k, d) {
    var hh = highest(h, n), ll = lowest(l, n);
    var raw = c.map(function (v, i) { return hh[i] == null ? N : (hh[i] === ll[i] ? N : 100 * (v - ll[i]) / (hh[i] - ll[i])); });
    var K = sma(raw, k), D = sma(K, d);
    return { k: K, d: D };
  }
  function bb(c, n, m) {
    var mid = sma(c, n), sd = stdev(c, n);
    var up = [], lo = [], pb = [], bw = [];
    for (var i = 0; i < c.length; i++) {
      if (mid[i] == null) { up.push(N); lo.push(N); pb.push(N); bw.push(N); continue; }
      var u = mid[i] + m * sd[i], d = mid[i] - m * sd[i];
      up.push(u); lo.push(d);
      pb.push(u === d ? N : (c[i] - d) / (u - d));
      bw.push((u - d) / mid[i] * 100);
    }
    return { mid: mid, up: up, lo: lo, pb: pb, bw: bw };
  }
  function trueRange(h, l, c) {
    return h.map(function (_, i) { return i === 0 ? h[i] - l[i] : Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])); });
  }
  function atr(h, l, c, n) { return rma(trueRange(h, l, c), n); }
  function dmi(h, l, c, n) {
    var pdm = [N], mdm = [N];
    for (var i = 1; i < c.length; i++) {
      var u = h[i] - h[i - 1], d = l[i - 1] - l[i];
      pdm.push(u > d && u > 0 ? u : 0); mdm.push(d > u && d > 0 ? d : 0);
    }
    var tr = trueRange(h, l, c); tr[0] = N;
    var a = rma(tr, n), p = rma(pdm, n), m = rma(mdm, n);
    var pdi = [], mdi = [], dx = [];
    for (i = 0; i < c.length; i++) {
      if (a[i] == null || a[i] === 0) { pdi.push(N); mdi.push(N); dx.push(N); continue; }
      var P = 100 * p[i] / a[i], M = 100 * m[i] / a[i];
      pdi.push(P); mdi.push(M); dx.push(P + M === 0 ? 0 : 100 * Math.abs(P - M) / (P + M));
    }
    return { pdi: pdi, mdi: mdi, adx: rma(dx, n) };
  }
  function ichimoku(h, l, c) {
    function mid(n) { var hh = highest(h, n), ll = lowest(l, n); return hh.map(function (v, i) { return v == null ? N : (v + ll[i]) / 2; }); }
    var tenkan = mid(9), kijun = mid(26), s52 = mid(52), n = c.length;
    // 선행스팬은 25봉 앞에 그리므로, "오늘 자리의 구름"은 25봉 전에 계산한 값이다.
    var spanA = new Array(n).fill(N), spanB = new Array(n).fill(N);
    for (var i = 25; i < n; i++) {
      if (tenkan[i - 25] != null && kijun[i - 25] != null) spanA[i] = (tenkan[i - 25] + kijun[i - 25]) / 2;
      if (s52[i - 25] != null) spanB[i] = s52[i - 25];
    }
    return { tenkan: tenkan, kijun: kijun, spanA: spanA, spanB: spanB };
  }
  function keltner(h, l, c, n, m) {
    var mid = ema(c, n), a = atr(h, l, c, n);
    return { mid: mid, up: mid.map(function (v, i) { return v == null || a[i] == null ? N : v + m * a[i]; }),
             lo: mid.map(function (v, i) { return v == null || a[i] == null ? N : v - m * a[i]; }) };
  }
  // 돈치안: 오늘을 뺀 직전 n일 최고가·최저가
  function donchian(h, l, n) {
    var hh = highest(h, n), ll = lowest(l, n), up = [N], lo = [N];
    for (var i = 1; i < h.length; i++) { up.push(hh[i - 1]); lo.push(ll[i - 1]); }
    return { up: up, lo: lo };
  }
  // 샹들리에 손절선(롱): n일 최고가 - m×ATR, 위로만 올린다
  function chandelier(h, l, c, n, m) {
    var hh = highest(h, n), a = atr(h, l, c, n), out = new Array(c.length).fill(N), prev = N;
    for (var i = 0; i < c.length; i++) {
      if (hh[i] == null || a[i] == null) continue;
      var raw = hh[i] - m * a[i];
      if (prev != null && c[i] > prev) raw = Math.max(raw, prev); // 종가가 선 위에 있는 동안은 내리지 않는다
      out[i] = raw; prev = raw;
    }
    return out;
  }
  function psar(h, l, step, max) {
    var n = h.length, out = new Array(n).fill(N), dir = new Array(n).fill(0);
    if (n < 3) return { sar: out, dir: dir };
    var up = h[1] >= h[0], af = step, ep = up ? h[1] : l[1], sar = up ? l[0] : h[0];
    out[1] = sar; dir[1] = up ? 1 : -1;
    for (var i = 2; i < n; i++) {
      sar = sar + af * (ep - sar);
      if (up) {
        sar = Math.min(sar, l[i - 1], l[i - 2]);
        if (l[i] < sar) { up = false; sar = ep; ep = l[i]; af = step; }
        else if (h[i] > ep) { ep = h[i]; af = Math.min(max, af + step); }
      } else {
        sar = Math.max(sar, h[i - 1], h[i - 2]);
        if (h[i] > sar) { up = true; sar = ep; ep = h[i]; af = step; }
        else if (l[i] < ep) { ep = l[i]; af = Math.min(max, af + step); }
      }
      out[i] = sar; dir[i] = up ? 1 : -1;
    }
    return { sar: out, dir: dir };
  }
  function obv(c, v) {
    var out = [0];
    for (var i = 1; i < c.length; i++) out.push(out[i - 1] + (c[i] > c[i - 1] ? v[i] : c[i] < c[i - 1] ? -v[i] : 0));
    return out;
  }
  // 캔들 종가 위치: 저가 0 ~ 고가 1. 고가=저가면 null
  function clv(h, l, c) { return c.map(function (x, i) { return h[i] === l[i] ? N : (x - l[i]) / (h[i] - l[i]); }); }
  function adl(h, l, c, v) {
    var s = 0;
    return c.map(function (x, i) { if (h[i] !== l[i]) s += ((x - l[i]) - (h[i] - x)) / (h[i] - l[i]) * v[i]; return s; });
  }
  function cmf(h, l, c, v, n) {
    var mfv = c.map(function (x, i) { return h[i] === l[i] ? 0 : ((x - l[i]) - (h[i] - x)) / (h[i] - l[i]) * v[i]; });
    var a = sma(mfv, n), b = sma(v, n);
    return a.map(function (x, i) { return x == null || !b[i] ? N : x / b[i]; });
  }
  function mfi(h, l, c, v, n) {
    var tp = c.map(function (x, i) { return (h[i] + l[i] + x) / 3; });
    var pos = [N], neg = [N];
    for (var i = 1; i < c.length; i++) { var f = tp[i] * v[i]; pos.push(tp[i] > tp[i - 1] ? f : 0); neg.push(tp[i] < tp[i - 1] ? f : 0); }
    var out = new Array(c.length).fill(N);
    for (i = n; i < c.length; i++) {
      var p = 0, q = 0; for (var j = i - n + 1; j <= i; j++) { p += pos[j]; q += neg[j]; }
      out[i] = q === 0 ? 100 : 100 - 100 / (1 + p / q);
    }
    return out;
  }
  function roc(c, n) { return c.map(function (x, i) { return i < n || !c[i - n] ? N : (x / c[i - n] - 1) * 100; }); }
  function cci(h, l, c, n) {
    var tp = c.map(function (x, i) { return (h[i] + l[i] + x) / 3; }), m = sma(tp, n), out = new Array(c.length).fill(N);
    for (var i = n - 1; i < c.length; i++) {
      var s = 0; for (var j = i - n + 1; j <= i; j++) s += Math.abs(tp[j] - m[i]);
      var md = s / n; out[i] = md === 0 ? 0 : (tp[i] - m[i]) / (0.015 * md);
    }
    return out;
  }
  // 평소 대비 거래량 배율: 오늘을 뺀 직전 n일 평균이 분모
  function relvol(v, n) {
    var m = sma(v, n);
    return v.map(function (x, i) { return i < n || !m[i - 1] ? N : x / m[i - 1]; });
  }
  // 기준일 누적 평균 매수단가(앵커드 VWAP). 일봉이라 대표가격(고+저+종)/3 × 거래량으로 어림한다.
  function avwap(h, l, c, v, from) {
    var out = new Array(c.length).fill(N), pv = 0, vv = 0;
    for (var i = Math.max(0, from); i < c.length; i++) { pv += (h[i] + l[i] + c[i]) / 3 * v[i]; vv += v[i]; out[i] = vv ? pv / vv : N; }
    return out;
  }
  // 매물대: 각 일봉 거래량을 그날 저가~고가 구간에 고르게 나눠 쌓는다(일봉 어림).
  function volProfile(h, l, v, from, to, bins) {
    var lo = Infinity, hi = -Infinity, i;
    for (i = from; i <= to; i++) { if (l[i] < lo) lo = l[i]; if (h[i] > hi) hi = h[i]; }
    if (!(hi > lo)) return null;
    var step = (hi - lo) / bins, vol = new Array(bins).fill(0), total = 0;
    for (i = from; i <= to; i++) {
      var a = Math.min(bins - 1, Math.floor((l[i] - lo) / step)), b = Math.min(bins - 1, Math.floor((h[i] - lo) / step));
      var share = v[i] / (b - a + 1);
      for (var k = a; k <= b; k++) vol[k] += share;
      total += v[i];
    }
    var poc = 0; for (i = 1; i < bins; i++) if (vol[i] > vol[poc]) poc = i;
    // 최대 매물대에서 위아래로 넓혀 거래량 70% 구간을 찾는다
    var a2 = poc, b2 = poc, acc = vol[poc];
    while (acc < total * 0.7 && (a2 > 0 || b2 < bins - 1)) {
      var up = b2 < bins - 1 ? vol[b2 + 1] : -1, dn = a2 > 0 ? vol[a2 - 1] : -1;
      if (up >= dn) { b2++; acc += up; } else { a2--; acc += dn; }
    }
    return { lo: lo, hi: hi, step: step, vol: vol, total: total, poc: lo + (poc + 0.5) * step, pocIdx: poc, vaLo: lo + a2 * step, vaHi: lo + (b2 + 1) * step };
  }
  // 스윙 고점·저점: 좌우 k봉보다 높거나 낮은 봉. 오른쪽 k봉이 끝나야 확정되므로 confirmedAt = i + k
  function pivots(h, l, k) {
    var out = [];
    for (var i = k; i < h.length - k; i++) {
      var isH = true, isL = true;
      for (var j = 1; j <= k; j++) {
        if (!(h[i] > h[i - j] && h[i] >= h[i + j])) isH = false;
        if (!(l[i] < l[i - j] && l[i] <= l[i + j])) isL = false;
      }
      if (isH) out.push({ i: i, type: "H", price: h[i], confirmedAt: i + k });
      if (isL) out.push({ i: i, type: "L", price: l[i], confirmedAt: i + k });
    }
    return out;
  }
  // 고점과 저점이 번갈아 나오도록 정리(같은 종류가 이어지면 더 극단적인 쪽만 남김)
  function zigzag(pv) {
    var out = [];
    pv.forEach(function (p) {
      var last = out[out.length - 1];
      if (last && last.type === p.type) {
        if ((p.type === "H" && p.price >= last.price) || (p.type === "L" && p.price <= last.price)) out[out.length - 1] = p;
      } else out.push(p);
    });
    return out;
  }
  function toWeekly(d) {
    var out = { t: [], o: [], h: [], l: [], c: [], v: [] }, key = null;
    function wk(t) { var y = Math.floor(t / 10000), m = Math.floor(t / 100) % 100, dd = t % 100; var dt = new Date(Date.UTC(y, m - 1, dd)); var day = (dt.getUTCDay() + 6) % 7; dt.setUTCDate(dt.getUTCDate() - day); return dt.getTime(); }
    for (var i = 0; i < d.t.length; i++) {
      var k = wk(d.t[i]);
      if (k !== key) { key = k; out.t.push(d.t[i]); out.o.push(d.o[i]); out.h.push(d.h[i]); out.l.push(d.l[i]); out.c.push(d.c[i]); out.v.push(d.v[i]); }
      else { var j = out.t.length - 1; out.t[j] = d.t[i]; out.h[j] = Math.max(out.h[j], d.h[i]); out.l[j] = Math.min(out.l[j], d.l[i]); out.c[j] = d.c[i]; out.v[j] += d.v[i]; }
    }
    return out;
  }

  root.IND = { sma: sma, ema: ema, rma: rma, highest: highest, lowest: lowest, stdev: stdev, rsi: rsi, macd: macd, stoch: stoch, bb: bb,
    atr: atr, dmi: dmi, ichimoku: ichimoku, keltner: keltner, donchian: donchian, chandelier: chandelier, psar: psar, obv: obv, clv: clv,
    adl: adl, cmf: cmf, mfi: mfi, roc: roc, cci: cci, relvol: relvol, avwap: avwap, volProfile: volProfile, pivots: pivots, zigzag: zigzag, toWeekly: toWeekly };
})(typeof window !== "undefined" ? window : globalThis);
