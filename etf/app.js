(function(){
"use strict";
var D={}, S={dEtf:0, dAll:false, tab:"kosdaq", rc:"all", period:"3m", wEtf:0, wSel:null, wKind:"all", hEtf:0, q:""};
var COLORS=["--s1","--s2","--s3","--s4","--s5","--s6","--s7"];
var $=function(id){return document.getElementById(id);};
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function md(d){return d.slice(5,7)+"."+d.slice(8,10);}
function ymd(d){return d.slice(2,4)+"."+d.slice(5,7)+"."+d.slice(8,10);}
function pct(v,dg){ if(v===null||v===undefined||isNaN(v)) return '<span class="flat num">–</span>'; var c=v>0?"up":v<0?"down":"flat"; var a=v>0?"▲":v<0?"▼":""; return '<span class="num '+c+'">'+a+Math.abs(v).toFixed(dg===undefined?2:dg)+'%</span>'; }
function wt(v){return '<span class="num">'+Number(v).toFixed(2)+'%</span>';}
function tag(k){return '<span class="tag '+(k==="편입"?"in":"out")+'">'+k+'</span>';}
function cur(){return D[S.tab];}
function setPressed(box,attr,val){ Array.prototype.forEach.call(box.querySelectorAll("button"),function(b){b.setAttribute("aria-pressed", b.getAttribute(attr)===String(val)?"true":"false");}); }
function shiftDate(iso,days,months){ var d=new Date(iso+"T00:00:00Z"); if(months) d.setUTCMonth(d.getUTCMonth()-months); if(days) d.setUTCDate(d.getUTCDate()-days); return d.toISOString().slice(0,10); }
function cssVar(n){return getComputedStyle(document.documentElement).getPropertyValue(n).trim();}

/* ---------- generic line chart ---------- */
function lineChart(el,cfg){
  var W=Math.max(300,el.clientWidth||600), H=Math.round(Math.min(340,Math.max(220,W*0.5)));
  var m={l:46,r:12,t:10,b:24}, iw=W-m.l-m.r, ih=H-m.t-m.b, n=cfg.x.length;
  var lo=Infinity, hi=-Infinity;
  cfg.series.forEach(function(s){s.vals.forEach(function(v){ if(v!==null&&v!==undefined){ if(v<lo)lo=v; if(v>hi)hi=v; } });});
  if(!isFinite(lo)){ el.innerHTML='<div class="empty">표시할 데이터가 없습니다.</div>'; return; }
  if(cfg.zero){ lo=Math.min(lo,0); hi=Math.max(hi,0); }
  if(hi===lo){ hi+=1; lo-=1; }
  var pad=(hi-lo)*0.06; lo-=pad; hi+=pad; if(cfg.floor0&&lo<0) lo=0;
  var step=niceStep((hi-lo)/4), t0=Math.ceil(lo/step)*step, ticks=[];
  for(var t=t0;t<=hi+1e-9;t+=step) ticks.push(Math.round(t*1e6)/1e6);
  var X=function(i){return m.l+(n<=1?iw/2:iw*i/(n-1));}, Y=function(v){return m.t+ih*(1-(v-lo)/(hi-lo));};
  var grid=cssVar("--line"), ink=cssVar("--ink");
  var h='<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" role="img" aria-label="'+esc(cfg.label||"차트")+'">';
  ticks.forEach(function(t){ var y=Y(t); h+='<line x1="'+m.l+'" x2="'+(W-m.r)+'" y1="'+y+'" y2="'+y+'" stroke="'+grid+'" stroke-width="'+(cfg.zero&&t===0?1.6:1)+'"/><text x="'+(m.l-6)+'" y="'+(y+4)+'" text-anchor="end">'+cfg.fmt(t)+'</text>'; });
  var nx=Math.min(5,n), used={};
  for(var k=0;k<nx;k++){ var i=nx===1?0:Math.round((n-1)*k/(nx-1)); if(used[i]) continue; used[i]=1; var anchor=k===0?"start":(k===nx-1?"end":"middle"); h+='<text x="'+X(i)+'" y="'+(H-6)+'" text-anchor="'+anchor+'">'+ymd(cfg.x[i])+'</text>'; }
  cfg.series.forEach(function(s){
    var d="", pen=false, last=null;
    s.vals.forEach(function(v,i){ if(v===null||v===undefined){pen=false;return;} d+=(pen?"L":"M")+X(i).toFixed(1)+" "+Y(v).toFixed(1); pen=true; last=[i,v]; });
    var col=cssVar(s.color);
    h+='<path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="'+(s.bold?2.4:1.7)+'" stroke-linejoin="round"'+(s.dash?' stroke-dasharray="5 4"':'')+'/>';
    if(last) h+='<circle cx="'+X(last[0])+'" cy="'+Y(last[1])+'" r="3.2" fill="'+col+'"/>';
  });
  h+='<line class="vl" x1="0" x2="0" y1="'+m.t+'" y2="'+(m.t+ih)+'" stroke="'+ink+'" stroke-width="1" opacity="0"/>';
  h+='<rect x="'+m.l+'" y="'+m.t+'" width="'+iw+'" height="'+ih+'" fill="transparent"/></svg><div class="tip"></div>';
  el.innerHTML=h;
  var svg=el.querySelector("svg"), vl=el.querySelector(".vl"), tip=el.querySelector(".tip");
  function move(ev){
    var r=svg.getBoundingClientRect(), px=(ev.clientX-r.left)*(W/r.width);
    var i=n<=1?0:Math.round((px-m.l)/iw*(n-1)); i=Math.max(0,Math.min(n-1,i));
    vl.setAttribute("x1",X(i)); vl.setAttribute("x2",X(i)); vl.setAttribute("opacity",".35");
    var rows=cfg.series.map(function(s){return [s.name,s.vals[i],s.color];}).filter(function(a){return a[1]!==null&&a[1]!==undefined;}).sort(function(a,b){return b[1]-a[1];});
    tip.innerHTML='<b class="num">'+ymd(cfg.x[i])+'</b>'+rows.map(function(a){return '<div><span><span class="dot" style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px;background:var('+a[2]+')"></span>'+esc(a[0])+'</span><span class="num">'+cfg.fmt(a[1],true)+'</span></div>';}).join("");
    tip.style.display="block";
    var left=X(i)*(r.width/W)+12; if(left+tip.offsetWidth>r.width) left=X(i)*(r.width/W)-tip.offsetWidth-12;
    tip.style.left=Math.max(0,left)+"px"; tip.style.top="8px";
  }
  svg.addEventListener("pointermove",move); svg.addEventListener("pointerdown",move);
  svg.addEventListener("pointerleave",function(){tip.style.display="none";vl.setAttribute("opacity","0");});
}
function niceStep(raw){ var p=Math.pow(10,Math.floor(Math.log10(raw))), f=raw/p; return (f<=1?1:f<=2?2:f<=5?5:10)*p; }

/* ---------- 1. recent week ---------- */
function recentRows(){
  var t=cur(), from=shiftDate(t.asOf,6), rows=[];
  t.weights.forEach(function(w){ w.changes.forEach(function(c){ if(c[0]>=from) rows.push({d:c[0],etf:w.short,k:c[1],n:c[2],w:c[3]}); }); });
  rows.sort(function(a,b){return a.d<b.d?1:a.d>b.d?-1:(a.etf<b.etf?-1:a.etf>b.etf?1:(a.k<b.k?1:-1));});
  return {from:from,rows:rows};
}
function renderRecent(){
  var t=cur(), R=recentRows(), etfs={}; R.rows.forEach(function(r){etfs[r.etf]=1;});
  $("recent-sub").textContent=md(R.from)+" ~ "+md(t.asOf)+" · 액티브 ETF "+Object.keys(etfs).length+"종 · "+R.rows.length+"건";
  var g={}; R.rows.forEach(function(r){ var k=r.n+"|"+r.k; (g[k]=g[k]||{}); g[k][r.etf]=1; });
  var multi=Object.keys(g).map(function(k){return [k.split("|")[0],k.split("|")[1],Object.keys(g[k]).length];}).filter(function(a){return a[2]>=2;}).sort(function(a,b){return b[2]-a[2];});
  $("recent-multi").innerHTML=multi.length?('<span class="sub">복수 ETF 동시 변동</span>'+multi.map(function(a){return '<span class="m"><b>'+esc(a[0])+'</b> '+a[1]+' '+a[2]+'곳</span>';}).join("")):'<span class="sub">복수 ETF 동시 변동 없음</span>';
  var rows=R.rows.filter(function(r){return S.rc==="all"||r.k===S.rc;});
  $("recent-body").innerHTML=rows.length?('<table><thead><tr><th>기준일</th><th>ETF</th><th>구분</th><th>종목</th><th class="r">비중</th></tr></thead><tbody>'+rows.map(function(r){return '<tr><td class="num">'+md(r.d)+'</td><td>'+esc(r.etf)+'</td><td>'+tag(r.k)+'</td><td><b>'+esc(r.n)+'</b></td><td class="r">'+wt(r.w)+'</td></tr>';}).join("")+'</tbody></table>'):'<div class="empty">해당하는 변동이 없습니다.</div>';
}

/* ---------- 2. returns ---------- */
function renderRet(){
  var t=cur(), start=S.period==="1m"?shiftDate(t.asOf,0,1):S.period==="3m"?shiftDate(t.asOf,0,3):"0000-00-00";
  var set={}; t.prices.forEach(function(p){p.rows.forEach(function(r){ if(r[0]>=start) set[r[0]]=1; });});
  var xs=Object.keys(set).sort(), idx={}; xs.forEach(function(d,i){idx[d]=i;});
  var series=t.prices.map(function(p,i){
    var vals=xs.map(function(){return null;}), base=null, isIdx=/지수$/.test(p.name);
    p.rows.forEach(function(r){ if(r[0]<start) return; if(base===null) base=r[1]; vals[idx[r[0]]]=(r[1]/base-1)*100; });
    var last=null; for(var k=vals.length-1;k>=0;k--){ if(vals[k]!==null){last=vals[k];break;} }
    return {name:p.short,color:COLORS[i%COLORS.length],vals:vals,last:last,dash:isIdx,bold:isIdx};
  });
  $("ret-sub").textContent=xs.length?(ymd(xs[0])+" 종가 대비"):"";
  lineChart($("ret-chart"),{x:xs,series:series,zero:true,label:"수익률 추이",fmt:function(v,full){return (full?(v>0?"+":""):"")+v.toFixed(full?1:0)+"%";}});
  var rk=series.slice().filter(function(s){return s.last!==null;}).sort(function(a,b){return b.last-a.last;});
  $("ret-rank").innerHTML=rk.map(function(s){return '<li><span><span class="dot" style="display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;background:var('+s.color+')"></span>'+esc(s.name)+'</span>'+pct(s.last,1)+'</li>';}).join("");
}

/* ---------- 3. weights ---------- */
function wtDefault(w){ var last=w.dates.length-1; return w.stocks.map(function(s,i){return [i,s[1][last]||0];}).sort(function(a,b){return b[1]-a[1];}).slice(0,7).map(function(a){return a[0];}); }
function renderWt(){
  var t=cur(); if(S.wEtf>=t.weights.length) S.wEtf=0;
  var w=t.weights[S.wEtf]; if(!S.wSel) S.wSel=wtDefault(w);
  $("wt-etf").innerHTML=t.weights.map(function(x,i){return '<button type="button" class="chip" data-i="'+i+'" aria-pressed="'+(i===S.wEtf)+'">'+esc(x.short)+' <span class="num">'+x.dates.length+'일</span></button>';}).join("");
  $("wt-sub").textContent=w.name+" · "+ymd(w.dates[0])+" ~ "+ymd(w.dates[w.dates.length-1]);
  var last=w.dates.length-1, order=w.stocks.map(function(s,i){ var mx=0; s[1].forEach(function(v){if(v>mx)mx=v;}); return {i:i,n:s[0],now:s[1][last],mx:mx}; }).sort(function(a,b){return (b.now||0)-(a.now||0)||b.mx-a.mx;});
  var q=S.q.trim().toLowerCase(); var shown=order.filter(function(o){ return S.wSel.indexOf(o.i)>=0 || (q? o.n.toLowerCase().indexOf(q)>=0 : false); });
  var rest=order.filter(function(o){return shown.indexOf(o)<0;}).slice(0,q?0:Math.max(0,24-shown.length));
  $("wt-stocks").innerHTML=shown.concat(rest).map(function(o){ var on=S.wSel.indexOf(o.i), col=on>=0?COLORS[on%COLORS.length]:null; return '<button type="button" class="chip" data-s="'+o.i+'" aria-pressed="'+(on>=0)+'">'+(col?'<span class="dot" style="background:var('+col+')"></span>':'')+esc(o.n)+(o.now?'':' <span class="sub">편출 (최고 '+o.mx.toFixed(1)+'%)</span>')+'</button>'; }).join("");
  var series=S.wSel.map(function(si,k){ var s=w.stocks[si]; return {name:s[0],color:COLORS[k%COLORS.length],vals:s[1].map(function(v){return (v===null||v===0)?null:v;})}; });
  lineChart($("wt-chart"),{x:w.dates,series:series,floor0:true,label:"비중 추이",fmt:function(v,full){return v.toFixed(full?2:(v%1?1:0))+"%";}});
  var ch=w.changes.filter(function(c){return S.wKind==="all"||c[1]===S.wKind;});
  $("wt-chg-sub").textContent="편입·편출 "+w.changes.length+"건 ("+ymd(w.dates[0])+" 이후)";
  $("wt-chg").innerHTML=ch.length?('<table><tbody>'+ch.map(function(c){return '<tr><td class="num">'+ymd(c[0])+'</td><td>'+tag(c[1])+'</td><td><b>'+esc(c[2])+'</b></td><td class="r">'+wt(c[3])+'</td></tr>';}).join("")+'</tbody></table>'):'<div class="empty">기록된 편입·편출이 없습니다.</div>';
  setPressed($("wt-filter"),"data-v",S.wKind);
}

/* ---------- 4. ETF table ---------- */
function renderEtf(){
  var t=cur();
  $("etf-body").innerHTML='<table><thead><tr><th>ETF</th><th>운용사</th><th class="r">시가총액</th><th class="r">1일</th><th class="r">1주</th><th class="r">1개월</th><th class="r">3개월</th><th class="r">종목 수</th><th>상장일</th></tr></thead><tbody>'+
    t.etfs.map(function(e){return '<tr><td><b>'+esc(e.name)+'</b> <span class="sub num">'+esc(e.code)+'</span></td><td>'+esc(e.issuer)+'</td><td class="r num">'+Number(e.cap).toLocaleString("ko-KR")+'</td><td class="r">'+pct(e.day)+'</td><td class="r">'+pct(e.w1)+'</td><td class="r">'+pct(e.m1)+'</td><td class="r">'+pct(e.m3)+'</td><td class="r num">'+e.total+'</td><td class="num">'+e.listed.slice(2,4)+"."+e.listed.slice(4,6)+"."+e.listed.slice(6,8)+'</td></tr>';}).join("")+'</tbody></table>';
}

/* ---------- 5. common + movers ---------- */
function renderCommon(){
  var t=cur(), rows=t.common.filter(function(c){return c[2]>=2;});
  $("common-sub").textContent="ETF "+t.etfs.length+"종 기준 · 중복 편입 "+rows.length+"종목";
  $("common-body").innerHTML='<table><thead><tr><th>종목</th><th class="r">보유 ETF</th><th class="r">평균 비중</th><th class="r">등락</th></tr></thead><tbody>'+rows.map(function(c){return '<tr><td><b>'+esc(c[0])+'</b> <span class="sub num">'+esc(c[1])+'</span></td><td class="r num">'+c[2]+' / '+t.etfs.length+'</td><td class="r">'+wt(c[3])+'</td><td class="r">'+pct(c[4])+'</td></tr>';}).join("")+'</tbody></table>';
  var seen={}, all=[]; t.etfs.forEach(function(e){e.h.forEach(function(h){ if(!h[1]||seen[h[1]]) return; seen[h[1]]=1; all.push(h); });});
  var moving=all.filter(function(h){return h[4];});
  if(!moving.length){ $("movers-body").innerHTML='<div class="empty">이번 수집에서는 종목별 등락률을 가져오지 못했습니다.</div>'; return; }
  var up=moving.slice().sort(function(a,b){return b[4]-a[4];}).slice(0,8), dn=moving.slice().sort(function(a,b){return a[4]-b[4];}).slice(0,8);
  var li=function(h){return '<li><span>'+esc(h[0])+'</span>'+pct(h[4])+'</li>';};
  $("movers-body").innerHTML='<ul class="rank">'+up.map(li).join("")+'</ul><div style="height:10px"></div><ul class="rank">'+dn.map(li).join("")+'</ul>';
}

/* ---------- 6. holdings ---------- */
function renderHold(){
  var t=cur(); if(S.hEtf>=t.etfs.length) S.hEtf=0; var e=t.etfs[S.hEtf];
  $("hold-etf").innerHTML=t.etfs.map(function(x,i){return '<button type="button" class="chip" data-i="'+i+'" aria-pressed="'+(i===S.hEtf)+'">'+esc(x.short)+' <span class="num">'+x.total+'</span></button>';}).join("");
  var cnt={}; t.common.forEach(function(c){cnt[c[1]]=c[2];});
  var mx=0; e.h.forEach(function(h){if(h[2]>mx)mx=h[2];});
  $("hold-sub").textContent=e.name+" · "+e.total+"종목 · 기준일 "+ymd(t.asOf);
  $("hold-body").innerHTML='<table><thead><tr><th class="r">#</th><th>종목</th><th>비중</th><th class="r">수량</th><th class="r">보유 ETF</th><th class="r">등락</th></tr></thead><tbody>'+e.h.map(function(h,i){return '<tr><td class="r num">'+(i+1)+'</td><td><b>'+esc(h[0])+'</b> <span class="sub num">'+esc(h[1]||"")+'</span></td><td><span class="bar" style="width:'+Math.max(2,Math.round(h[2]/mx*90))+'px"></span>'+wt(h[2])+'</td><td class="r num">'+(h[3]===null||h[3]===undefined?"–":Number(h[3]).toLocaleString("ko-KR"))+'</td><td class="r num">'+(cnt[h[1]]?cnt[h[1]]+" / "+t.etfs.length:"–")+'</td><td class="r">'+(h[1]?pct(h[4]):'<span class="flat">–</span>')+'</td></tr>';}).join("")+'</tbody></table>';
}

/* ---------- search: stock x ETF weight matrix ---------- */
function renderSearch(){
  var q=S.q.trim().toLowerCase(), box=$("p-search"); if(!q){ box.hidden=true; return; }
  var t=cur(), map={};
  t.etfs.forEach(function(e,ei){ e.h.forEach(function(h){ if(h[0].toLowerCase().indexOf(q)<0 && String(h[1]).indexOf(q)<0) return; var k=h[1]||h[0]; (map[k]=map[k]||{n:h[0],c:h[1],w:{}}).w[ei]=h[2]; }); });
  var rows=Object.keys(map).map(function(k){return map[k];}).sort(function(a,b){return Object.keys(b.w).length-Object.keys(a.w).length;});
  box.hidden=false; $("search-sub").textContent=t.type+" 액티브 "+t.etfs.length+"종에서 "+rows.length+"종목";
  $("search-body").innerHTML=rows.length?('<table><thead><tr><th>종목</th>'+t.etfs.map(function(e){return '<th class="r">'+esc(e.short)+'</th>';}).join("")+'</tr></thead><tbody>'+rows.slice(0,60).map(function(r){return '<tr><td><b>'+esc(r.n)+'</b> <span class="sub num">'+esc(r.c||"")+'</span></td>'+t.etfs.map(function(e,ei){return '<td class="r">'+(r.w[ei]!==undefined?wt(r.w[ei]):'<span class="flat">–</span>')+'</td>';}).join("")+'</tr>';}).join("")+'</tbody></table>'):'<div class="empty">이 시장의 액티브 ETF 구성종목에 없는 종목입니다.</div>';
}

/* ---------- day-over-day holdings diff per ETF (shares per CU + weight) ---------- */
function nfmt(v){ return Number(v).toLocaleString("ko-KR",{maximumFractionDigits:2}); }
function renderDiff(){
  var t=cur(); if(!$("diff-body")) return; if(S.dEtf>=t.etfs.length) S.dEtf=0; var e=t.etfs[S.dEtf];
  $("diff-etf").innerHTML=t.etfs.map(function(x,i){return '<button type="button" class="chip" data-i="'+i+'" aria-pressed="'+(i===S.dEtf)+'">'+esc(x.short)+'</button>';}).join("");
  setPressed($("diff-filter"),"data-v",S.dAll?"all":"chg");
  if(!e.prev||!e.prev.h){ $("diff-sub").textContent=e.name; $("diff-sum").textContent=""; $("diff-body").innerHTML='<div class="empty">비교할 전일 구성종목 기록이 아직 없습니다. 다음 기준일 수집부터 표시됩니다.</div>'; return; }
  var pm={}, seen={}, rows=[], cnt={in:0,out:0,up:0,dn:0};
  e.prev.h.forEach(function(x){pm[x[0]]=x;});
  e.h.forEach(function(x){ seen[x[0]]=1; var o=pm[x[0]]; rows.push({n:x[0],c:x[1],cw:x[2],cs:x[3]||0,pw:o?o[1]:0,ps:o?(o[2]||0):0,was:!!o,is:true}); });
  e.prev.h.forEach(function(x){ if(!seen[x[0]]) rows.push({n:x[0],c:"",cw:0,cs:0,pw:x[1],ps:x[2]||0,was:true,is:false}); });
  rows.forEach(function(r){
    r.ds=r.cs-r.ps; r.dw=r.cw-r.pw; r.cls="flat"; r.cash=/현금/.test(r.n);
    if(r.cash){ r.st=Math.abs(r.dw)<0.005?"유지":(r.dw>0?"현금 증가":"현금 감소"); r.k=3; return; }
    if(!r.was){ r.st="신규 편입"; r.cls="up"; r.k=0; cnt.in++; }
    else if(!r.is){ r.st="편출"; r.cls="down"; r.k=1; cnt.out++; }
    else if(r.ds>0){ r.st="좌수 증가"; r.cls="up"; r.k=2; cnt.up++; }
    else if(r.ds<0){ r.st="좌수 감소"; r.cls="down"; r.k=2; cnt.dn++; }
    else { r.st="유지"; r.k=4; }
  });
  rows.sort(function(a,b){ return a.k-b.k || Math.abs(b.dw)-Math.abs(a.dw) || b.cw-a.cw; });
  var shown=S.dAll?rows:rows.filter(function(r){return r.k<3 || (r.cash&&r.st!=="유지");});
  $("diff-sub").textContent=e.name+" · "+ymd(e.prev.date)+" → "+ymd(e.asOf||t.asOf);
  $("diff-sum").textContent="신규 편입 "+cnt.in+" · 편출 "+cnt.out+" · 좌수 증가 "+cnt.up+" · 좌수 감소 "+cnt.dn+" · 전체 "+e.h.length+"종목";
  var dash='<span class="flat num">–</span>';
  $("diff-body").innerHTML=shown.length?('<table><thead><tr><th>종목</th><th class="r">전일 좌수</th><th class="r">현재 좌수</th><th class="r">좌수 증감</th><th class="r">전일 비중</th><th class="r">현재 비중</th><th class="r">비중 변동</th><th>상태</th></tr></thead><tbody>'+shown.map(function(r){
    var pc=(r.was&&r.is&&r.ps)?(" ("+(r.ds>0?"+":"")+(r.ds/r.ps*100).toFixed(1)+"%)"):"";
    var dsv=r.cash?dash:('<span class="num '+(r.ds>0?"up":r.ds<0?"down":"flat")+'">'+(r.ds>0?"+":"")+nfmt(r.ds)+pc+'</span>');
    var dwv='<span class="num '+(r.dw>0.004?"up":r.dw<-0.004?"down":"flat")+'">'+(r.dw>0?"+":"")+r.dw.toFixed(2)+'%p</span>';
    return '<tr><td><b>'+esc(r.n)+'</b> <span class="sub num">'+esc(r.c||"")+'</span></td><td class="r num">'+(r.was&&!r.cash?nfmt(r.ps):"–")+'</td><td class="r num">'+(r.is&&!r.cash?nfmt(r.cs):"–")+'</td><td class="r">'+dsv+'</td><td class="r">'+(r.was?wt(r.pw):dash)+'</td><td class="r">'+(r.is?wt(r.cw):dash)+'</td><td class="r">'+dwv+'</td><td><span class="'+r.cls+'">'+r.st+'</span></td></tr>';
  }).join("")+'</tbody></table>'):'<div class="empty">전일 대비 좌수가 바뀐 종목이 없습니다.</div>';
}

/* ---------- watchlist: day-over-day weight change across both markets ---------- */
var WATCH=[], WD=null;
function renderWatchAll(){
  var box=$("watch-body"), days=WD.days, cur=days[days.length-1], prev=days.length>=2?days[days.length-2]:null, failed={};
  (cur.failed||[]).forEach(function(c){failed[c]=1;});
  var html="", dash='<span class="flat num">–</span>';
  (WD.names||Object.keys(cur.stocks)).forEach(function(name){
    var c=cur.stocks[name]||[], p=prev?(prev.stocks[name]||[]):[], pm={}, seen={}, rows=[], cnt={in:0,out:0,up:0,dn:0}, tw=0;
    p.forEach(function(x){pm[x[0]]=x;});
    c.forEach(function(x){ seen[x[0]]=1; tw+=x[2]; var o=pm[x[0]]; rows.push({code:x[0],etf:x[1],cur:x[2],cs:x[3]||0,prev:o?o[2]:0,ps:o?(o[3]||0):0,was:!!o,is:true,has:!!prev}); });
    p.forEach(function(x){ if(!seen[x[0]]) rows.push({code:x[0],etf:x[1],cur:0,cs:0,prev:x[2],ps:x[3]||0,was:true,is:false,has:true,miss:!!failed[x[0]]}); });
    rows.forEach(function(r){
      r.d=r.cur-r.prev; r.ds=r.cs-r.ps; r.cls="flat";
      if(!r.has){ r.st="전일 기록 없음"; }
      else if(r.miss){ r.st="오늘 수집 실패"; }
      else if(!r.was){ r.st="신규 편입"; r.cls="up"; cnt.in++; }
      else if(!r.is){ r.st="편출"; r.cls="down"; cnt.out++; }
      else if(r.ds>0){ r.st="좌수 증가"; r.cls="up"; cnt.up++; }
      else if(r.ds<0){ r.st="좌수 감소"; r.cls="down"; cnt.dn++; }
      else { r.st="유지"; }
    });
    var rank=function(r){return r.st==="신규 편입"?0:r.st==="편출"?1:2;};
    rows.sort(function(a,b){return rank(a)-rank(b)||b.cur-a.cur||b.prev-a.prev;});
    var act=c.filter(function(x){return /액티브/.test(x[1]);}).length;
    var sum=c.length?(c.length+"개 ETF 보유 (액티브 "+act+") · 평균 비중 "+(tw/c.length).toFixed(2)+"%"+(prev?(" · 신규 편입 "+cnt.in+" · 편출 "+cnt.out+" · 좌수 증가 "+cnt.up+" · 좌수 감소 "+cnt.dn):"")):"보유 ETF 없음";
    html+='<div style="margin:14px 0 6px"><b style="font-size:15px">'+esc(name)+'</b> <span class="sub">'+sum+'</span></div>';
    if(!rows.length){ html+='<div class="empty" style="text-align:left;padding:6px 0">국내 주식형 ETF 어디에도 없습니다.</div>'; return; }
    html+='<div class="scroll" style="max-height:330px"><table><thead><tr><th>ETF</th><th class="r">전일 좌수</th><th class="r">현재 좌수</th><th class="r">좌수 증감</th><th class="r">전일 비중</th><th class="r">현재 비중</th><th class="r">비중 변동</th><th>상태</th></tr></thead><tbody>'+rows.map(function(r){
      var ok=r.has&&!r.miss;
      var pc=(r.was&&r.is&&r.ps)?(" ("+(r.ds>0?"+":"")+(r.ds/r.ps*100).toFixed(1)+"%)"):"";
      var dsv=ok?('<span class="num '+(r.ds>0?"up":r.ds<0?"down":"flat")+'">'+(r.ds>0?"+":"")+nfmt(r.ds)+pc+'</span>'):dash;
      var dv=ok?('<span class="num '+(r.d>0.004?"up":r.d<-0.004?"down":"flat")+'">'+(r.d>0?"+":"")+r.d.toFixed(2)+'%p</span>'):dash;
      return '<tr><td><b>'+esc(r.etf)+'</b> <span class="sub num">'+esc(r.code)+'</span></td><td class="r num">'+(r.has&&r.was?nfmt(r.ps):"–")+'</td><td class="r num">'+(r.is?nfmt(r.cs):"–")+'</td><td class="r">'+dsv+'</td><td class="r">'+(r.has&&r.was?wt(r.prev):dash)+'</td><td class="r">'+(r.is?wt(r.cur):dash)+'</td><td class="r">'+dv+'</td><td><span class="'+r.cls+'">'+r.st+'</span></td></tr>';
    }).join("")+'</tbody></table></div>';
  });
  box.innerHTML=html;
  $("watch-sub").textContent=(prev?ymd(prev.date)+" → ":"")+ymd(cur.date)+" 기준 · 국내 주식형 ETF "+cur.scanned+"종 확인"+((cur.failed||[]).length?(" · 수집 실패 "+cur.failed.length+"종"):"");
}
function renderWatch(){
  var box=$("watch-body"); if(!box) return;
  if(WD&&WD.days&&WD.days.length){ $("p-watch").hidden=false; renderWatchAll(); return; }
  if(!WATCH.length){ $("p-watch").hidden=true; return; }
  $("p-watch").hidden=false;
  var keys=["kosdaq","kospi"].filter(function(k){return D[k];}), maxD="", prevD="";
  var html='<table><thead><tr><th>종목</th><th>ETF</th><th class="r">전일 비중</th><th class="r">현재 비중</th><th class="r">변동</th><th>상태</th></tr></thead><tbody>';
  WATCH.forEach(function(name){
    var rows=[];
    keys.forEach(function(k){ D[k].weights.forEach(function(w){
      var n=w.dates.length; if(!n) return;
      var s=null; for(var i=0;i<w.stocks.length;i++){ if(w.stocks[i][0]===name){ s=w.stocks[i]; break; } }
      var cur=s?(s[1][n-1]||0):0, prev=(s&&n>=2)?(s[1][n-2]||0):0, has=n>=2;
      if(w.dates[n-1]>maxD) maxD=w.dates[n-1]; if(has&&w.dates[n-2]>prevD) prevD=w.dates[n-2];
      if(!cur&&!prev) return;
      rows.push({etf:w.short,cur:cur,prev:prev,has:has});
    }); });
    rows.sort(function(a,b){return b.cur-a.cur;});
    if(!rows.length){ html+='<tr><td><b>'+esc(name)+'</b></td><td colspan="5" class="flat">보유 ETF 없음</td></tr>'; return; }
    rows.forEach(function(r,i){
      var d=r.cur-r.prev, st, cls="flat";
      if(!r.has){ st="전일 기록 없음"; }
      else if(!r.prev&&r.cur){ st="신규 편입"; cls="up"; }
      else if(r.prev&&!r.cur){ st="편출"; cls="down"; }
      else if(Math.abs(d)<0.005){ st="유지"; }
      else if(d>0){ st="비중 확대"; cls="up"; }
      else { st="비중 축소"; cls="down"; }
      var dv=r.has?('<span class="num '+cls+'">'+(d>0?"+":"")+d.toFixed(2)+'%p</span>'):'<span class="flat num">–</span>';
      html+='<tr>'+(i===0?'<td rowspan="'+rows.length+'" style="vertical-align:top"><b>'+esc(name)+'</b> <span class="sub">'+rows.filter(function(x){return x.cur;}).length+'곳 보유</span></td>':'')+'<td>'+esc(r.etf)+'</td><td class="r">'+(r.has?wt(r.prev):'<span class="flat num">–</span>')+'</td><td class="r">'+wt(r.cur)+'</td><td class="r">'+dv+'</td><td><span class="'+cls+'">'+st+'</span></td></tr>';
    });
  });
  box.innerHTML=html+'</tbody></table>';
  $("watch-sub").textContent=maxD?((prevD?ymd(prevD)+" → ":"")+ymd(maxD)+" 기준 · "+WATCH.length+"종목"):"";
}

function renderAll(){
  var t=cur(); if(!t) return;
  setPressed($("tabs"),"data-tab",S.tab);
  $("stamp").textContent=t.type+" 액티브 ETF "+t.etfs.length+"종 · 구성종목 기준일 "+t.asOf.replace(/-/g,".")+" · 평일 매일 자동 갱신";
  $("foot").textContent="데이터 수집 시각 "+new Date(t.collectedAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})+" (한국시간) · 자체 수집 (GitHub Actions)";
  renderWatch(); renderDiff(); renderSearch(); renderRecent(); renderRet(); renderWt(); renderEtf(); renderCommon(); renderHold();
}
function setTab(k,fromHash){ if(!D[k]) return; S.tab=k; S.dEtf=0; S.wEtf=0; S.wSel=null; S.hEtf=0; if(!fromHash){ try{ location.hash=k; }catch(e){} } renderAll(); }

$("tabs").addEventListener("click",function(ev){var b=ev.target.closest("button"); if(b) setTab(b.getAttribute("data-tab"));});
document.querySelector(".jump").addEventListener("click",function(ev){var b=ev.target.closest("button"); if(b) $(b.getAttribute("data-go")).scrollIntoView();});
$("recent-filter").addEventListener("click",function(ev){var b=ev.target.closest("button"); if(!b) return; S.rc=b.getAttribute("data-v"); setPressed(this,"data-v",S.rc); renderRecent();});
$("ret-period").addEventListener("click",function(ev){var b=ev.target.closest("button"); if(!b) return; S.period=b.getAttribute("data-v"); setPressed(this,"data-v",S.period); renderRet();});
$("wt-etf").addEventListener("click",function(ev){var b=ev.target.closest("button"); if(!b) return; S.wEtf=+b.getAttribute("data-i"); S.wSel=null; renderWt();});
$("wt-stocks").addEventListener("click",function(ev){var b=ev.target.closest("button"); if(!b) return; var i=+b.getAttribute("data-s"), k=S.wSel.indexOf(i); if(k>=0) S.wSel.splice(k,1); else if(S.wSel.length<COLORS.length) S.wSel.push(i); else { S.wSel.shift(); S.wSel.push(i); } renderWt();});
$("wt-filter").addEventListener("click",function(ev){var b=ev.target.closest("button"); if(!b) return; S.wKind=b.getAttribute("data-v"); renderWt();});
$("diff-etf").addEventListener("click",function(ev){var b=ev.target.closest("button"); if(!b) return; S.dEtf=+b.getAttribute("data-i"); renderDiff();});
$("diff-filter").addEventListener("click",function(ev){var b=ev.target.closest("button"); if(!b) return; S.dAll=b.getAttribute("data-v")==="all"; renderDiff();});
$("hold-etf").addEventListener("click",function(ev){var b=ev.target.closest("button"); if(!b) return; S.hEtf=+b.getAttribute("data-i"); renderHold();});
$("q").addEventListener("input",function(){S.q=this.value; renderSearch(); renderWt();});
window.addEventListener("hashchange",function(){var k=location.hash.replace("#",""); if(D[k]&&k!==S.tab) setTab(k,true);});
var rt; window.addEventListener("resize",function(){clearTimeout(rt); rt=setTimeout(function(){ if(cur()){renderRet(); renderWt();} },150);});

var DATA_URL="https://raw.githubusercontent.com/SSanghanga/sanghanga/etf-data/data.json";
function load(u){ return fetch(u,{cache:"no-store"}).then(function(r){ if(!r.ok) throw new Error(r.status); return r.json(); }); }
load(DATA_URL.replace("data.json","watch_data.json")).then(function(w){ WD=w; renderWatch(); }).catch(function(){});
load("watch.json").then(function(w){ if(Array.isArray(w)) WATCH=w; renderWatch(); }).catch(function(){});
load(DATA_URL).catch(function(){ return load("data.json"); }).then(function(arr){
  arr.forEach(function(rec){D[rec.key]=rec;});
  var k=location.hash.replace("#",""); if(D[k]) S.tab=k;
  renderAll();
}).catch(function(){ $("stamp").textContent="데이터 파일을 불러오지 못했습니다. 페이지를 새로 고쳐 주세요."; });
})();
