/* Surge — shared core: config, nav, Hyperliquid data, formatting, toasts */
(function(){
"use strict";
var CFG = {
  name: "Surge",
  ticker: "SURGE",
  ca: "",            // paste the $SURGE contract address here
  x: "",             // X / Twitter link
  buy: "",           // buy link (pump.fun etc). Falls back to pump.fun/coin/<ca>
  base: "/surge"
};
var API = "https://api.hyperliquid.xyz/info", WSS = "wss://api.hyperliquid.xyz/ws";

var LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="sgG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffa15c"/><stop offset="1" stop-color="#ff4d1a"/></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#sgG)"/><path d="M5 19.5h5l3-8 4.5 13 3.5-9.5 1.5 4.5H27" fill="none" stroke="#140700" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function $(s, r){ return (r || document).querySelector(s); }
function $$(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

function info(body){
  return fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(function(r){ if(!r.ok) throw new Error("Hyperliquid is busy. Retrying shortly."); return r.json(); });
}

/* one shared websocket with resubscribe */
var ws = null, subs = {}, wsq = [], ping = null, backoff = 800;
function key(s){ return JSON.stringify(s); }
function wsOpen(){
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  ws = new WebSocket(WSS);
  ws.onopen = function(){
    backoff = 800;
    Object.keys(subs).forEach(function(k){ ws.send(JSON.stringify({ method: "subscribe", subscription: JSON.parse(k) })); });
    clearInterval(ping); ping = setInterval(function(){ ws && ws.readyState === 1 && ws.send('{"method":"ping"}'); }, 30000);
  };
  ws.onmessage = function(e){
    var d; try { d = JSON.parse(e.data); } catch(_) { return; }
    if (!d.channel || d.channel === "pong" || d.channel === "subscriptionResponse") return;
    Object.keys(subs).forEach(function(k){
      var s = subs[k];
      if (s.ch !== d.channel) return;
      if (s.coin && !match(d, s.coin)) return;
      s.fns.forEach(function(fn){ try { fn(d.data); } catch(err){ console.error(err); } });
    });
  };
  ws.onclose = function(){ clearInterval(ping); setTimeout(wsOpen, backoff); backoff = Math.min(backoff * 2, 10000); };
}
function match(d, coin){
  var x = d.data;
  if (Array.isArray(x)) return x.length ? x[0].coin === coin : false;
  if (x && x.coin) return x.coin === coin;
  if (x && x.s) return x.s === coin;
  return true;
}
function subscribe(sub, fn){
  var k = key(sub);
  if (!subs[k]) {
    subs[k] = { ch: sub.type === "l2Book" ? "l2Book" : sub.type, coin: sub.coin, fns: [] };
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ method: "subscribe", subscription: sub }));
  }
  subs[k].fns.push(fn);
  wsOpen();
  return function(){
    var s = subs[k]; if (!s) return;
    s.fns = s.fns.filter(function(f){ return f !== fn; });
    if (!s.fns.length) {
      delete subs[k];
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ method: "unsubscribe", subscription: sub }));
    }
  };
}

/* markets */
var mk = null, mkAt = 0;
function markets(force){
  if (mk && !force && Date.now() - mkAt < 15000) return Promise.resolve(mk);
  return info({ type: "metaAndAssetCtxs" }).then(function(r){
    var meta = r[0], ctx = r[1], list = [];
    meta.universe.forEach(function(u, i){
      if (u.isDelisted) return;
      var c = ctx[i] || {}, px = +(c.midPx || c.markPx), prev = +c.prevDayPx;
      list.push({
        coin: u.name, idx: i, szd: u.szDecimals, maxLev: u.maxLeverage,
        px: px, mark: +c.markPx, oracle: +c.oraclePx, prev: prev,
        chg: prev ? (px - prev) / prev * 100 : 0,
        vol: +c.dayNtlVlm, oi: +c.openInterest * +c.markPx, funding: +c.funding
      });
    });
    mk = list; mkAt = Date.now(); return list;
  });
}

var MAJORS = ["BTC","ETH","SOL","HYPE","XRP","BNB","DOGE","SUI","AVAX","LINK","ADA","LTC","TON","DOT","TRX","NEAR","APT","AAVE"];
var MEMES = ["DOGE","kPEPE","WIF","kBONK","POPCAT","FARTCOIN","PENGU","TRUMP","MOODENG","kSHIB","BRETT","SPX","GOAT","PNUT","MEW","TURBO","kFLOKI","MELANIA","NEIROETH","CHILLGUY","MOG","AI16Z","VINE"];

/* formatting */
function dp(p){ p = Math.abs(p); return p >= 1000 ? 1 : p >= 100 ? 2 : p >= 1 ? 3 : p >= .01 ? 5 : 7; }
function px(p){ if (!isFinite(p)) return "—"; return (+p).toLocaleString("en-US", { minimumFractionDigits: dp(p), maximumFractionDigits: dp(p) }); }
function usd(v, d){ if (!isFinite(v)) return "—"; return (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); }
function big(v){
  if (!isFinite(v)) return "—"; var a = Math.abs(v), s = v < 0 ? "-" : "";
  if (a >= 1e9) return s + "$" + (a / 1e9).toFixed(2) + "B";
  if (a >= 1e6) return s + "$" + (a / 1e6).toFixed(2) + "M";
  if (a >= 1e3) return s + "$" + (a / 1e3).toFixed(1) + "K";
  return s + "$" + a.toFixed(2);
}
function pct(v, d){ if (!isFinite(v)) return "—"; return (v >= 0 ? "+" : "") + v.toFixed(d == null ? 2 : d) + "%"; }
function short(a){ return a ? a.slice(0, 6) + "…" + a.slice(-4) : ""; }
function cls(v){ return v >= 0 ? "up" : "dn"; }
function coinName(c){ return c.replace(/^k(?=[A-Z])/, ""); }
function icon(c){
  var n = coinName(c), h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 360;
  return '<span class="cico" style="--h:' + h + '">' + n.slice(0, 1) + '</span>';
}

/* toast */
function toast(title, msg, kind){
  var box = $(".toasts"); if (!box) { box = document.createElement("div"); box.className = "toasts"; box.setAttribute("aria-live", "polite"); document.body.appendChild(box); }
  var t = document.createElement("div"); t.className = "toast " + (kind || "");
  t.innerHTML = "<b></b><span></span>"; t.firstChild.textContent = title; t.lastChild.textContent = msg || "";
  box.appendChild(t);
  setTimeout(function(){ t.style.transition = "opacity .3s"; t.style.opacity = 0; setTimeout(function(){ t.remove(); }, 320); }, 4200);
}

function copy(text){
  if (!text) return;
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function(){ toast("Copied", short(text), "ok"); }, function(){ toast("Copy this", text); });
}

/* nav */
function nav(){
  var page = document.body.getAttribute("data-page") || "";
  var B = CFG.base, links = [["home", B + "/", "$" + CFG.ticker], ["trade", B + "/trade/", "Trade"], ["markets", B + "/markets/", "Markets"], ["portfolio", B + "/portfolio/", "Portfolio"]];
  var h = $("#nav"); if (!h) return;
  h.className = "nav";
  h.innerHTML = '<a class="brand" href="' + B + '/">' + LOGO + '<span>' + CFG.name + '</span></a>' +
    '<nav class="links">' + links.map(function(l){ return '<a href="' + l[1] + '"' + (l[0] === page ? ' class="on" aria-current="page"' : '') + '>' + l[2] + '</a>'; }).join("") + '</nav>' +
    '<div class="sp"></div>' +
    '<a class="coinpill hide-m" href="' + B + '/#coin"><span class="dot"></span>$' + CFG.ticker + '</a>' +
    (page === "trade" ? '<button class="btn pri sm" id="navConnect">Connect</button>' : '<a class="btn pri sm" href="' + B + '/trade/">Launch terminal</a>') +
    '<button class="burger" aria-label="Open menu" aria-expanded="false"><span></span></button>';
  var m = document.createElement("div"); m.className = "mnav";
  m.innerHTML = links.map(function(l){ return '<a href="' + l[1] + '"' + (l[0] === page ? ' class="on"' : '') + '>' + l[2] + '</a>'; }).join("");
  h.after(m);
  var b = $(".burger", h);
  b.onclick = function(){ var o = m.classList.toggle("open"); b.setAttribute("aria-expanded", o); };
}

function reveal(){
  var els = $$(".rv"); if (!("IntersectionObserver" in window)) { els.forEach(function(e){ e.classList.add("in"); }); return; }
  var io = new IntersectionObserver(function(es){ es.forEach(function(e){ if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }); }, { rootMargin: "0px 0px -8% 0px" });
  els.forEach(function(e){ if (e.getBoundingClientRect().top < innerHeight) e.classList.add("in"); else io.observe(e); });
}

function buyLink(){ return CFG.buy || (CFG.ca ? "https://pump.fun/coin/" + CFG.ca : ""); }

window.SG = { CFG: CFG, LOGO: LOGO, $: $, $$: $$, info: info, subscribe: subscribe, markets: markets, MAJORS: MAJORS, MEMES: MEMES,
  px: px, usd: usd, big: big, pct: pct, short: short, cls: cls, coinName: coinName, icon: icon, toast: toast, copy: copy, reveal: reveal, buyLink: buyLink,
  reduced: window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches };

document.addEventListener("DOMContentLoaded", function(){ nav(); reveal(); });
})();
