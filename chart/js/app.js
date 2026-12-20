/* 차트 판독실 화면 */
(function () {
  "use strict";
  var HOST = location.hostname;
  // GitHub Pages 에서는 매일 갱신되는 데이터 브랜치를, 그 밖(미리보기)에서는 같이 올린 고정 자료를 읽는다.
  var BASE = /^(localhost|127\.0\.0\.1)$/.test(HOST) ? "_data/" : /github\.io$/.test(HOST) ? "https://raw.githubusercontent.com/SSanghanga/sanghanga/chart-data/" : "data/";
  var PREVIEW = BASE === "data/";
  var LC = window.LightweightCharts, E = window.ENGINE, I = window.IND, F = E.fmt;
  var $ = function (id) { return document.getElementById(id); };
  var S = { list: null, market: null, byCode: {}, cur: null, R: null, tf: "D", rng: 120, sub: "rsi", ov: null, chart: null, mk: "KOSPI", fmk: "KOSPI", ftypes: {}, fsort: { k: "val", dir: -1 }, ssort: { k: "r60", dir: -1 } };
  var store = { get: function (k, d) { try { var v = localStorage.getItem("cr." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem("cr." + k, JSON.stringify(v)); } catch (e) {} } };
  S.ov = store.get("ov", { ma5: true, ma20: true, ma60: true, ma120: false, ma200: true, bb: false, kel: false, ichi: false, avwap: true, chand: false, piv: true, lv: true });
  S.sub = store.get("sub", "rsi");

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
  function ts(t) { var s = String(t); return s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8); }
  function getJSON(u) { return fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function cls(x) { return x > 0 ? "up" : x < 0 ? "down" : "flat"; }
  function seg(id, cb) {
    $(id).addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      [].forEach.call($(id).querySelectorAll("button"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      cb(b.dataset.v);
    });
  }
  function typeBadge(key) {
    if (!key) return '<span class="ty">-</span>';
    var t = E.TYPES[key]; return '<span class="ty ' + (t.code.length === 1 ? t.code : "") + '" title="' + esc(t.desc) + '">' + esc(t.code) + "</span>";
  }

  // ── 화면 전환 ─────────────────────────────────────
  function route() {
    var h = location.hash.replace("#", "") || "stock", tab = h;
    if (/^s-/.test(h)) { tab = "stock"; var code = h.slice(2); if (!S.cur || S.cur.code !== code) loadStock(code); }
    if (["stock", "market", "screen", "notes"].indexOf(tab) < 0) tab = "stock";
    ["stock", "market", "screen", "notes"].forEach(function (t) { $("v-" + t).hidden = t !== tab; });
    [].forEach.call(document.querySelectorAll(".tabs a[data-tab]"), function (a) { if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    if (tab === "market") renderMarket();
    if (tab === "screen") renderScreen();
    if (tab === "notes") initNotes();
    if (tab === "stock" && !/^s-/.test(h) && !S.cur && S.list) { var last = store.get("recent", []); loadStock(last[0] || "005930"); }
  }

  // ── 검색 ─────────────────────────────────────────
  function initSearch() {
    var q = $("q"), box = $("sug"), sel = -1, items = [];
    function draw() {
      var v = q.value.trim().toLowerCase();
      if (!v || !S.list) { box.style.display = "none"; return; }
      items = S.list.rows.filter(function (r) { return r[1].toLowerCase().indexOf(v) >= 0 || r[0].toLowerCase().indexOf(v) === 0; });
      items.sort(function (a, b) { var x = a[1].toLowerCase().indexOf(v) === 0 ? 0 : 1, y = b[1].toLowerCase().indexOf(v) === 0 ? 0 : 1; return x - y || b[8] - a[8]; });
      items = items.slice(0, 14); sel = items.length ? 0 : -1;
      box.innerHTML = items.length ? items.map(function (r, k) { return '<button type="button" role="option" data-c="' + r[0] + '" class="' + (k === sel ? "on" : "") + '"><span>' + esc(r[1]) + ' <small class="num">' + r[0] + "</small></span><small>" + (r[2] === "KOSPI" ? "코스피" : r[2] === "KOSDAQ" ? "코스닥" : "ETF") + "</small></button>"; }).join("") : '<div class="empty">일치하는 종목이 없습니다</div>';
      box.style.display = "block";
    }
    function pick(c) { box.style.display = "none"; q.value = ""; q.blur(); location.hash = "s-" + c; }
    q.addEventListener("input", draw);
    q.addEventListener("focus", draw);
    q.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!items.length) return; sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; [].forEach.call(box.children, function (b, k) { b.classList.toggle("on", k === sel); if (k === sel) b.scrollIntoView({ block: "nearest" }); }); }
      else if (e.key === "Enter" && sel >= 0) { e.preventDefault(); pick(items[sel][0]); }
      else if (e.key === "Escape") box.style.display = "none";
    });
    box.addEventListener("mousedown", function (e) { var b = e.target.closest("button"); if (b) { e.preventDefault(); pick(b.dataset.c); } });
    document.addEventListener("click", function (e) { if (!e.target.closest(".search")) box.style.display = "none"; });
  }

  // ── 종목 불러오기·판독 ────────────────────────────
  function ctxFor(d) {
    var m = d.market === "KOSDAQ" ? "KOSDAQ" : "KOSPI", mk = S.market, row = S.byCode[d.code] || [];
    var secs = Object.keys(mk.sectors).filter(function (k) { return mk.sectors[k].r60 != null; }).sort(function (a, b) { return mk.sectors[b].r60 - mk.sectors[a].r60; });
    var sec = d.market === "ETF" ? null : mk.sectors[d.sector];
    return { index: mk.index[m], indexName: m === "KOSPI" ? "코스피" : "코스닥", breadth: mk.breadth[m], row: { rs: row[9], ret: row[10] }, sector: sec, sectorRank: sec ? { rank: secs.indexOf(d.sector) + 1, total: secs.length } : null };
  }
  // 미리보기는 종목 자료를 묶음 파일로 싣는다
  var chunks = {};
  function chunkLoad(code) {
    var k = (S.list.pmap || {})[code];
    if (k == null) return Promise.reject(new Error("미리보기에 없는 종목"));
    if (!chunks[k]) chunks[k] = getJSON(BASE + "c/" + k + ".json");
    return chunks[k].then(function (m) { if (!m[code]) throw new Error("미리보기에 없는 종목"); return m[code]; });
  }
  function loadStock(code) {
    if (!S.list) return;
    var row = S.byCode[code];
    if (!row) { $("shead").innerHTML = '<span class="nm">' + esc(code) + '</span><span class="sub">목록에 없는 종목입니다. 다른 이름이나 코드로 검색해 보세요.</span>'; return; }
    $("shead").innerHTML = '<span class="nm">' + esc(row[1]) + '</span><span class="sub">불러오는 중</span>';
    (PREVIEW ? chunkLoad(code) : getJSON(BASE + "d/" + code + ".json")).then(function (d) {
      S.cur = d; S.R = E.analyze(d, ctxFor(d));
      var rec = store.get("recent", []).filter(function (c) { return c !== code; }); rec.unshift(code); store.set("recent", rec.slice(0, 10));
      renderStock();
    }).catch(function (e) { $("shead").innerHTML = '<span class="nm">' + esc(row[1]) + '</span><span class="sub">' + (PREVIEW ? "이 미리보기에는 거래대금 상위 " + Object.keys(S.list.pmap || {}).length + "종목만 담았습니다. 이 종목은 정식 사이트에서 볼 수 있습니다." : "일봉 자료를 불러오지 못했습니다(" + esc(e.message) + "). 잠시 뒤 다시 시도해 주세요.") + "</span>"; });
  }

  function checksHtml(list) {
    return '<ul class="checks">' + list.map(function (c) {
      var m = c.pass === true ? '<span class="mk y" title="충족">✓</span>' : c.pass === false ? '<span class="mk n" title="미충족">✕</span>' : '<span class="mk" title="관찰값">·</span>';
      return "<li>" + m + '<div><div class="cl">' + esc(c.label) + '</div><div class="cv num">' + esc(c.value) + "</div>" + (c.note ? '<div class="cn">' + esc(c.note) + "</div>" : "") + "</div></li>";
    }).join("") + "</ul>";
  }
  var TONE = { good: "유리", warn: "주의", bad: "불리", info: "참고" };

  function renderStock() {
    var d = S.cur, R = S.R, row = S.byCode[d.code] || [];
    document.title = d.name + " · 차트 판독실";
    var n = d.c.length, chg = n > 1 ? (d.c[n - 1] / d.c[n - 2] - 1) * 100 : 0;
    $("shead").innerHTML = '<span class="nm">' + esc(d.name) + '</span><span class="sub num">' + d.code + " · " + (d.market === "KOSPI" ? "코스피" : d.market === "KOSDAQ" ? "코스닥" : "ETF") + (d.sector && d.market !== "ETF" ? " · " + esc(d.sector) : "") + '</span><span class="px num">' + Math.round(d.c[n - 1]).toLocaleString("ko-KR") + '</span><span class="num ' + cls(chg) + '">' + F.pct(chg, 2) + '</span><span class="sub">' + ts(d.t[n - 1]) + " 종가 기준</span>";
    var rec = store.get("recent", []);
    $("recent").innerHTML = rec.filter(function (c) { return c !== d.code && S.byCode[c]; }).map(function (c) { return '<a class="chip" href="#s-' + c + '" style="text-decoration:none">' + esc(S.byCode[c][1]) + "</a>"; }).join("");
    if (!R.ok) { $("cards").innerHTML = '<div class="empty">' + esc(R.msg) + "</div>"; $("avoid").innerHTML = ""; ["steps", "plays", "tools"].forEach(function (x) { $(x).innerHTML = ""; }); drawChart(); return; }

    // 요약 카드
    var T = R.type, tr = R.trend, P = R.playbooks.filter(function (p) { return p.key === R.primary; })[0], M = R.market, B = R.breadth;
    var cards = [];
    cards.push({ tone: T.key === "111" ? "good" : T.key === "000" || T.key === "010" ? "bad" : T.key ? "warn" : "info", k: "저자 유형 (B2 13장)", v: T.code.length === 1 ? T.name : T.name, d: (T.desc || "") + (T.days ? " · " + T.days + "거래일째" : "") + (T.align && T.key ? " · " + T.align : "") });
    cards.push({ tone: P ? (P.signal ? "good" : "warn") : (tr.state === "down" ? "bad" : "warn"), k: "추세와 국면 (B1 25~29장)", v: P ? P.name : "관망", d: tr.name + " — " + R.primaryWhy + (P ? (P.signal ? " · 진입 조건 충족" : " · 진입 조건 미완성") : "") });
    if (M) cards.push({ tone: M.bits === "111" || M.bits === "110" ? (B && B.b20 < 40 ? "warn" : "good") : M.bits === "000" || M.bits === "001" ? "bad" : "warn", k: "시장 배경 (" + M.name + ")", v: (M.type.code.length === 1 ? "지수 " + M.type.code + "유형 자리" : "지수 " + M.type.desc), d: B ? "B20 " + F.num(B.b20) + "% · B60 " + F.num(B.b60) + "% · B200 " + F.num(B.b200) + "%" : "" });
    if (M && M.ex[60]) { var e = M.ex[60]; cards.push({ tone: e.x > 0 && T.bits && T.bits[0] ? "good" : e.x < 0 ? "bad" : "warn", k: "상대강도 (60거래일, " + M.name + " 대비)", v: F.pp(e.x), d: "종목 " + F.pct(e.s) + " / 지수 " + F.pct(e.m) + (row[9] && row[9][1] != null ? " · 시장 내 상위 " + F.num(100 - row[9][1], 0) + "%" : "") }); }
    $("cards").innerHTML = cards.map(function (c) { return '<div class="card ' + c.tone + '"><div class="k">' + esc(c.k) + '</div><div class="v">' + esc(c.v) + '</div><div class="d num">' + esc(c.d) + "</div></div>"; }).join("");
    var hits = R.avoid.filter(function (a) { return a.hit; });
    $("avoid").innerHTML = '<span class="sub" style="align-self:center">관망 사유 점검 (B2 25장) · 해당 ' + hits.length + '건:</span>' + R.avoid.map(function (a) { return '<span class="tagx ' + (a.hit ? "hit" : "") + '" title="' + esc(a.value) + '">' + (a.hit ? "● " : "") + esc(a.label) + "</span>"; }).join("") + (hits.length ? '<div class="sub num" style="flex-basis:100%">' + hits.map(function (a) { return esc(a.label) + ": " + esc(a.value); }).join(" · ") + "</div>" : "");

    // 일곱 단계
    $("steps").innerHTML = R.steps.map(function (s) {
      return '<details class="blk" ' + (s.no <= 5 ? "open" : "") + '><summary><span class="no">' + s.no + '</span><h3>' + esc(s.title) + '</h3><span class="badge ' + s.tone + '">' + TONE[s.tone] + '</span><span class="ref">' + esc(s.ref) + "</span></summary><div>" + checksHtml(s.checks) + "</div></details>";
    }).join("");
    // 국면별
    var order = R.playbooks.slice().sort(function (a, b) { return (b.key === R.primary) - (a.key === R.primary) || (b.fit - a.fit); });
    $("plays").innerHTML = order.map(function (p) {
      var pass = p.checks.filter(function (x) { return x.pass === true; }).length, tot = p.checks.filter(function (x) { return x.pass !== null; }).length;
      var tone = p.key === R.primary ? (p.signal ? "good" : "warn") : "info", lab = p.key === R.primary ? (p.signal ? "지금 국면 · 조건 충족" : "지금 국면 · 조건 미완성") : (p.fit ? "배경 일부 해당" : "해당 아님");
      return '<details class="blk" ' + (p.key === R.primary ? "open" : "") + '><summary><h3>' + esc(p.name) + '</h3><span class="badge ' + tone + '">' + lab + '</span><span class="sub num">' + pass + "/" + tot + '</span><span class="ref">' + esc(p.ref) + "</span></summary><div>" + checksHtml(p.checks) +
        '<p class="note"><b>진입</b> ' + esc(p.entry) + (p.stop ? " · <b>손절</b> " + esc(p.stopLabel) + " " + F.won(p.stop) : "") + (p.stop2 ? " / " + esc(p.stop2Label) + " " + F.won(p.stop2) : "") + "</p></div></details>";
    }).join("") + (R.primary ? "" : '<p class="note">지금은 다섯 국면 어디에도 깔끔하게 들어맞지 않습니다. ' + esc(R.primaryWhy) + ".</p>");
    // 도구
    $("tools").innerHTML = R.tools.map(function (t) {
      var extra = "";
      if (t.key === "avwap" && R.vp) {
        var vp = R.vp, mx = Math.max.apply(null, vp.vol), rows = [];
        for (var k = vp.vol.length - 1; k >= 0; k--) {
          var lo = vp.lo + k * vp.step, hi = lo + vp.step, inVa = lo >= vp.vaLo - 1e-6 && hi <= vp.vaHi + 1e-6, now = R.close >= lo && R.close < hi;
          rows.push('<div class="' + (k === vp.pocIdx ? "poc" : inVa ? "va" : "") + '"><em class="num ' + (now ? "now" : "") + '" style="font-style:normal">' + Math.round(lo).toLocaleString("ko-KR") + (now ? " ◀" : "") + '</em><span style="width:' + Math.max(1, vp.vol[k] / mx * 100).toFixed(1) + '%"></span></div>');
        }
        extra = '<div class="vp" aria-label="최근 120일 가격대별 거래량">' + rows.join("") + "</div>";
      }
      return '<div class="tool"><div class="hd"><h3>' + esc(t.name) + '</h3><span class="badge ' + t.tone + '">' + TONE[t.tone] + '</span><span class="ref">' + esc(t.ref) + '</span></div><div class="fx num">' + t.facts.map(esc).join("<br>") + '</div><div class="rd">' + esc(t.read) + '</div><div class="tp"><b>단골 오독</b> ' + esc(t.trap) + "</div>" + extra + "</div>";
    }).join("");
    setupCalc();
    drawChart();
  }

  // ── 계산기 ───────────────────────────────────────
  function tick(p) { var u = p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000; return Math.round(p / u) * u; }
  function setupCalc() {
    var R = S.R, d = S.cur, sel = $("c-stopsel");
    $("c-acct").value = store.get("acct", 10000000); $("c-risk").value = store.get("risk", 1);
    $("c-entry").value = Math.round(R.close); $("c-cost").value = tick(R.close * 0.005) || 1; $("c-target").value = "";
    sel.innerHTML = R.stops.map(function (s, k) { return '<option value="' + k + '">' + esc(s.label) + " " + Math.round(s.price).toLocaleString("ko-KR") + " (" + F.pct(s.dist) + ")</option>"; }).join("") + '<option value="x">직접 입력</option>';
    $("c-stop").value = R.stops.length ? tick(R.stops[0].price) : "";
    calc();
  }
  function calc() {
    var R = S.R, d = S.cur; if (!R || !R.ok) return;
    function v(id) { return parseFloat(String($(id).value).replace(/,/g, "")) || 0; }
    var acct = v("c-acct"), risk = v("c-risk"), entry = v("c-entry"), stop = v("c-stop"), cost = v("c-cost"), target = v("c-target");
    store.set("acct", acct); store.set("risk", risk);
    var out = $("c-out"), note = $("c-note");
    if (!(entry > 0 && stop > 0 && stop < entry)) { out.innerHTML = ""; note.textContent = "손절가는 매수 상한가보다 낮아야 합니다. 손절선을 적을 수 없는 자리라면 거래를 보류하는 것이 두 책의 공통 원칙입니다."; return; }
    var per = entry - stop + cost, budget = acct * risk / 100, qRisk = Math.floor(budget / per), qCash = Math.floor(acct / entry);
    var n = d.v.length, av = 0, c = 0; for (var k = Math.max(0, n - 20); k < n; k++) { av += d.v[k]; c++; } av /= c;
    var qLiq = Math.floor(av * 0.01), q = Math.max(0, Math.min(qRisk, qCash, qLiq)), lim = q === qRisk ? "허용 손실" : q === qCash ? "현금" : "유동성";
    var cells = [["허용 손실 금액", Math.round(budget).toLocaleString("ko-KR") + "원"], ["주당 예상 손실폭", Math.round(per).toLocaleString("ko-KR") + "원 (" + F.num(per / entry * 100) + "%)"], ["최대 수량", q.toLocaleString("ko-KR") + "주"], ["투입 금액", Math.round(q * entry).toLocaleString("ko-KR") + "원 (계좌의 " + F.num(q * entry / acct * 100, 0) + "%)"], ["손절 시 예상 손실", Math.round(q * per).toLocaleString("ko-KR") + "원"]];
    if (target > entry) { var rr = (target - entry - cost) / per; cells.push(["계획 손익비", "1 : " + F.num(rr, 2)]); cells.push(["손익분기 승률", F.num(100 / (1 + rr), 0) + "%"]); }
    out.innerHTML = cells.map(function (x) { return '<div><div class="k">' + x[0] + '</div><div class="v num">' + x[1] + "</div></div>"; }).join("");
    note.textContent = "세 한도 중 가장 작은 수량을 씁니다 — 허용 손실 " + qRisk.toLocaleString("ko-KR") + "주 · 현금 " + qCash.toLocaleString("ko-KR") + "주 · 유동성(20일 평균 거래량의 1%로 가정) " + qLiq.toLocaleString("ko-KR") + "주. 이번에는 '" + lim + "' 한도가 수량을 정했습니다. 다음 날 시초가가 매수 상한가 위로 뜨면 수량을 억지로 맞추지 않고 보냅니다. 갭 하락·미체결 때 실제 손실은 계획보다 커질 수 있습니다.";
  }

  // ── 차트 ─────────────────────────────────────────
  function line(t, arr) { var out = []; for (var k = 0; k < arr.length; k++) if (arr[k] != null && isFinite(arr[k])) out.push({ time: ts(t[k]), value: arr[k] }); return out; }
  function baseOpts() {
    return { autoSize: true, layout: { background: { type: "solid", color: css("--panel") }, textColor: css("--muted"), fontFamily: css("--mono") || "monospace", fontSize: 11, panes: { separatorColor: css("--line"), enableResize: true } },
      grid: { vertLines: { color: css("--soft") }, horzLines: { color: css("--soft") } }, rightPriceScale: { borderColor: css("--line") }, timeScale: { borderColor: css("--line"), rightOffset: 4 },
      crosshair: { mode: 0 }, localization: { locale: "ko-KR", priceFormatter: function (p) { return Math.abs(p) >= 1000 ? Math.round(p).toLocaleString("ko-KR") : (Math.round(p * 100) / 100).toString(); } } };
  }
  var OVS = [["ma5", "5일선", "--m5"], ["ma20", "20일선", "--m20"], ["ma60", "60일선", "--m60"], ["ma120", "120일선", "--m120"], ["ma200", "200일선", "--m200"], ["bb", "볼린저밴드", "--m120"], ["kel", "켈트너", "--m5"], ["ichi", "일목(전환·기준·구름)", "--m60"], ["avwap", "기준일 평균단가", "--up"], ["chand", "샹들리에 손절선", "--down"], ["piv", "스윙 고점·저점", ""], ["lv", "저항·손절 기준선", ""]];
  function drawOvChips() {
    $("ov").innerHTML = OVS.map(function (o) { return '<button class="chip" data-k="' + o[0] + '" aria-pressed="' + (S.ov[o[0]] ? "true" : "false") + '">' + (o[2] ? '<i style="background:var(' + o[2] + ')"></i>' : "") + o[1] + "</button>"; }).join("");
  }
  function drawChart() {
    var d = S.cur, R = S.R; if (!d) return;
    if (S.chart) { S.chart.remove(); S.chart = null; }
    var el = $("chart"); el.innerHTML = "";
    var W = S.tf === "W", src = W ? I.toWeekly(d) : d, t = src.t, n = t.length, up = css("--up"), dn = css("--down");
    var ch = LC.createChart(el, baseOpts()); S.chart = ch;
    var candle = ch.addSeries(LC.CandlestickSeries, { upColor: up, downColor: dn, borderVisible: false, wickUpColor: up, wickDownColor: dn, priceLineVisible: false });
    candle.setData(t.map(function (x, k) { return { time: ts(x), open: src.o[k], high: src.h[k], low: src.l[k], close: src.c[k] }; }));
    var Lg = [];
    function add(key, name, arr, color, style, width) {
      var s = ch.addSeries(LC.LineSeries, { color: color, lineWidth: width || 1.5, lineStyle: style || 0, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, visible: !!S.ov[key] });
      s.setData(line(t, arr)); Lg.push({ key: key, name: name, s: s, color: color }); return s;
    }
    var ind;
    if (W) ind = { ma5: I.sma(src.c, 5), ma20: I.sma(src.c, 20), ma60: I.sma(src.c, 60), ma120: I.sma(src.c, 120), ma200: null, bb: I.bb(src.c, 20, 2), rsi: I.rsi(src.c, 14), macd: I.macd(src.c, 12, 26, 9), stoch: I.stoch(src.h, src.l, src.c, 14, 3, 3), dmi: I.dmi(src.h, src.l, src.c, 14), cci: I.cci(src.h, src.l, src.c, 20), obv: I.obv(src.c, src.v), vma20: I.sma(src.v, 20) };
    else ind = R.ind;
    var u = W ? "주선" : "일선";
    add("ma5", "5" + u, ind.ma5, css("--m5")); add("ma20", "20" + u, ind.ma20, css("--m20"), 0, 2); add("ma60", "60" + u, ind.ma60, css("--m60"), 0, 2); add("ma120", "120" + u, ind.ma120, css("--m120"));
    if (ind.ma200) add("ma200", "200일선", ind.ma200, css("--m200"), 0, 2);
    add("bb", "볼린저 상단", ind.bb.up, css("--m120"), 2, 1); add("bb", "볼린저 하단", ind.bb.lo, css("--m120"), 2, 1);
    if (!W && R.ok) {
      add("kel", "켈트너 상단", ind.kel.up, css("--m5"), 1, 1); add("kel", "켈트너 하단", ind.kel.lo, css("--m5"), 1, 1);
      add("ichi", "전환선", ind.ichi.tenkan, css("--up"), 0, 1); add("ichi", "기준선", ind.ichi.kijun, css("--down"), 0, 1); add("ichi", "구름 A", ind.ichi.spanA, css("--m60"), 2, 1); add("ichi", "구름 B", ind.ichi.spanB, css("--m200"), 2, 1);
      add("avwap", "기준일 평균단가", ind.avwap, css("--up"), 3, 1.5); add("chand", "샹들리에", ind.chand, css("--down"), 1, 1.5);
      if (S.ov.piv) {
        var mks = R.pivots.major.filter(function (p) { return p.i >= n - 260; }).map(function (p) { return { time: ts(t[p.i]), position: p.type === "H" ? "aboveBar" : "belowBar", color: css("--muted"), shape: p.type === "H" ? "arrowDown" : "arrowUp", size: 0.8 }; });
        if (R.facts.bo) mks.push({ time: ts(t[R.facts.bo.i]), position: "belowBar", color: css("--accent"), shape: "circle", text: "돌파", size: 0.8 });
        mks.sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });
        LC.createSeriesMarkers(candle, mks);
      }
      if (S.ov.lv) {
        if (R.levels.hi20) candle.createPriceLine({ price: R.levels.hi20, color: css("--muted"), lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "20일 고가" });
        if (R.stops[0]) candle.createPriceLine({ price: R.stops[0].price, color: dn, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "손절 후보" });
        if (R.levels.majorLow && (!R.stops[0] || Math.abs(R.levels.majorLow - R.stops[0].price) / R.close > 0.005)) candle.createPriceLine({ price: R.levels.majorLow, color: css("--m200"), lineWidth: 1, lineStyle: 3, axisLabelVisible: true, title: "스윙 저점" });
      }
    }
    // 거래량 창
    var vol = ch.addSeries(LC.HistogramSeries, { priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, 1);
    vol.setData(t.map(function (x, k) { return { time: ts(x), value: src.v[k], color: (src.c[k] >= src.o[k] ? up : dn) + "aa" }; }));
    var vm = ch.addSeries(LC.LineSeries, { color: css("--m20"), lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: { type: "volume" } }, 1);
    vm.setData(line(t, ind.vma20));
    // 보조 창
    var subL = [];
    function sub(name, arr, color, hist) {
      var s = hist ? ch.addSeries(LC.HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, 2) : ch.addSeries(LC.LineSeries, { color: color, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false }, 2);
      if (hist) s.setData(line(t, arr).map(function (p) { p.color = (p.value >= 0 ? up : dn) + "aa"; return p; })); else s.setData(line(t, arr));
      subL.push({ name: name, s: s, color: color || css("--muted") }); return s;
    }
    function guide(s, vals) { vals.forEach(function (v) { s.createPriceLine({ price: v, color: css("--line"), lineWidth: 1, lineStyle: 2, axisLabelVisible: false }); }); }
    var k = S.sub;
    if (k === "rs" && (W || !R.market)) k = "rsi";
    if (k === "rsi") guide(sub("RSI", ind.rsi, css("--m120")), [30, 50, 70]);
    else if (k === "macd") { sub("막대", ind.macd.hist, null, true); sub("MACD", ind.macd.line, css("--m20")); guide(sub("신호선", ind.macd.signal, css("--m60")), [0]); }
    else if (k === "stoch") { sub("%K", ind.stoch.k, css("--m20")); guide(sub("%D", ind.stoch.d, css("--m60")), [20, 80]); }
    else if (k === "adx") { sub("+DI", ind.dmi.pdi, up); sub("-DI", ind.dmi.mdi, dn); guide(sub("ADX", ind.dmi.adx, css("--ink")), [20]); }
    else if (k === "pb") { guide(sub("%B", ind.bb.pb, css("--m120")), [0, 0.5, 1]); }
    else if (k === "cci") guide(sub("CCI", ind.cci, css("--m120")), [-100, 0, 100]);
    else if (k === "obv") sub("OBV", ind.obv, css("--m60"));
    else if (k === "rs") sub("종목÷지수", R.market.rsLine.map(function (x) { return x == null ? null : x / R.market.rsLine[R.market.rsLine.length - 1] * 100; }), css("--m60"));
    try { var ps = ch.panes(); if (ps[0]) ps[0].setStretchFactor(6); if (ps[1]) ps[1].setStretchFactor(1.4); if (ps[2]) ps[2].setStretchFactor(2); } catch (e) {}
    var rng = W ? Math.round(S.rng / 5) : S.rng;
    if (rng) ch.timeScale().setVisibleLogicalRange({ from: n - rng - 0.5, to: n + 3 }); else ch.timeScale().fitContent();
    // 범례
    function legend(param) {
      var idx = n - 1;
      if (param && param.time) { var key = param.time; for (var z = n - 1; z >= 0; z--) if (ts(t[z]) === key) { idx = z; break; } }
      var pc = idx > 0 ? src.c[idx - 1] : src.o[idx], cg = (src.c[idx] / pc - 1) * 100;
      var html = "<span><b>" + ts(t[idx]) + "</b></span><span>시 <b>" + Math.round(src.o[idx]).toLocaleString("ko-KR") + "</b> 고 <b>" + Math.round(src.h[idx]).toLocaleString("ko-KR") + "</b> 저 <b>" + Math.round(src.l[idx]).toLocaleString("ko-KR") + '</b> 종 <b class="' + cls(cg) + '">' + Math.round(src.c[idx]).toLocaleString("ko-KR") + " (" + F.pct(cg, 2) + ")</b></span><span>거래량 <b>" + Math.round(src.v[idx]).toLocaleString("ko-KR") + "</b></span>";
      Lg.forEach(function (l) { if (!S.ov[l.key]) return; var p = param && param.seriesData ? param.seriesData.get(l.s) : null; var val = p ? p.value : null; if (val == null) { var dd = l.s.data(); val = dd.length ? dd[dd.length - 1].value : null; } if (val != null) html += '<span style="color:' + l.color + '">' + l.name + " <b>" + Math.round(val).toLocaleString("ko-KR") + "</b></span>"; });
      subL.forEach(function (l) { var p = param && param.seriesData ? param.seriesData.get(l.s) : null; var val = p ? p.value : null; if (val == null) { var dd = l.s.data(); val = dd.length ? dd[dd.length - 1].value : null; } if (val != null) html += '<span style="color:' + l.color + '">' + l.name + " <b>" + (Math.abs(val) >= 1000 ? Math.round(val).toLocaleString("ko-KR") : val.toFixed(Math.abs(val) < 2 ? 2 : 1)) + "</b></span>"; });
      $("legend").innerHTML = html;
    }
    ch.subscribeCrosshairMove(legend); legend(null);
  }

  // ── 시장 화면 ────────────────────────────────────
  var mCharts = [];
  function renderMarket() {
    if (!S.market) return;
    var mk = S.market, ix = mk.index[S.mk], B = mk.breadth[S.mk], nm = S.mk === "KOSPI" ? "코스피" : "코스닥";
    if (!ix || !B) { $("mcards").innerHTML = '<div class="empty">지수 자료가 없습니다.</div>'; return; }
    var c = ix.c, i = c.length - 1, m20 = I.sma(c, 20), m60 = I.sma(c, 60), m200 = I.sma(c, 200), key = E.typeKey(c[i], m20[i], m60[i], m200[i]), T = E.TYPES[key];
    var bi = B.t.length - 1, r20 = (c[i] / c[i - 20] - 1) * 100, r60 = (c[i] / c[i - 60] - 1) * 100;
    function d5(a) { return a[bi] - a[bi - 5]; }
    var cards = [
      { tone: key === "111" ? "good" : key === "000" ? "bad" : "warn", k: nm + " 지수", v: Math.round(c[i] * 100 / 100).toLocaleString("ko-KR") + " · " + (T.code.length === 1 ? T.code + "유형 자리" : T.desc), d: T.desc + " · 20일 " + F.pct(r20) + " / 60일 " + F.pct(r60) },
      { tone: B.b20[bi] >= 50 ? "good" : B.b20[bi] < 30 ? "bad" : "warn", k: "B20 (20일선 위 비율)", v: F.num(B.b20[bi]) + "%", d: "5일 전 대비 " + F.pp(d5(B.b20)) },
      { tone: B.b60[bi] >= 50 ? "good" : B.b60[bi] < 30 ? "bad" : "warn", k: "B60 / B200", v: F.num(B.b60[bi]) + "% / " + F.num(B.b200[bi]) + "%", d: "5일 전 대비 " + F.pp(d5(B.b60)) + " / " + F.pp(d5(B.b200)) },
      { tone: B.nh[bi] > B.nl[bi] ? "good" : B.nh[bi] < B.nl[bi] ? "bad" : "info", k: "상승·하락 / 52주 신고가·신저가", v: B.adv[bi] + " : " + B.dec[bi] + " / " + B.nh[bi] + " : " + B.nl[bi], d: "유효 " + B.n[bi] + "종목 · " + ts(B.t[bi]) }
    ];
    $("mcards").innerHTML = cards.map(function (x) { return '<div class="card ' + x.tone + '"><div class="k">' + x.k + '</div><div class="v num">' + x.v + '</div><div class="d num">' + x.d + "</div></div>"; }).join("");
    var up20 = r20 > 0, bUp = d5(B.b20) > 0 && B.b60[bi] > B.b60[Math.max(0, bi - 20)] && B.b200[bi] >= B.b200[Math.max(0, bi - 20)], bDn = B.b20[bi] < B.b20[Math.max(0, bi - 20)] - 5;
    var rows = [
      ["지수 상승 + B20·B60·B200 동반 상승", "참여가 단기·중기·장기로 확산", "주도주 검색 범위 확대 검토", up20 && bUp],
      ["지수 상승 + B20·신고가 종목 수 감소", "상승 참여의 폭이 좁아짐(쏠림)", "후발주 추격 기준을 엄격하게, 신규 비중 축소", up20 && bDn],
      ["지수 하락 + B20만 급반등", "단기선 회복, 중장기 확인 부족", "매수 보류 또는 반등 전략으로 한정", !up20 && d5(B.b20) > 8 && B.b60[bi] < 40],
      ["지수 하락 + 세 폭 모두 낮음", "전면 침체", "현금 비중과 손절 원칙 엄수", !up20 && B.b20[bi] < 40 && B.b60[bi] < 40]
    ];
    $("mread").innerHTML = '<div class="tw"><table><thead><tr><th>관찰 조합</th><th>읽는 법</th><th>계획에 반영</th><th>오늘</th></tr></thead><tbody>' + rows.map(function (r) { return "<tr><td>" + r[0] + "</td><td>" + r[1] + "</td><td>" + r[2] + "</td><td>" + (r[3] ? '<span class="badge warn">해당</span>' : '<span class="sub">-</span>') + "</td></tr>"; }).join("") + '</tbody></table></div><p class="note">B2 11장·B1 22장의 읽는 법을 표로 옮긴 것입니다. 50% 초과는 "과반이 평균선 위"라는 관찰 사실이고, 현재 값과 변화(%p)를 따로 봅니다. 지수와 시장 폭의 괴리는 추세 변화의 후보 정보일 뿐 날짜를 정해 주지 않습니다.</p>';
    mCharts.forEach(function (x) { x.remove(); }); mCharts = [];
    $("mchart1").innerHTML = ""; $("mchart2").innerHTML = "";
    var up = css("--up"), dn = css("--down"), c1 = LC.createChart($("mchart1"), baseOpts()); mCharts.push(c1);
    var cs = c1.addSeries(LC.CandlestickSeries, { upColor: up, downColor: dn, borderVisible: false, wickUpColor: up, wickDownColor: dn, priceLineVisible: false });
    cs.setData(ix.t.map(function (x, k) { return { time: ts(x), open: ix.o[k], high: ix.h[k], low: ix.l[k], close: ix.c[k] }; }));
    [[m20, "--m20"], [m60, "--m60"], [m200, "--m200"]].forEach(function (p) { c1.addSeries(LC.LineSeries, { color: css(p[1]), lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }).setData(line(ix.t, p[0])); });
    c1.timeScale().setVisibleLogicalRange({ from: ix.t.length - 260, to: ix.t.length + 3 });
    var c2 = LC.createChart($("mchart2"), baseOpts()); mCharts.push(c2);
    [["b20", "--m20"], ["b60", "--m60"], ["b200", "--m200"]].forEach(function (p, z) { var s = c2.addSeries(LC.LineSeries, { color: css(p[1]), lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false }); s.setData(line(B.t, B[p[0]])); if (z === 0) s.createPriceLine({ price: 50, color: css("--muted"), lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: "50%" }); });
    c2.timeScale().fitContent();
    renderSectors();
  }
  function renderSectors() {
    var mk = S.market, rows = Object.keys(mk.sectors).map(function (k) { var s = mk.sectors[k]; return { name: k, n: s.n, b20: s.b20, r20: s.r20, r60: s.r60, r120: s.r120 }; });
    var so = S.ssort; rows.sort(function (a, b) { var x = a[so.k], y = b[so.k]; if (x == null) return 1; if (y == null) return -1; return (typeof x === "string" ? x.localeCompare(y) : x - y) * so.dir; });
    function th(k, l, r) { return '<th class="' + (r ? "r" : "") + '"><button data-k="' + k + '">' + l + (so.k === k ? (so.dir < 0 ? " ▼" : " ▲") : "") + "</button></th>"; }
    $("sectors").innerHTML = "<table><thead><tr>" + th("name", "업종") + th("n", "종목 수", 1) + th("b20", "20일선 위", 1) + th("r20", "20일", 1) + th("r60", "60일", 1) + th("r120", "120일", 1) + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr><td>" + esc(r.name) + '</td><td class="r num">' + r.n + '</td><td class="r num">' + F.num(r.b20, 0) + '%</td><td class="r num ' + cls(r.r20) + '">' + F.pct(r.r20) + '</td><td class="r num ' + cls(r.r60) + '">' + F.pct(r.r60) + '</td><td class="r num ' + cls(r.r120) + '">' + F.pct(r.r120) + "</td></tr>"; }).join("") + "</tbody></table>";
  }

  // ── 후보 찾기 ────────────────────────────────────
  function idxRet(m, p) { var ix = S.market.index[m]; if (!ix) return null; var c = ix.c, i = c.length - 1; return i - p < 0 ? null : (c[i] / c[i - p] - 1) * 100; }
  function renderScreen() {
    if (!S.list) return;
    var tc = $("f-type");
    if (!tc.children.length) {
      tc.innerHTML = '<span class="sub">세 평균선 위치:</span>' + ["111", "011", "101", "001", "110", "000", "100", "010"].map(function (k) { var t = E.TYPES[k]; return '<button class="chip" data-k="' + k + '" aria-pressed="false" title="' + esc(t.desc) + '">' + (t.code.length === 1 ? t.code + "유형" : t.code) + "</button>"; }).join("");
    }
    var minVal = +$("f-val").value, top = +$("f-rs").value, gate = $("f-gate").getAttribute("aria-pressed") === "true", types = Object.keys(S.ftypes).filter(function (k) { return S.ftypes[k]; });
    var ir = { KOSPI: idxRet("KOSPI", 60), KOSDAQ: idxRet("KOSDAQ", 60) };
    var rows = S.list.rows.filter(function (r) {
      if (S.fmk !== "ALL" && r[2] !== S.fmk) return false;
      if (r[8] < minVal) return false;
      if (types.length && types.indexOf(r[7]) < 0) return false;
      if (top && (r[9][1] == null || 100 - r[9][1] > top)) return false;
      if (gate) { var base = ir[r[2] === "KOSDAQ" ? "KOSDAQ" : "KOSPI"]; if (r[10][1] == null || base == null || r[10][1] - base <= 0 || !r[7] || r[7][0] !== "1" || r[8] < 20) return false; }
      return true;
    });
    var so = S.fsort, get = { name: function (r) { return r[1]; }, close: function (r) { return r[4]; }, chg: function (r) { return r[5]; }, r20: function (r) { return r[10][0]; }, r60: function (r) { return r[10][1]; }, r120: function (r) { return r[10][2]; }, rs: function (r) { return r[9][1]; }, val: function (r) { return r[8]; }, type: function (r) { return r[7] || ""; } }[so.k];
    rows.sort(function (a, b) { var x = get(a), y = get(b); if (x == null) return 1; if (y == null) return -1; return (typeof x === "string" ? x.localeCompare(y) : x - y) * so.dir; });
    $("f-sum").textContent = rows.length.toLocaleString("ko-KR") + "종목 (" + ts(S.list.asof) + " 종가 기준)" + (rows.length > 300 ? " — 위에서 300개만 표시" : "");
    function th(k, l, r) { return '<th class="' + (r ? "r" : "") + '"><button data-k="' + k + '">' + l + (so.k === k ? (so.dir < 0 ? " ▼" : " ▲") : "") + "</button></th>"; }
    $("f-body").innerHTML = rows.length ? "<table><thead><tr>" + th("name", "종목") + "<th>업종</th>" + th("close", "종가", 1) + th("chg", "등락", 1) + th("type", "위치") + th("r20", "20일", 1) + th("r60", "60일", 1) + th("r120", "120일", 1) + th("rs", "60일 순위", 1) + th("val", "거래대금(억)", 1) + "</tr></thead><tbody>" +
      rows.slice(0, 300).map(function (r) { return '<tr class="pick" data-c="' + r[0] + '"><td>' + esc(r[1]) + ' <small class="sub num">' + r[0] + "</small></td><td class=\"sub\">" + esc(r[2] === "ETF" ? "ETF" : (r[3] || "").slice(0, 14)) + '</td><td class="r num">' + Math.round(r[4]).toLocaleString("ko-KR") + '</td><td class="r num ' + cls(r[5]) + '">' + F.pct(r[5], 2) + "</td><td>" + typeBadge(r[7]) + '</td><td class="r num ' + cls(r[10][0]) + '">' + F.pct(r[10][0]) + '</td><td class="r num ' + cls(r[10][1]) + '">' + F.pct(r[10][1]) + '</td><td class="r num ' + cls(r[10][2]) + '">' + F.pct(r[10][2]) + '</td><td class="r num">' + (r[9][1] == null ? "-" : "상위 " + F.num(Math.max(0.1, 100 - r[9][1]), 0) + "%") + '</td><td class="r num">' + Math.round(r[8]).toLocaleString("ko-KR") + "</td></tr>"; }).join("") + "</tbody></table>" : '<div class="empty">조건에 맞는 종목이 없습니다. 조건을 하나씩 풀어 보세요.</div>';
  }

  // ── 책 정리(암호로 잠금) ─────────────────────────
  var NOTES = null, notesInit = false;
  function b64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var k = 0; k < b.length; k++) a[k] = b.charCodeAt(k); return a; }
  function decrypt(pw, enc) {
    var te = new TextEncoder();
    return crypto.subtle.importKey("raw", te.encode(pw), "PBKDF2", false, ["deriveKey"]).then(function (km) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(enc.salt), iterations: enc.iter, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    }).then(function (key) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(enc.iv) }, key, b64(enc.data)); }).then(function (buf) { return JSON.parse(new TextDecoder().decode(buf)); });
  }
  function initNotes() {
    if (notesInit) return; notesInit = true;
    var enc = null;
    function open(pw, silent) {
      return decrypt(pw, enc).then(function (n) { NOTES = n; store.set("pw", pw); $("n-lock").hidden = true; $("n-body").hidden = false; renderNotes(); }).catch(function () { if (!silent) $("n-msg").textContent = "암호가 맞지 않습니다."; });
    }
    getJSON("notes.enc.json").then(function (e) { enc = e; var pw = store.get("pw", null); if (pw) open(pw, true); }).catch(function () { $("n-msg").textContent = "노트 파일을 불러오지 못했습니다."; });
    $("n-form").addEventListener("submit", function (ev) { ev.preventDefault(); if (!enc) return; $("n-msg").textContent = "여는 중"; open($("n-pw").value.trim(), false); });
    $("n-q").addEventListener("input", renderNotes);
    $("n-key").addEventListener("click", function () { var on = this.getAttribute("aria-pressed") !== "true"; this.setAttribute("aria-pressed", on ? "true" : "false"); renderNotes(); });
  }
  function renderNotes() {
    if (!NOTES) return;
    var q = $("n-q").value.trim().toLowerCase(), brief = $("n-key").getAttribute("aria-pressed") === "true", toc = [], out = [];
    function hl(s) { s = esc(s); if (!q) return s; var re = new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi"); return s.replace(re, "<mark>$1</mark>"); }
    function hit(ch) { if (!q) return true; return JSON.stringify(ch).toLowerCase().indexOf(q) >= 0; }
    function listOf(lab, c, arr) { return arr && arr.length ? '<div class="lab ' + c + '">' + lab + "</div><ul>" + arr.map(function (x) { return "<li>" + hl(x) + "</li>"; }).join("") + "</ul>" : ""; }
    NOTES.sections.forEach(function (sec, si) {
      var chs = sec.groups.map(function (g) { return { title: g.title, items: g.items.filter(hit) }; }).filter(function (g) { return g.items.length; });
      if (!chs.length) return;
      toc.push("<b>" + esc(sec.short) + "</b>");
      out.push('<div class="nbook">' + esc(sec.title) + '</div><div class="sub">' + esc(sec.sub || "") + "</div>");
      chs.forEach(function (g) {
        if (g.title) { toc.push('<div class="pt">' + esc(g.title) + "</div>"); out.push('<div class="npart">' + esc(g.title) + "</div>"); }
        g.items.forEach(function (ch) {
          var id = "n-" + si + "-" + ch.id;
          toc.push('<a href="#' + id + '" data-id="' + id + '">' + esc(ch.no ? ch.no + ". " : "") + esc(ch.title) + "</a>");
          out.push('<article class="nch" id="' + id + '"><h3>' + (ch.no ? '<span class="no" style="width:auto;padding:0 8px;border-radius:12px">' + esc(ch.no) + "</span>" : "") + "<span>" + hl(ch.title) + "</span>" + (ch.tag ? '<span class="ref">' + esc(ch.tag) + "</span>" : "") + "</h3>" + (ch.one ? '<p class="one">' + hl(ch.one) + "</p>" : "") +
            (brief ? "" : listOf("핵심 포인트", "", ch.points) + listOf("기준 숫자·설정", "n", ch.nums) + listOf("단골 함정", "t", ch.traps) + (ch.apply ? '<div class="lab n">이 사이트에서는</div><ul><li>' + hl(ch.apply) + "</li></ul>" : "")) + "</article>");
        });
      });
    });
    $("n-toc").innerHTML = toc.join(""); $("n-main").innerHTML = out.length ? out.join("") : '<div class="empty">찾는 내용이 없습니다.</div>';
  }

  // ── 시작 ─────────────────────────────────────────
  function boot() {
    initSearch(); drawOvChips();
    [].forEach.call($("subsel").options, function (o) { if (o.value === S.sub) o.selected = true; });
    seg("tf", function (v) { S.tf = v; drawChart(); });
    seg("rng", function (v) { S.rng = +v; drawChart(); });
    $("subsel").addEventListener("change", function () { S.sub = this.value; store.set("sub", S.sub); drawChart(); });
    $("ov").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; S.ov[b.dataset.k] = !S.ov[b.dataset.k]; store.set("ov", S.ov); drawOvChips(); drawChart(); });
    ["c-acct", "c-risk", "c-entry", "c-stop", "c-cost", "c-target"].forEach(function (id) { $(id).addEventListener("input", calc); });
    $("c-stopsel").addEventListener("change", function () { var k = this.value; if (k !== "x" && S.R.stops[k]) $("c-stop").value = tick(S.R.stops[k].price); calc(); });
    $("c-stop").addEventListener("input", function () { $("c-stopsel").value = "x"; });
    seg("mk", function (v) { S.mk = v; renderMarket(); });
    seg("f-mk", function (v) { S.fmk = v; renderScreen(); });
    $("f-val").addEventListener("change", renderScreen); $("f-rs").addEventListener("change", renderScreen);
    $("f-gate").addEventListener("click", function () { this.setAttribute("aria-pressed", this.getAttribute("aria-pressed") === "true" ? "false" : "true"); renderScreen(); });
    $("f-type").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; S.ftypes[b.dataset.k] = !S.ftypes[b.dataset.k]; b.setAttribute("aria-pressed", S.ftypes[b.dataset.k] ? "true" : "false"); renderScreen(); });
    $("f-body").addEventListener("click", function (e) { var b = e.target.closest("th button"); if (b) { var k = b.dataset.k; S.fsort = { k: k, dir: S.fsort.k === k ? -S.fsort.dir : (k === "name" ? 1 : -1) }; renderScreen(); return; } var tr = e.target.closest("tr.pick"); if (tr) location.hash = "s-" + tr.dataset.c; });
    $("sectors").addEventListener("click", function (e) { var b = e.target.closest("th button"); if (!b) return; var k = b.dataset.k; S.ssort = { k: k, dir: S.ssort.k === k ? -S.ssort.dir : (k === "name" ? 1 : -1) }; renderSectors(); });
    $("n-toc").addEventListener("click", function (e) { var a = e.target.closest("a"); if (!a) return; e.preventDefault(); var el = document.getElementById(a.dataset.id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); });
    window.addEventListener("hashchange", route);
    Promise.all([getJSON(BASE + "list.json"), getJSON(BASE + "market.json")]).then(function (r) {
      S.list = r[0]; S.market = r[1]; S.list.rows.forEach(function (x) { S.byCode[x[0]] = x; });
      $("stamp").textContent = ts(S.list.asof) + " 종가 · " + S.list.updated + " 수집" + (PREVIEW ? " · 미리보기(이 날짜로 고정)" : "");
      if (PREVIEW) { var x = document.querySelector(".tabs a.ext"); if (x) x.hidden = true; }
      $("foot").textContent = "종목 " + S.list.rows.length.toLocaleString("ko-KR") + "개 · 최근 수집 " + S.list.updated + " (KST)";
      route();
    }).catch(function (e) { $("stamp").textContent = "자료를 불러오지 못했습니다"; $("shead").innerHTML = '<span class="nm">자료를 불러오지 못했습니다</span><span class="sub">잠시 뒤 새로 고침해 주세요. (' + esc(e.message) + ")</span>"; });
  }
  boot();
})();
