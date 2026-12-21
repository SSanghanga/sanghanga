/* 판독 엔진 보강: 책 원문 표에 맞춘 조건 교정 + 주봉 배경 + 4관문·충돌 우선순위 + 패턴 + 계획서 재료.
   B1 = 『지표로 판단한다』, B2 = 『차트로 결정한다』 */
(function (root) {
  "use strict";
  var I = root.IND, E = root.ENGINE, F = E.fmt, won = F.won, num = F.num, pct = F.pct, dstr = F.dstr;
  var base = E.analyze;
  function ck(label, pass, value, note) { return { label: label, pass: pass, value: value || "", note: note || "" }; }
  function PB(R, key) { return R.playbooks.filter(function (p) { return p.key === key; })[0]; }
  function wday(t) { var y = Math.floor(t / 10000), m = Math.floor(t / 100) % 100, d = t % 100; return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }

  // 국면별로 주가 창·거래량·보조 창에 배정하는 도구(B1 표 안내-2)
  var ROLES = {
    p25: ["20일선 + 박스 상단", "20일 평균 대비 거래량", "MACD 0선·ADX", "거래량 실린 박스 상단 종가 안착", "박스 상단 안쪽 복귀 또는 직전 저점 이탈"],
    p26: ["볼린저밴드 + 사전 저항·매물대", "평소 대비 거래량 배율", "MACD·RSI", "수축 뒤 사전 저항 종가 돌파(4조건)", "돌파선 재이탈"],
    p27: ["5·20일선 + 기준일 누적 평균단가", "조정 중 거래 감소와 회복", "RSI 45~50선", "전일 고가·5일선·평균단가를 되찾는 양봉 종가", "이번 눌림 저점 이탈(큰 붕괴선은 직전 확정 스윙 저점)"],
    p28: ["직전 반등 고점 + 5일선", "회복 양봉 거래량", "RSI 다이버전스", "반등 고점 위 종가 3일 안착 + 5일선·평균단가 회복", "우측 저점 이탈"],
    p29: ["확정한 박스 상단·하단", "경계 부근 거래량", "볼린저 %B·RSI", "하단 접근 뒤 안쪽 회복 종가(4조건)", "박스 하단 종가 이탈 — 즉시 박스 매매 중단"]
  };

  function enhance(R, d, ctx) {
    var o = d.o, h = d.h, l = d.l, c = d.c, v = d.v, t = d.t, n = c.length, i = n - 1, C = c[i], X = R.ind, L = R.levels;
    var k, z;

    // ── 주봉 배경(B1 3장·부록 C 2순위, B2 9장) ────────────────
    var w = I.toWeekly(d), wn = w.c.length, wi = wn - 1;
    var complete = wday(t[i]) === 5;            // 금요일 종가가 아니면 이번 주봉은 미완성으로 본다
    if (!complete && wi > 0) wi--;
    var W = { ok: wi >= 25, complete: complete };
    if (W.ok) {
      var wm20 = I.sma(w.c, 20), wm60 = I.sma(w.c, 60), ws = wm20[wi - 4] ? (wm20[wi] / wm20[wi - 4] - 1) * 100 : null;
      var wp = I.zigzag(I.pivots(w.h.slice(0, wi + 1), w.l.slice(0, wi + 1), 2).filter(function (p) { return p.confirmedAt <= wi; }));
      var wl = wp.filter(function (p) { return p.type === "L"; }), wh = wp.filter(function (p) { return p.type === "H"; });
      var a = wl[wl.length - 2], b = wl[wl.length - 1], e = wh[wh.length - 2], f = wh[wh.length - 1];
      var up = b && a && b.price > a.price && w.c[wi] >= b.price, dn = f && e && f.price < e.price && b && a && b.price < a.price;
      W.close = w.c[wi]; W.m20 = wm20[wi]; W.m60 = wm60[wi]; W.s20 = ws; W.date = w.t[wi];
      W.state = w.c[wi] >= wm20[wi] && ws > 0 && !dn ? "up" : w.c[wi] < wm20[wi] && ws < 0 && !up ? "down" : "mixed";
      W.name = { up: "주봉 상승 배경", down: "주봉 하락 배경", mixed: "주봉 방향 혼조" }[W.state];
      W.text = "확정 주봉(" + dstr(W.date) + " 주) 종가 " + won(W.close) + " / 20주선 " + won(W.m20) + " (4주 변화 " + pct(ws) + ")" + (a && b ? " / 주봉 저점 " + won(a.price) + "→" + won(b.price) : "");
    }
    R.weekly = W;
    var s4 = R.steps[3];
    if (W.ok) s4.checks.push(ck("큰 차트(주봉) 배경", W.state === "up" ? true : W.state === "down" ? false : null, W.name + " — " + W.text, "주봉은 큰 배경, 일봉은 매매 판정. 미완성 주봉은 확정으로 읽지 않고, 일봉 손절선이 깨졌는데 주봉을 핑계로 버티지 않는다."));

    // ── 27장 눌림목: 원문 단계표(표 27-1·27-2)에 맞춤 ─────────
    (function () {
      var p = PB(R, "p27"); if (!p) return;
      var pk = i, pkv = -Infinity; for (k = Math.max(0, i - 20); k <= i; k++) if (h[k] >= pkv) { pkv = h[k]; pk = k; }
      var below5 = null, streak = 0, maxStreak = 0;
      for (k = pk + 1; k <= i; k++) {
        if (below5 == null && X.ma5[k] != null && c[k] < X.ma5[k]) below5 = k;
        if (c[k] < c[k - 1]) { streak++; if (streak > maxStreak) maxStreak = streak; } else streak = 0;
      }
      var inPb = below5 != null || maxStreak >= 2;
      var stage = i === pk ? "상승 추세 정상(고점 추격 매수는 자제)" : below5 == null && maxStreak < 2 ? "고점 뒤 얕은 숨 고르기" : maxStreak >= 2 && streak > 0 ? "연속 하락 진행 — 섣부른 저점 매수 금지" : "조정 뒤 회복 신호 대기";
      p.checks[1] = ck("조정 단계(5일선 첫 이탈 → 이틀 이상 연속 종가 하락)", inPb, "최근 고가 " + won(pkv) + "(" + dstr(t[pk]) + ") 이후 " + (i - pk) + "일 · " + (below5 != null ? dstr(t[below5]) + " 종가가 5일선 아래로 첫 이탈" : "5일선 이탈 없음") + " · 연속 하락 최대 " + maxStreak + "일", "현재 단계: " + stage + ". 떨어지는 음봉에서 미리 사지 않는다.");
      var upOk = p.checks[0].pass === true, rec = p.checks[p.checks.length - 1].pass === true;
      p.fit = upOk && inPb; p.signal = upOk && inPb && rec;
    })();

    // ── 29장 박스권: 하단 회복 4대 조건(표 29-2) ──────────────
    (function () {
      var p = PB(R, "p29"); if (!p) return;
      var top = L.boxTop, bot = L.boxBot, wd = top - bot, loZ = bot + wd * 0.2, hiZ = top - wd * 0.2;
      var c1 = Math.min(l[i], l[i - 1]) <= loZ && Math.min(l[i], l[i - 1]) >= bot * 0.995;
      var c2 = c[i] > c[i - 1] && c[i] > loZ, c3 = X.bb.pb[i] != null && X.bb.pb[i - 1] != null && X.bb.pb[i] > X.bb.pb[i - 1], c4 = X.rsi[i] != null && X.rsi[i] > X.rsi[i - 1];
      var all = c1 && c2 && c3 && c4, mark = function (x) { return x ? "○" : "×"; };
      p.checks[3] = ck("하단 회복 매수 후보 4대 조건", C <= hiZ ? all : null,
        mark(c1) + " 최근 두 봉 저가가 하단 접근 구간(" + won(bot) + "~" + won(loZ) + ") 안 · " + mark(c2) + " 오늘 종가가 어제보다 높고 " + won(loZ) + " 위 · " + mark(c3) + " %B 상승(" + num(X.bb.pb[i - 1], 2) + "→" + num(X.bb.pb[i], 2) + ") · " + mark(c4) + " RSI 상승(" + num(X.rsi[i - 1]) + "→" + num(X.rsi[i]) + ")",
        "하단 접근은 '이제 눈여겨보라'는 알림일 뿐이다. 네 조건이 같은 날 종가로 채워져야 후보가 된다.");
      p.signal = R.trend.state === "side" && all; p.target = hiZ;
    })();

    // ── 26장 돌파: 최초 돌파·재돌파 구분(B2 표 20-2)과 진입 방식(B1 표 26-3) ──
    (function () {
      var p = PB(R, "p26"); if (!p) return;
      var bo = R.facts.bo, fails = R.facts.fails;
      p.checks.push(ck("최초 돌파인가, 재돌파인가", fails === 0 ? true : null, bo ? (fails > 0 ? "최근 60일 안에 돌파 실패 " + fails + "회 뒤의 재돌파" : "최근 60일 첫 돌파") : (fails > 0 ? "최근 60일 돌파 실패 " + fails + "회 — 다음 시도는 재돌파" : "최근 60일 돌파 시도 없음"), "재돌파는 이전 실패 원인이 해소됐는지부터 본다. 실패 종목에 대한 집착을 경계한다."));
      p.entry = "① 장중 즉시 진입(낮은 가격, 윗꼬리 실패 위험 큼) ② 마감 확정봉 대기 — 책이 채택(다음 날 상한 안쪽 지정가, 시가 상승 부담) ③ 돌파 후 눌림 재시험(손절폭 축소, 급등 시 미체결). 상한을 넘으면 수량을 줄여 따라붙지 않고 보낸다";
    })();

    // ── 패턴: 이중바닥·이중천장(B2 8장·24장) ─────────────────
    var pat = null;
    (function () {
      var zz = R.pivots.major.filter(function (p) { return p.i >= i - 120; });
      var lows = zz.filter(function (p) { return p.type === "L"; }), highs = zz.filter(function (p) { return p.type === "H"; });
      if (lows.length >= 2) {
        var a = lows[lows.length - 2], b = lows[lows.length - 1], mid = highs.filter(function (p) { return p.i > a.i && p.i < b.i; })[0];
        if (mid && Math.abs(b.price / a.price - 1) <= 0.04 && mid.price / Math.max(a.price, b.price) - 1 >= 0.05 && C >= Math.min(a.price, b.price)) {
          var done = C > mid.price;
          pat = { kind: "이중바닥", a: a, b: b, neck: mid.price, done: done, text: "저점 " + won(a.price) + "(" + dstr(t[a.i]) + ") · " + won(b.price) + "(" + dstr(t[b.i]) + "), 확인선(중간 고점) " + won(mid.price) + " — " + (done ? "종가가 확인선 위(완성 후 관리 단계)" : "아직 형성 중(확인선 아래)") };
        }
      }
      if (!pat && highs.length >= 2) {
        var e = highs[highs.length - 2], f = highs[highs.length - 1], mid2 = lows.filter(function (p) { return p.i > e.i && p.i < f.i; })[0];
        if (mid2 && Math.abs(f.price / e.price - 1) <= 0.04 && Math.min(e.price, f.price) / mid2.price - 1 >= 0.05 && C <= Math.max(e.price, f.price)) {
          var done2 = C < mid2.price;
          pat = { kind: "이중천장", a: e, b: f, neck: mid2.price, done: done2, text: "고점 " + won(e.price) + "(" + dstr(t[e.i]) + ") · " + won(f.price) + "(" + dstr(t[f.i]) + "), 확인선(중간 저점) " + won(mid2.price) + " — " + (done2 ? "종가가 확인선 아래(이탈 확인)" : "아직 형성 중(확인선 위)") };
        }
      }
    })();
    R.pattern = pat;
    // 지지선 이탈→복귀→재시험→다시 이탈(B2 표 24-3)
    var sup = null;
    (function () {
      var lows = R.pivots.major.filter(function (p) { return p.type === "L" && p.i >= i - 120 && p.i < i - 3; });
      for (var q = lows.length - 1; q >= 0 && !sup; q--) {
        var lv = lows[q].price, br = null, back = null, re = null, again = null;
        for (k = lows[q].confirmedAt + 1; k <= i; k++) {
          if (br == null) { if (c[k] < lv) br = k; }
          else if (back == null) { if (c[k] > lv) back = k; }
          else if (again == null) { if (c[k] < lv) again = k; else if (l[k] <= lv * 1.02 && k > back) re = k; }
        }
        if (br != null) sup = { level: lv, br: br, back: back, re: re, again: again,
          stage: again != null ? "다시 이탈 — 가설 무효화" : re != null ? "재시험 통과(복귀 구간 부근 조정에서 유지)" : back != null ? "복귀 — 유지 시간과 재시험을 더 확인" : "이탈 상태",
          text: "지지 " + won(lv) + " · 이탈 " + dstr(t[br]) + (back != null ? " · 복귀 " + dstr(t[back]) : "") + (re != null ? " · 재시험 " + dstr(t[re]) : "") + (again != null ? " · 다시 이탈 " + dstr(t[again]) : "") };
      }
    })();
    R.support = sup;
    var facts = [];
    if (pat) facts.push(pat.kind + ": " + pat.text);
    if (sup) facts.push("지지선 이탈·복귀 단계: " + sup.text + " → " + sup.stage);
    if (R.trend.state === "side") facts.push("박스권: 상단 " + won(L.boxTop) + " / 하단 " + won(L.boxBot) + " (직전 40일)");
    if (facts.length) R.tools.push({ key: "pattern", name: "패턴과 지지선 단계", ref: "B2 8·24장", tone: pat && pat.done && pat.kind === "이중바닥" ? "good" : sup && sup.again != null ? "bad" : "info", facts: facts,
      read: "패턴은 완성된 그림이 아니라 진행되는 과정이다. 형성 중의 가설, 확인선 돌파·이탈의 확인, 그 뒤의 관리를 나눠서 본다. 지지선 복귀는 반등 성공이 아니라 조건을 다시 평가할 근거다.",
      trap: "두 번째 저점만 보고 바닥을 확정하는 것. 패턴 목표가를 도달이 보장된 가격으로 믿는 것." });

    // ── 4관문과 충돌 우선순위(B1 24장·부록 C) ────────────────
    var P = R.primary ? PB(R, R.primary) : null, stop0 = R.stops[0];
    var majorLow = L.majorLow, broke = majorLow != null && C < majorLow;
    var gates = [
      ck("① 마감 확정", true, dstr(t[i]) + " 정규장 마감 일봉 기준", "장중 미완성 봉·미완성 주봉은 판정에 쓰지 않는다."),
      ck("② 필수 추세 조건", P ? P.signal : false, P ? P.name + (P.signal ? " — 진입 조건 충족" : " — 조건 미완성") : "해당 국면 없음", ""),
      ck("③ 손절선 유지", stop0 ? !broke : false, stop0 ? "가장 가까운 손절 후보 " + won(stop0.price) + " (" + pct(stop0.dist) + ")" + (broke ? " · 직전 확정 스윙 저점 " + won(majorLow) + " 이탈" : "") : "종가 아래에 적을 수 있는 손절선이 없음", "손절선을 적을 수 없으면 거래를 보류한다."),
      ck("④ 허용 손실 한도", null, "아래 계산기에서 4중 한도(허용 손실·종목 비중·현금·유동성)의 최솟값으로 확인", "")
    ];
    var pri = [
      ck("1순위 주가 손절선", !broke, broke ? "직전 확정 스윙 저점 " + won(majorLow) + " 아래 — 지표가 좋아 보여도 청산이 먼저" : "직전 확정 스윙 저점 " + (majorLow != null ? won(majorLow) : "-") + " 위", ""),
      ck("2순위 큰 차트 배경", W.ok ? W.state !== "down" : null, W.ok ? W.name : "주봉 자료 부족", W.ok && W.state === "down" ? "주봉이 하락이면 일봉 소형 반등 신호는 보류하거나 수량을 줄인다." : ""),
      ck("3순위 위험 한도·추격 상한", R.facts.gap20 == null ? null : R.facts.gap20 < 15, "20일선 이격 " + pct(R.facts.gap20) + (stop0 ? " · 손절 거리 " + pct(stop0.dist) : ""), "다음 날 시초가가 매수 상한 위로 뜨거나 허용 손실을 넘으면 보낸다.")
    ];
    var hard = R.avoid.filter(function (x) { return x.hit && /유동성|지지선 붕괴|돌파 실패/.test(x.label); });
    var V = {};
    if (broke) { V.key = "exit"; V.name = "관망(보유 중이면 손절선 점검)"; V.tone = "bad"; V.why = "직전 확정 스윙 저점이 종가로 깨진 상태"; }
    else if (!P) { V.key = "wait"; V.name = "관망"; V.tone = "bad"; V.why = R.primaryWhy; }
    else if (P.signal && hard.length) { V.key = "hold"; V.name = "조건은 채웠지만 보류"; V.tone = "warn"; V.why = "관망 사유 해당: " + hard.map(function (x) { return x.label; }).join(", "); }
    else if (P.signal && W.ok && W.state === "down") { V.key = "reduce"; V.name = "조건 충족 — 주봉 하락 배경이라 보류·축소"; V.tone = "warn"; V.why = P.name + " 조건은 채웠지만 큰 차트가 하락"; }
    else if (P.signal) { V.key = "plan"; V.name = "진입 조건 충족 — 계획서 작성 단계"; V.tone = "good"; V.why = P.name + " 점검 항목 충족. 다음 날 매수 상한과 수량을 잠근다"; }
    else { V.key = "watch"; V.name = "조건 미완성 — 관찰"; V.tone = "warn"; V.why = P.name + "의 남은 조건을 기다린다"; }
    R.verdict = V; R.gates = gates; R.priority = pri;
    var s5 = R.steps[4];
    s5.checks.push(ck("네 관문(마감 확정 → 필수 추세 조건 → 손절선 유지 → 허용 손실 한도)", gates[1].pass && gates[2].pass ? true : false, gates.map(function (g) { return g.label + " " + (g.pass === true ? "통과" : g.pass === false ? "미통과" : "계산기 확인"); }).join(" · "), "신호가 엇갈려도 투표하지 않고 순서대로 통과시킨다(B1 24장)."));
    s5.checks.push(ck("오늘의 선택(매수·보유·매도·관망 가운데)", V.tone === "good" ? true : V.tone === "bad" ? false : null, V.name, V.why + ". 관망도 판단이다 — 보류 이유와 다시 볼 조건을 적는다(B2 25장)."));
    s5.tone = V.tone;

    // ── 계획서 재료(B1 8항목 기록표 · B2 26장 세 시나리오 · 25장 관망 계획서) ──
    var miss = P ? P.checks.filter(function (x) { return x.pass === false; }).map(function (x) { return x.label; }) : [];
    var met = P ? P.checks.filter(function (x) { return x.pass === true; }).map(function (x) { return x.label; }) : [];
    R.plan = { roles: P ? ROLES[P.key] : null, met: met, miss: miss,
      hypothesis: P ? { p25: "긴 하락·횡보 뒤 박스 상단을 종가로 넘어 추세가 돌아선다", p26: "가격이 사전 저항 구간을 유효하게 통과한다", p27: "선행 상승 추세가 유효한 조정 뒤 재개된다", p28: "하락세가 약해지고 반전 조건이 확인된다", p29: "박스 하단에서 지지받고 상단 쪽으로 되돌아간다" }[P.key] : null,
      invalid: P ? { p25: "박스 상단 안쪽으로 종가 복귀", p26: "돌파 구간 재이탈·유지 실패", p27: "조정의 전제가 된 가격 구조(눌림 저점) 이탈", p28: "추세 전환 실패·우측 저점 이탈", p29: "박스 하단 종가 이탈" }[P.key] : null };
    return R;
  }

  E.analyze = function (d, ctx) { var R = base(d, ctx); if (R.ok) { try { enhance(R, d, ctx || {}); } catch (e) { R.enhanceError = String(e && e.stack || e); } } return R; };
})(typeof window !== "undefined" ? window : globalThis);
