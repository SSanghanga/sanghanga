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

  // ── 명재종목 보기 켜고 끄기(탭 '명재종목'과 후보 찾기의 버튼이 함께 쓴다) ──
  function press(id, v) { [].forEach.call($(id).querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.dataset.v === v ? "true" : "false"); }); }
  function setMj(on) {
    if (!!S.fmj === on) return;
    S.fmj = on; $("f-mj").setAttribute("aria-pressed", on ? "true" : "false");
    if (on) { S.fmjPrev = { mk: S.fmk, val: $("f-val").value, sort: S.fsort }; S.fmk = "ALL"; press("f-mk", "ALL"); if (+$("f-val").value > 10) $("f-val").value = "10"; S.fsort = { k: "mjs", dir: -1 }; }
    else { var q = S.fmjPrev || {}; if (q.mk) { S.fmk = q.mk; press("f-mk", q.mk); } if (q.val != null) $("f-val").value = q.val; S.fsort = q.sort && q.sort.k.indexOf("mj") !== 0 ? q.sort : { k: "val", dir: -1 }; }
  }

  // ── 화면 전환 ─────────────────────────────────────
  function route() {
    var h = location.hash.replace("#", "") || "stock", tab = h;
    if (/^s-/.test(h)) { tab = "stock"; var code = h.slice(2); if (!S.cur || S.cur.code !== code) loadStock(code); }
    if (["stock", "market", "screen", "mj", "notes"].indexOf(tab) < 0) tab = "stock";
    var view = tab === "mj" ? "screen" : tab;
    ["stock", "market", "screen", "notes"].forEach(function (t) { $("v-" + t).hidden = t !== view; });
    [].forEach.call(document.querySelectorAll(".tabs a[data-tab]"), function (a) { if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    if (tab === "market") renderMarket();
    if (tab === "screen" || tab === "mj") {
      setMj(tab === "mj");
      $("f-title").textContent = tab === "mj" ? "명재종목" : "후보 찾기";
      renderScreen();
    }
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
  function cutTo(o, date) { var t = o.t, k = t.length; while (k > 0 && t[k - 1] > date) k--; if (k === t.length) return o; var r = {}; Object.keys(o).forEach(function (key) { r[key] = Array.isArray(o[key]) ? o[key].slice(0, k) : o[key]; }); return r; }
  function ctxFor(d) {
    var m = d.market === "KOSDAQ" ? "KOSDAQ" : "KOSPI", mk = S.market, row = S.byCode[d.code] || [], date = d.t[d.t.length - 1], past = S.full && date < S.full.t[S.full.t.length - 1];
    var secs = Object.keys(mk.sectors).filter(function (k) { return mk.sectors[k].r60 != null; }).sort(function (a, b) { return mk.sectors[b].r60 - mk.sectors[a].r60; });
    var sec = d.market === "ETF" || past ? null : mk.sectors[d.sector];
    var br = mk.breadth[m]; if (past && br) { br = cutTo(br, date); if (br.t.length < 8 || br.t[br.t.length - 1] !== date) br = null; }
    return { index: past ? cutTo(mk.index[m], date) : mk.index[m], indexName: m === "KOSPI" ? "코스피" : "코스닥", breadth: br, row: past ? {} : { rs: row[9], ret: row[10] }, sector: sec, sectorRank: sec ? { rank: secs.indexOf(d.sector) + 1, total: secs.length } : null, past: past };
  }
  function applyAsof() {
    var f = S.full, n = f.t.length, k = S.asof == null ? n : Math.max(60, Math.min(n, S.asof + 1));
    if (k >= n) { S.asof = null; S.cur = f; } else { var r = {}; Object.keys(f).forEach(function (key) { r[key] = Array.isArray(f[key]) ? f[key].slice(0, k) : f[key]; }); S.cur = r; }
    S.R = E.analyze(S.cur, ctxFor(S.cur)); S.reveal = false;
    renderStock();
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
    if (!S.blindStart) S.blind = false; S.blindStart = false;
    var row = S.byCode[code];
    if (!row) { $("shead").innerHTML = '<span class="nm">' + esc(code) + '</span><span class="sub">목록에 없는 종목입니다. 다른 이름이나 코드로 검색해 보세요.</span>'; return; }
    $("shead").innerHTML = '<span class="nm">' + (S.blind ? "가림 훈련 종목" : esc(row[1])) + '</span><span class="sub">불러오는 중</span>';
    (PREVIEW ? chunkLoad(code) : getJSON(BASE + "d/" + code + ".json")).then(function (d) {
      S.full = d; S.asof = S.nextAsof === "rand" ? randIdx(d.t.length) : null; S.nextAsof = null;
      if (!S.blind) { var rec = store.get("recent", []).filter(function (c) { return c !== code; }); rec.unshift(code); store.set("recent", rec.slice(0, 10)); }
      applyAsof();
    }).catch(function (e) { var bl = S.blind; S.blind = false; $("shead").innerHTML = '<span class="nm">' + (bl ? "가림 훈련 종목" : esc(row[1])) + '</span><span class="sub">' + (PREVIEW ? "이 미리보기에는 거래대금 상위 " + Object.keys(S.list.pmap || {}).length + "종목만 담았습니다. 이 종목은 정식 사이트에서 볼 수 있습니다." : "일봉 자료를 불러오지 못했습니다(" + esc(e.message) + "). 잠시 뒤 다시 시도해 주세요.") + "</span>"; });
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
    var hide = S.blind && !S.reveal, past = S.asof != null;
    document.title = (hide ? "가림 훈련" : d.name) + " · 차트 판독실";
    var n = d.c.length, chg = n > 1 ? (d.c[n - 1] / d.c[n - 2] - 1) * 100 : 0;
    $("shead").innerHTML = (hide ? '<span class="nm">가림 훈련 종목</span><span class="sub">종목명과 이후 주가를 가렸습니다</span>' : '<span class="nm">' + esc(d.name) + '</span><span class="sub num">' + d.code + " · " + (d.market === "KOSPI" ? "코스피" : d.market === "KOSDAQ" ? "코스닥" : "ETF") + (d.sector && d.market !== "ETF" ? " · " + esc(d.sector) : "") + '</span>') + '<span class="px num">' + Math.round(d.c[n - 1]).toLocaleString("ko-KR") + '</span><span class="num ' + cls(chg) + '">' + F.pct(chg, 2) + '</span><span class="sub">' + ts(d.t[n - 1]) + " 종가 기준" + (past ? " (과거 시점)" : "") + "</span>";
    renderAsof();
    var rec = store.get("recent", []);
    $("recent").innerHTML = rec.filter(function (c) { return c !== d.code && S.byCode[c]; }).map(function (c) { return '<a class="chip" href="#s-' + c + '" style="text-decoration:none">' + esc(S.byCode[c][1]) + "</a>"; }).join("");
    if (!R.ok) { $("cards").innerHTML = '<div class="empty">' + esc(R.msg) + "</div>"; $("avoid").innerHTML = ""; $("verdict").innerHTML = ""; $("plan").textContent = ""; ["steps", "plays", "tools"].forEach(function (x) { $(x).innerHTML = ""; }); drawChart(); return; }

    // 요약 카드
    var T = R.type, tr = R.trend, P = R.playbooks.filter(function (p) { return p.key === R.primary; })[0], M = R.market, B = R.breadth;
    var cards = [];
    cards.push({ tone: T.key === "111" ? "good" : T.key === "000" || T.key === "010" ? "bad" : T.key ? "warn" : "info", k: "저자 유형 (B2 13장)", v: T.code.length === 1 ? T.name : T.name, d: (T.desc || "") + (T.days ? " · " + T.days + "거래일째" : "") + (T.align && T.key ? " · " + T.align : "") });
    cards.push({ tone: P ? (P.signal ? "good" : "warn") : (tr.state === "down" ? "bad" : "warn"), k: "추세와 국면 (B1 25~29장)", v: P ? P.name : "관망", d: tr.name + " — " + R.primaryWhy + (P ? (P.signal ? " · 진입 조건 충족" : " · 진입 조건 미완성") : "") });
    if (M) cards.push({ tone: M.bits === "111" || M.bits === "110" ? (B && B.b20 < 40 ? "warn" : "good") : M.bits === "000" || M.bits === "001" ? "bad" : "warn", k: "시장 배경 (" + M.name + ")", v: (M.type.code.length === 1 ? "지수 " + M.type.code + "유형 자리" : "지수 " + M.type.desc), d: B ? "B20 " + F.num(B.b20) + "% · B60 " + F.num(B.b60) + "% · B200 " + F.num(B.b200) + "%" : "" });
    if (M && M.ex[60]) { var e = M.ex[60]; cards.push({ tone: e.x > 0 && T.bits && T.bits[0] ? "good" : e.x < 0 ? "bad" : "warn", k: "상대강도 (60거래일, " + M.name + " 대비)", v: F.pp(e.x), d: "종목 " + F.pct(e.s) + " / 지수 " + F.pct(e.m) + (row[9] && row[9][1] != null ? " · 시장 내 상위 " + F.num(100 - row[9][1], 0) + "%" : "") }); }
    $("cards").innerHTML = cards.map(function (c) { return '<div class="card ' + c.tone + '"><div class="k">' + esc(c.k) + '</div><div class="v">' + esc(c.v) + '</div><div class="d num">' + esc(c.d) + "</div></div>"; }).join("");
    var V = R.verdict;
    if (V) $("verdict").innerHTML = '<div class="vd ' + V.tone + '"><div><div class="k">오늘의 판독 결론</div><div class="v">' + esc(V.name) + '</div><div class="d">' + esc(V.why) + '</div></div><div class="vg">' +
      '<div><div class="k">네 관문 (B1 24장)</div>' + R.gates.map(function (g) { return '<span class="pill ' + (g.pass === true ? "y" : g.pass === false ? "n" : "") + '" title="' + esc(g.value) + '">' + (g.pass === true ? "✓ " : g.pass === false ? "✕ " : "") + esc(g.label) + "</span>"; }).join("") + "</div>" +
      '<div><div class="k">충돌 시 우선순위 (B1 부록 C)</div>' + R.priority.map(function (g) { return '<span class="pill ' + (g.pass === true ? "y" : g.pass === false ? "n" : "") + '" title="' + esc(g.value) + '">' + (g.pass === true ? "✓ " : g.pass === false ? "✕ " : "") + esc(g.label) + "</span>"; }).join("") + "</div></div></div>";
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
    var R = S.R, sel = $("c-stopsel"), P = R.playbooks.filter(function (p) { return p.key === R.primary; })[0];
    $("c-acct").value = store.get("acct", 10000000); $("c-risk").value = store.get("risk", 1); $("c-wcap").value = store.get("wcap", 15); $("c-gap").value = store.get("gap", 5); $("c-hold").value = store.get("hold", 5);
    $("c-entry").value = tick(R.close * 1.007); $("c-cost").value = tick(R.close * 0.005) || 1;
    sel.innerHTML = R.stops.map(function (s, k) { return '<option value="' + k + '">' + esc(s.label) + " " + Math.round(s.price).toLocaleString("ko-KR") + " (" + F.pct(s.dist) + ")</option>"; }).join("") + '<option value="x">직접 입력</option>';
    $("c-stop").value = R.stops.length ? tick(R.stops[0].price) : "";
    var e = +$("c-entry").value, st = +$("c-stop").value, co = +$("c-cost").value;
    $("c-target").value = P && P.target && P.target > e ? tick(P.target) : (st ? tick(e + co + 2 * (e - st + co)) : "");
    calc();
  }
  function calc() {
    var R = S.R, d = S.cur; if (!R || !R.ok) return;
    function v(id) { return parseFloat(String($(id).value).replace(/,/g, "")) || 0; }
    var acct = v("c-acct"), risk = v("c-risk"), wcap = v("c-wcap"), gap = v("c-gap"), hold = Math.round(v("c-hold")) || 5, entry = v("c-entry"), stop = v("c-stop"), cost = v("c-cost"), target = v("c-target");
    store.set("acct", acct); store.set("risk", risk); store.set("wcap", wcap); store.set("gap", gap); store.set("hold", hold);
    var out = $("c-out"), note = $("c-note"); S.calc = null;
    if (!(entry > 0 && stop > 0 && stop < entry)) { out.innerHTML = ""; note.textContent = "손절가는 매수 상한가보다 낮아야 합니다. 손절선을 적을 수 없는 자리라면 거래를 보류하는 것이 두 책의 공통 원칙입니다."; renderPlan(); renderOutcome(); return; }
    var per = entry - stop + cost, budget = acct * risk / 100, qRisk = Math.floor(budget / per), qW = Math.floor(acct * wcap / 100 / entry), qCash = Math.floor(acct / entry);
    var n = d.v.length, av = 0, c = 0; for (var k = Math.max(0, n - 20); k < n; k++) { av += d.v[k]; c++; } av /= c;
    var qLiq = Math.floor(av * 0.01), q = Math.max(0, Math.min(qRisk, qW, qCash, qLiq)), lim = q === qRisk ? "허용 손실" : q === qW ? "종목 비중" : q === qCash ? "현금" : "유동성";
    var gapPx = stop * (1 - gap / 100), shockPer = entry - gapPx + cost, shock = q * shockPer, rr = target > entry ? (target - entry - cost) / per : null;
    var L = function (x) { return Math.round(x).toLocaleString("ko-KR"); };
    var cells = [["허용 손실 금액", L(budget) + "원"], ["주당 예상 손실폭", L(per) + "원 (" + F.num(per / entry * 100) + "%)"], ["최종 수량 (4중 한도의 최솟값)", L(q) + "주"], ["투입 금액", L(q * entry) + "원 (계좌의 " + F.num(q * entry / acct * 100, 0) + "%)"], ["통상 예상 손실", L(q * per) + "원"], ["시가 갭 충격 손실", L(shock) + "원 (계좌의 " + F.num(shock / acct * 100, 2) + "%)"]];
    if (rr != null) { cells.push(["계획 손익비", "1 : " + F.num(rr, 2)]); cells.push(["손익분기 승률", F.num(100 / (1 + rr), 0) + "%"]); }
    out.innerHTML = cells.map(function (x) { return '<div><div class="k">' + x[0] + '</div><div class="v num">' + x[1] + "</div></div>"; }).join("");
    note.textContent = "4중 한도 — 허용 손실 " + L(qRisk) + "주 · 종목 비중 " + L(qW) + "주 · 현금 " + L(qCash) + "주 · 유동성(20일 평균 거래량의 1%로 가정) " + L(qLiq) + "주. 이번에는 '" + lim + "' 한도가 수량을 정했습니다. 충격 손실은 손절가보다 " + F.num(gap, 0) + "% 아래(" + L(gapPx) + "원)에서 시가가 시작한다고 가정한 값입니다. 통상 손실 옆에 나란히 적어 두고, 감당이 안 되면 수량을 더 줄입니다. 수량을 늘리려고 손절선을 끌어올리지 않습니다.";
    S.calc = { acct: acct, risk: risk, entry: entry, stop: stop, cost: cost, target: target, hold: hold, q: q, per: per, budget: budget, rr: rr, lim: lim, shock: shock, stopLabel: ($("c-stopsel").selectedOptions[0] || {}).textContent || "직접 입력" };
    renderPlan(); renderOutcome();
  }

  // ── 매매계획서·관망 계획서 초안(B1 표 24-4 8항목 · B2 26장 세 시나리오 · B2 표 25-7) ──
  function buildPlan() {
    var R = S.R, d = S.cur, K = S.calc, V = R.verdict, P = R.playbooks.filter(function (p) { return p.key === R.primary; })[0], M = R.market, B = R.breadth, W = R.weekly, pl = R.plan || {};
    var L = function (x) { return Math.round(x).toLocaleString("ko-KR"); }, nm = S.blind && !S.reveal ? "가림 훈련 종목" : d.name + "(" + d.code + ")", o = [];
    o.push("[" + nm + "] " + ts(R.date) + " 마감 기준 · 판독 결론: " + V.name);
    o.push("");
    if (!P || !P.signal) {
      o.push("■ 관망 계획서");
      o.push("· 관찰 사실: " + R.trend.name + ", " + (R.type.code.length === 1 ? R.type.name : R.type.name) + (R.type.days ? " " + R.type.days + "거래일째" : "") + (W && W.ok ? ", " + W.name : ""));
      o.push("· 관망 이유: " + (P ? (pl.miss && pl.miss.length ? "미충족 — " + pl.miss.join(" / ") : V.why) : R.primaryWhy));
      o.push("· 재검토 조건: " + (P ? (pl.miss && pl.miss.length ? "다음이 마감 종가로 확인될 때 — " + pl.miss.join(" / ") : "관망 사유가 해소될 때") : "고점·저점 구조가 다시 정리되고 다섯 국면 가운데 하나의 배경이 갖춰질 때"));
      o.push("· 위험 검토: " + (R.stops[0] ? "손절 후보 " + R.stops[0].label + " " + F.won(R.stops[0].price) + " (" + F.pct(R.stops[0].dist) + ")" : "종가 아래에 적을 손절선이 없음 → 수량 계산 불가"));
      o.push("· 결론: 조건 충족 전에는 주문하지 않는다. 관망으로 피한 손실과 놓친 수익을 모두 기록한다.");
      if (!P) return o.join("\n");
      o.push(""); o.push("— 아래는 조건이 채워졌을 때 쓸 계획서 초안 —"); o.push("");
    }
    o.push("■ 8항목 매매 점검·기록표 (1~7 주문 전 작성·잠금, 8은 종료 후)");
    o.push("1) 장세·차트 주기: " + (M ? M.name + " " + (M.type.code.length === 1 ? M.type.code + "유형 자리" : M.type.desc) + (B ? ", B20 " + F.num(B.b20) + "%" : "") : "시장 자료 없음") + " / " + (W && W.ok ? W.name : "주봉 자료 부족") + " / 판정은 일봉");
    o.push("2) 지표 선택·역할: 주가 창 " + pl.roles[0] + " / 거래량 " + pl.roles[1] + " / 보조 창 " + pl.roles[2]);
    o.push("3) 관찰·신호 확정: 종가 " + F.won(R.close) + " · 충족 — " + (pl.met.length ? pl.met.join(", ") : "없음") + (pl.miss.length ? " · 미충족 — " + pl.miss.join(", ") : ""));
    o.push("4) 매수·관망 조건: 가설 '" + pl.hypothesis + "' · 방아쇠 " + pl.roles[3] + (K ? " · 다음 거래일 지정가 상한 " + L(K.entry) + "원(넘으면 수량을 줄여 따라붙지 않고 보냄)" : ""));
    if (K) {
      o.push("5) 손절·익절·기간 손절: 손절 " + L(K.stop) + "원(" + K.stopLabel.replace(/\s*\(.*$/, "") + ", 무효화: " + pl.invalid + ")" + (K.target > K.entry ? " · 목표 " + L(K.target) + "원(계획 손익비 1:" + F.num(K.rr, 2) + ", 필요 승률 " + F.num(100 / (1 + K.rr), 0) + "%)" : " · 목표가 미정") + " · " + K.hold + "거래일 정체 시 기간 손절");
      o.push("6) 허용 손실·수량: 계좌 " + L(K.acct) + "원 × " + K.risk + "% = " + L(K.budget) + "원 ÷ 주당 " + L(K.per) + "원 → " + L(K.q) + "주(" + K.lim + " 한도), 투입 " + L(K.q * K.entry) + "원 · 통상 손실 " + L(K.q * K.per) + "원 / 갭 충격 손실 " + L(K.shock) + "원");
    } else { o.push("5) 손절·익절·기간 손절: 손절선을 적을 수 없음 → 보류"); o.push("6) 허용 손실·수량: 계산 불가"); }
    o.push("7) 최종 주문·미체결 관리: 주문 직전 재점검 → 지정가 제출 → 부분 체결 시 잔량 취소 확인, 미체결은 다음 날 자동 연장하지 않음");
    o.push("8) 사후 복기(종료 후 작성): 실현 손익 / 사전 규칙 준수 여부 / 시나리오 평가 / 다음 개선점");
    o.push("");
    o.push("■ 세 시나리오");
    o.push("· 상승: 가설 유지 → 보유, 추적 손절 재검토(샹들리에 " + F.won(R.levels.chand) + ", 20일선 " + F.won(R.levels.ma20) + ")");
    o.push("· 횡보: " + (K ? K.hold : 5) + "거래일 안에 후속 움직임이 없으면 기준 시점에 재평가 → 기간 손절");
    o.push("· 하락: " + (K ? L(K.stop) + "원" : "손절선") + " 이탈 시 계획대로 손절, 당일 재진입 금지");
    return o.join("\n");
  }
  function renderPlan() { var R = S.R; if (!R || !R.ok || !R.verdict) { $("plan").textContent = ""; return; } $("plan").textContent = buildPlan(); $("plan-msg").textContent = ""; }

  // ── 기준일 이동·가림 훈련(B1 34장 · B2 31장) ──────────────────
  function viewTo(k) { var f = S.full, n = Math.min(f.t.length, k), r = {}; Object.keys(f).forEach(function (key) { r[key] = Array.isArray(f[key]) ? f[key].slice(0, n) : f[key]; }); return r; }
  function renderAsof() {
    var f = S.full, n = f.t.length, i = S.asof == null ? n - 1 : S.asof, past = S.asof != null;
    $("asof").innerHTML = '<span class="sub">판독 기준일</span>' +
      '<button class="chip" data-a="-20">◀ 20일</button><button class="chip" data-a="-5">◀ 5일</button><button class="chip" data-a="-1">◀ 1일</button>' +
      '<b class="num">' + ts(f.t[i]) + "</b>" +
      '<button class="chip" data-a="1"' + (past ? "" : " disabled") + ">다음 봉 열기 ▶</button>" + '<button class="chip" data-a="last"' + (past ? "" : " disabled") + ">최신으로</button>" +
      '<button class="chip" data-a="rand">이 종목 무작위 과거 시점</button><button class="chip" data-a="blind" aria-pressed="' + (S.blind ? "true" : "false") + '">가림 훈련: 무작위 종목·시점</button>' +
      (past ? '<span class="sub" style="flex-basis:100%">과거 시점에서는 그날까지의 일봉만으로 다시 판독합니다. 업종 비교와 시장 내 순위는 당시 자료가 없어 빠지고, 시장 폭은 최근 약 1년 범위에서만 나옵니다.</span>' : "");
    if (!renderAsof.bound) {
      renderAsof.bound = true;
      $("asof").addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b || b.disabled) return; var a = b.dataset.a, f = S.full, n = f.t.length, cur = S.asof == null ? n - 1 : S.asof;
        if (a === "last") { S.asof = null; S.blind = false; }
        else if (a === "rand") { S.asof = randIdx(n); }
        else if (a === "blind") { startBlind(); return; }
        else { S.asof = cur + (+a); if (S.asof >= n - 1) S.asof = null; }
        applyAsof();
      });
      $("outcome").addEventListener("click", function (e) { if (e.target.closest("button")) { S.reveal = true; renderStock(); } });
      $("plan-copy").addEventListener("click", function () {
        var txt = $("plan").textContent, done = function (ok) { $("plan-msg").textContent = ok ? "복사했습니다." : "복사가 막혀 있습니다. 아래 글을 직접 선택해 복사해 주세요."; };
        try { navigator.clipboard.writeText(txt).then(function () { done(true); }, function () { done(false); }); } catch (err) { done(false); }
      });
    }
  }
  function randIdx(n) { var lo = Math.min(n - 30, 260), hi = n - 26; return hi <= lo ? Math.max(60, n - 30) : lo + Math.floor(Math.random() * (hi - lo)); }
  function startBlind() {
    var pool = S.list.rows.filter(function (r) { return r[2] !== "ETF" && r[8] >= 50 && (!PREVIEW || (S.list.pmap || {})[r[0]] != null); });
    if (!pool.length) return;
    var r = pool[Math.floor(Math.random() * pool.length)];
    S.blindStart = true; S.blind = true; S.nextAsof = "rand"; loadStock(r[0]);
  }
  function renderOutcome() {
    var el = $("outcome"), f = S.full; if (!f || S.asof == null) { el.innerHTML = ""; el.hidden = true; return; }
    el.hidden = false;
    var i = S.asof, n = f.t.length, K = S.calc, fw = Math.min(20, n - 1 - i);
    if (!S.reveal) { el.innerHTML = '<h2>이후 결과</h2><div class="sub">다음 봉을 열기 전에 위 계산기에서 매수 상한·손절·목표·수량(또는 관망)을 먼저 정해 잠급니다. 계획을 적은 뒤 결과를 엽니다.</div><p><button class="btn">결과 열기 (이후 ' + fw + "거래일)</button></p>"; return; }
    var hi = -Infinity, lo = Infinity, k; for (k = i + 1; k <= i + fw; k++) { if (f.h[k] > hi) hi = f.h[k]; if (f.l[k] < lo) lo = f.l[k]; }
    var c0 = f.c[i], rows = [["종목", f.name + " (" + f.code + ")"], ["판단 시점", ts(f.t[i]) + " 종가 " + Math.round(c0).toLocaleString("ko-KR")], ["이후 " + fw + "거래일", "최고 " + F.pct((hi / c0 - 1) * 100) + " / 최저 " + F.pct((lo / c0 - 1) * 100) + " / 마지막 종가 " + F.pct((f.c[i + fw] / c0 - 1) * 100)]];
    var msg = "";
    if (K && fw >= 1) {
      var o1 = f.o[i + 1];
      if (o1 > K.entry) msg = "다음 날 시가 " + Math.round(o1).toLocaleString("ko-KR") + "원이 매수 상한 " + Math.round(K.entry).toLocaleString("ko-KR") + "원보다 높게 시작 → 계획대로면 보냅니다(미체결).";
      else {
        var buy = o1, res = null;
        for (k = i + 1; k <= i + fw && !res; k++) {
          var day = k - i, sHit = f.l[k] <= K.stop, tHit = K.target > buy && f.h[k] >= K.target;
          if (sHit) res = { d: day, px: Math.min(f.o[k], K.stop), why: tHit ? "같은 봉에서 손절가·목표가 모두 닿음 — 순서를 알 수 없어 손절로 처리" : (f.o[k] < K.stop ? "시가 갭 하락으로 손절가 아래 체결" : "손절") };
          else if (tHit) res = { d: day, px: Math.max(f.o[k], K.target), why: "목표가 도달" };
          else if (day >= K.hold && k + 1 <= i + fw) res = { d: day + 1, px: f.o[k + 1], why: K.hold + "거래일 정체 → 다음 날 시가 기간 손절" };
        }
        if (!res) res = { d: fw, px: f.c[i + fw], why: "관찰 구간 끝까지 보유(미청산 평가)" };
        var pnl = res.px - buy - K.cost, R1 = pnl / K.per;
        msg = "시가 " + Math.round(buy).toLocaleString("ko-KR") + "원 체결 가정 → " + res.d + "일째 " + res.why + " (" + Math.round(res.px).toLocaleString("ko-KR") + "원). 주당 " + (pnl >= 0 ? "+" : "") + Math.round(pnl).toLocaleString("ko-KR") + "원, 허용 손실 대비 " + (R1 >= 0 ? "+" : "") + F.num(R1, 2) + "배" + (K.q ? ", " + K.q.toLocaleString("ko-KR") + "주 기준 " + (pnl >= 0 ? "+" : "") + Math.round(pnl * K.q).toLocaleString("ko-KR") + "원" : "") + ".";
      }
    } else if (!K) msg = "손절선을 적지 않아 계획 결과는 계산하지 않았습니다(관망 선택).";
    rows.push(["내 계획대로였다면", msg]);
    el.innerHTML = '<h2>이후 결과</h2><div class="tw"><table><tbody>' + rows.map(function (r) { return "<tr><th>" + r[0] + '</th><td style="white-space:normal">' + esc(r[1]) + "</td></tr>"; }).join("") + '</tbody></table></div><p class="note">한 번의 결과로 판단의 질을 정하지 않습니다. 손익과 별개로 "적어 둔 규칙을 지켰는가"를 따로 채점하고, 계획대로 난 손실과 계획 없이 난 이익을 구분합니다. 일봉 안에서 고가와 저가 중 무엇이 먼저였는지는 알 수 없어 불리한 쪽으로 계산했습니다.</p>';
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
    // 상대강도 분류: 소속 시장 지수 대비·업종(구성 종목 수익률 중앙값) 대비 초과수익률
    var per = S.fper || 60, pk = { 20: 0, 60: 1, 120: 2, 252: 3 }[per], ip = { KOSPI: idxRet("KOSPI", per), KOSDAQ: idxRet("KOSDAQ", per) }, secs = S.market.sectors || {};
    function exM(r) { var b = ip[r[2] === "KOSDAQ" ? "KOSDAQ" : "KOSPI"], x = r[10][pk]; return x == null || b == null ? null : x - b; }
    function exS(r) { if (r[2] === "ETF" || per === 252) return null; var q = secs[r[3]], x = r[10][pk]; return !q || q["r" + per] == null || x == null ? null : x - q["r" + per]; }
    var sel = $("f-sec");
    if (!sel.options.length) {
      var cnt = {}; S.list.rows.forEach(function (r) { if (r[2] !== "ETF" && r[3]) cnt[r[3]] = (cnt[r[3]] || 0) + 1; });
      sel.innerHTML = '<option value="">업종 전체</option>' + Object.keys(cnt).sort(function (a, b) { var x = secs[a] && secs[a].r60, y = secs[b] && secs[b].r60; return (y == null ? -1e9 : y) - (x == null ? -1e9 : x); }).map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + " (" + cnt[k] + (secs[k] && secs[k].r60 != null ? " · 60일 " + F.pct(secs[k].r60) : "") + ")</option>"; }).join("");
    }
    var fcls = S.fcls || "all", fsec = sel.value, mj = !!S.fmj, mjReady = S.list.cols && S.list.cols.indexOf("mj") >= 0;
    $("f-mjnote").hidden = !mj; $("f-mjflat").hidden = !mj;
    var mjflat = $("f-mjflat").getAttribute("aria-pressed") === "true";
    var rows = S.list.rows.filter(function (r) {
      if (mj && (!r[11] || (r[2] === "ETF" && S.fmk !== "ETF") || (mjflat && !(r[11][8] <= 15)))) return false;
      if (S.fmk !== "ALL" && r[2] !== S.fmk) return false;
      if (r[8] < minVal) return false;
      if (types.length && types.indexOf(r[7]) < 0) return false;
      if (top && (r[9][1] == null || 100 - r[9][1] > top)) return false;
      if (fsec && r[3] !== fsec) return false;
      if (fcls !== "all") {
        var a = exM(r), b = exS(r);
        if (fcls === "mkt" && !(a > 0)) return false;
        if (fcls === "sec" && !(b > 0)) return false;
        if (fcls === "both" && !(a > 0 && b > 0)) return false;
        if (fcls === "mktonly" && !(a > 0 && b != null && b <= 0)) return false;
        if (fcls === "seconly" && !(b > 0 && a != null && a <= 0)) return false;
        if (fcls === "weak" && !(a != null && a <= 0 && b != null && b <= 0)) return false;
      }
      if (gate) { var base = ir[r[2] === "KOSDAQ" ? "KOSDAQ" : "KOSPI"]; if (r[10][1] == null || base == null || r[10][1] - base <= 0 || !r[7] || r[7][0] !== "1" || r[8] < 20) return false; }
      return true;
    });
    var so = S.fsort, get = { name: function (r) { return r[1]; }, close: function (r) { return r[4]; }, chg: function (r) { return r[5]; }, r20: function (r) { return r[10][0]; }, r60: function (r) { return r[10][1]; }, r120: function (r) { return r[10][2]; }, rs: function (r) { return r[9][1]; }, exm: exM, exs: exS, val: function (r) { return r[8]; }, type: function (r) { return r[7] || ""; }, mjs: function (r) { return r[11] && r[11][0]; }, mjbw: function (r) { return r[11] && r[11][1]; }, mjadx: function (r) { return r[11] && r[11][2]; }, mjrsi: function (r) { return r[11] && r[11][3]; }, mje20: function (r) { return r[11] && r[11][4]; }, mje60: function (r) { return r[11] && r[11][5]; }, mjtr: function (r) { return r[11] && r[11][6]; }, mjdd: function (r) { return r[11] && r[11][7]; }, mjrng: function (r) { return r[11] && r[11][8]; } }[so.k] || function (r) { return r[8]; };
    rows.sort(function (a, b) { var x = get(a), y = get(b); if (x == null) return 1; if (y == null) return -1; return (typeof x === "string" ? x.localeCompare(y) : x - y) * so.dir; });
    var nb = fcls === "all" ? "" : " · 비교 기준: " + (per === 252 ? "1년" : per + "거래일") + " 수익률, 코스피 " + (ip.KOSPI == null ? "-" : F.pct(ip.KOSPI)) + " / 코스닥 " + (ip.KOSDAQ == null ? "-" : F.pct(ip.KOSDAQ)) + (per === 252 ? " · 1년은 업종 자료가 없어 업종 비교는 빠집니다" : "");
    $("f-sum").textContent = rows.length.toLocaleString("ko-KR") + "종목 (" + ts(S.list.asof) + " 종가 기준)" + nb + (rows.length > 300 ? " — 위에서 300개만 표시" : "");
    function th(k, l, r) { return '<th class="' + (r ? "r" : "") + '"><button data-k="' + k + '">' + l + (so.k === k ? (so.dir < 0 ? " ▼" : " ▲") : "") + "</button></th>"; }
    if (mj) {
      var kp = idxRet("KOSPI", 20), kq = idxRet("KOSDAQ", 20);
      $("f-sum").textContent = rows.length.toLocaleString("ko-KR") + "종목 (" + ts(S.list.asof) + " 종가 기준) · 명재종목" + (mjflat ? " · 1자 횡보만" : "") + " · 20거래일 지수 수익률: 코스피 " + (kp == null ? "-" : F.pct(kp)) + " / 코스닥 " + (kq == null ? "-" : F.pct(kq)) + (rows.length > 300 ? " — 위에서 300개만 표시" : "");
      $("f-body").innerHTML = !mjReady ? '<div class="empty">명재종목 분류는 다음 수집(평일 장 마감 뒤)부터 표시됩니다.</div>' : rows.length ? "<table><thead><tr>" + th("name", "종목") + "<th>업종</th>" + th("close", "종가", 1) + th("chg", "등락", 1) + th("type", "위치") + th("mjs", "명재 점수", 1) + th("mjbw", "밴드폭 순위", 1) + th("mjadx", "ADX", 1) + th("mjrsi", "RSI", 1) + th("mje20", "20일 지수 대비", 1) + th("mje60", "60일 지수 대비", 1) + th("mjtr", "20일 고가까지", 1) + th("mjrng", "20일 종가 폭", 1) + th("mjdd", "1년 고점 대비", 1) + "<th>60일 저점</th>" + th("val", "거래대금(억)", 1) + "</tr></thead><tbody>" +
        rows.slice(0, 300).map(function (r) { var m = r[11]; return '<tr class="pick" data-c="' + r[0] + '"><td>' + esc(r[1]) + ' <small class="sub num">' + r[0] + "</small></td><td class=\"sub\">" + esc(r[2] === "ETF" ? "ETF" : (r[3] || "").slice(0, 14)) + '</td><td class="r num">' + Math.round(r[4]).toLocaleString("ko-KR") + '</td><td class="r num ' + cls(r[5]) + '">' + F.pct(r[5], 2) + "</td><td>" + typeBadge(r[7]) + '</td><td class="r num"><b>' + m[0] + '</b></td><td class="r num">하위 ' + Math.max(1, m[1]) + '%</td><td class="r num">' + F.num(m[2], 1) + '</td><td class="r num">' + F.num(m[3], 0) + '</td><td class="r num ' + cls(m[4]) + '">' + F.pct(m[4]) + 'p</td><td class="r num ' + cls(m[5]) + '">' + (m[5] == null ? "-" : F.pct(m[5]) + "p") + '</td><td class="r num">' + (m[6] <= 0 ? "넘음" : F.pct(m[6])) + '</td><td class="r num">' + F.num(m[8], 1) + '%</td><td class="r num">' + F.pct(m[7]) + '</td><td class="sub">' + (m[9] ? "지킴" : "최근 10일 내 저점") + '</td><td class="r num">' + Math.round(r[8]).toLocaleString("ko-KR") + "</td></tr>"; }).join("") + "</tbody></table>" : '<div class="empty">조건에 맞는 종목이 없습니다. 시장을 전체로, 거래대금 제한을 낮추거나 1자 횡보 조건을 풀어 보세요.</div>';
      return;
    }
    $("f-body").innerHTML = rows.length ? "<table><thead><tr>" + th("name", "종목") + "<th>업종</th>" + th("close", "종가", 1) + th("chg", "등락", 1) + th("type", "위치") + th("r20", "20일", 1) + th("r60", "60일", 1) + th("r120", "120일", 1) + th("exm", (per === 252 ? "1년" : per + "일") + " 지수 대비", 1) + th("exs", (per === 252 ? "1년" : per + "일") + " 업종 대비", 1) + th("rs", "60일 순위", 1) + th("val", "거래대금(억)", 1) + "</tr></thead><tbody>" +
      rows.slice(0, 300).map(function (r) { return '<tr class="pick" data-c="' + r[0] + '"><td>' + esc(r[1]) + ' <small class="sub num">' + r[0] + "</small></td><td class=\"sub\">" + esc(r[2] === "ETF" ? "ETF" : (r[3] || "").slice(0, 14)) + '</td><td class="r num">' + Math.round(r[4]).toLocaleString("ko-KR") + '</td><td class="r num ' + cls(r[5]) + '">' + F.pct(r[5], 2) + "</td><td>" + typeBadge(r[7]) + '</td><td class="r num ' + cls(r[10][0]) + '">' + F.pct(r[10][0]) + '</td><td class="r num ' + cls(r[10][1]) + '">' + F.pct(r[10][1]) + '</td><td class="r num ' + cls(r[10][2]) + '">' + F.pct(r[10][2]) + '</td><td class="r num ' + cls(exM(r)) + '">' + (exM(r) == null ? "-" : F.pct(exM(r)) + "p") + '</td><td class="r num ' + cls(exS(r)) + '">' + (exS(r) == null ? "-" : F.pct(exS(r)) + "p") + '</td><td class="r num">' + (r[9][1] == null ? "-" : "상위 " + F.num(Math.max(0.1, 100 - r[9][1]), 0) + "%") + '</td><td class="r num">' + Math.round(r[8]).toLocaleString("ko-KR") + "</td></tr>"; }).join("") + "</tbody></table>" : '<div class="empty">조건에 맞는 종목이 없습니다. 조건을 하나씩 풀어 보세요.</div>';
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
    ["c-acct", "c-risk", "c-wcap", "c-gap", "c-hold", "c-entry", "c-stop", "c-cost", "c-target"].forEach(function (id) { $(id).addEventListener("input", calc); });
    $("c-stopsel").addEventListener("change", function () { var k = this.value; if (k !== "x" && S.R.stops[k]) $("c-stop").value = tick(S.R.stops[k].price); calc(); });
    $("c-stop").addEventListener("input", function () { $("c-stopsel").value = "x"; });
    seg("mk", function (v) { S.mk = v; renderMarket(); });
    seg("f-mk", function (v) { S.fmk = v; renderScreen(); });
    function press(id, v) { [].forEach.call($(id).querySelectorAll("button"), function (x) { x.setAttribute("aria-pressed", x.dataset.v === String(v) ? "true" : "false"); }); }
    seg("f-per", function (v) { S.fper = +v; if (S.fper === 252 && ["all", "mkt"].indexOf(S.fcls || "all") < 0) { S.fcls = "mkt"; press("f-cls", "mkt"); S.fsort = { k: "exm", dir: -1 }; } renderScreen(); });
    seg("f-cls", function (v) { S.fcls = v; if (S.fper === 252 && ["all", "mkt"].indexOf(v) < 0) { S.fper = 60; press("f-per", 60); } if (v !== "all" && ["exm", "exs"].indexOf(S.fsort.k) < 0) S.fsort = { k: v === "sec" || v === "seconly" ? "exs" : "exm", dir: v === "weak" ? 1 : -1 }; renderScreen(); });
    $("f-sec").addEventListener("change", renderScreen);
    $("f-val").addEventListener("change", renderScreen); $("f-rs").addEventListener("change", renderScreen);
    $("f-gate").addEventListener("click", function () { this.setAttribute("aria-pressed", this.getAttribute("aria-pressed") === "true" ? "false" : "true"); renderScreen(); });
    $("f-mj").addEventListener("click", function () { location.hash = S.fmj ? "#screen" : "#mj"; });
    $("f-mjflat").addEventListener("click", function () { this.setAttribute("aria-pressed", this.getAttribute("aria-pressed") === "true" ? "false" : "true"); renderScreen(); });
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
