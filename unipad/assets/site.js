/* Unipad site. Set CA when the coin is live. */
const CA = "";
const RATE = 1250000; // example rate until launch
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;

/* header + menu */
const hdr = $(".hdr"), nav = $("#nav"), menu = $(".menu");
menu && menu.addEventListener("click", () => { const o = nav.classList.toggle("open"); menu.setAttribute("aria-expanded", o); });

/* toast */
let tt; function toast(m) { const t = $(".toast"); t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 2600); }

/* scroll-changing background */
const cv = $("#bg"), cx = cv.getContext("2d");
const PAL = [["#ff37c7", "#ffc2ef", "#b99bff"], ["#a77bff", "#ff8fdd", "#ffd0f3"], ["#ff9a7a", "#ff5fd2", "#e3c8ff"], ["#ff37c7", "#c9a6ff", "#ffb8e8"]];
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`; };
let sp = 0;
function size() { cv.width = 96; cv.height = Math.round(96 * innerHeight / innerWidth) || 96; }
function draw(ms) {
  const t = ms / 1000, w = cv.width, h = cv.height, f = sp * (PAL.length - 1), i = Math.min(PAL.length - 2, Math.floor(f)), k = f - i;
  cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h);
  for (let b = 0; b < 3; b++) {
    const a = t * (.11 + b * .04) + b * 2.1 + sp * 5;
    const x = w * (.5 + Math.cos(a) * (.34 + .08 * b) + (b - 1) * .12 * Math.sin(sp * 6.28));
    const y = h * (.42 + Math.sin(a * 1.25) * .3 + (sp - .5) * .22 * (b - 1));
    const r = w * (.36 + .07 * Math.sin(t * .3 + b));
    const g = cx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, mix(PAL[i][b], PAL[i + 1][b], k)); g.addColorStop(1, "rgba(255,255,255,0)");
    cx.globalAlpha = .34; cx.fillStyle = g; cx.fillRect(0, 0, w, h);
  }
  cx.globalAlpha = 1;
  if (!calm) requestAnimationFrame(draw);
}
size(); addEventListener("resize", size); requestAnimationFrame(draw);

/* scroll: header, progress, story */
const story = $(".story");
function onScroll() {
  const max = document.documentElement.scrollHeight - innerHeight;
  sp = max > 0 ? Math.min(1, scrollY / max) : 0;
  hdr.classList.toggle("on", scrollY > 8);
  if (calm) draw(0);
  if (story) {
    const r = story.getBoundingClientRect(), p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
    const n = Math.min(2, Math.floor(p * 3));
    $$(".step", story).forEach((s, i) => s.classList.toggle("on", i === n));
    $$(".stage img", story).forEach((s, i) => s.classList.toggle("on", i === n));
    const st = $(".stage", story); st.style.setProperty("--rot", p * 360 + "deg"); st.style.setProperty("--tilt", (p * 3 - n - .5) * 24 + "deg");
    $(".bar", story).style.setProperty("--p", p);
  }
}
addEventListener("scroll", onScroll, { passive: true }); onScroll();

/* reveal */
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .12 });
$$(".rv").forEach((e, i) => { e.style.transitionDelay = (i % 3) * 70 + "ms"; io.observe(e); });

/* hero model follows the pointer */
const hm = $(".hero-model");
if (hm && !calm) addEventListener("pointermove", e => { hm.style.translate = `${(e.clientX / innerWidth - .5) * 22}px ${(e.clientY / innerHeight - .5) * 22}px`; });

/* swap card */
$$(".swap").forEach(card => {
  const [a, b] = $$("input", card), rows = $$(".row", card), rate = $("[data-rate]", card);
  let flipped = false;
  const fmt = n => n >= 1 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n ? n.toPrecision(3) : "";
  const num = v => parseFloat(String(v).replace(/,/g, "")) || 0;
  function calc(from) {
    const x = num(from.value), other = from === a ? b : a, sellSol = (from === a) !== flipped;
    other.value = x ? fmt(sellSol ? x * RATE : x / RATE) : "";
  }
  a.addEventListener("input", () => calc(a)); b.addEventListener("input", () => calc(b));
  $(".flip", card).addEventListener("click", () => {
    flipped = !flipped; card.classList.toggle("flipped", flipped);
    const ta = $(".tok", rows[0]), tb = $(".tok", rows[1]), tmp = ta.innerHTML; ta.innerHTML = tb.innerHTML; tb.innerHTML = tmp;
    const v = a.value; a.value = b.value; b.value = v;
    if (!calm) rows.forEach((r, i) => r.animate([{ transform: `translateY(${i ? -40 : 40}px)`, opacity: .4 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.3,1.4,.5,1)" }));
    rate.textContent = flipped ? `1,000,000 UNIPAD = ${(1e6 / RATE).toFixed(2)} SOL` : `1 SOL = ${RATE.toLocaleString("en-US")} UNIPAD`;
  });
  a.value = "1"; calc(a);
});

/* buy + contract address */
const uni = () => "https://app.uniswap.org/swap?chain=solana&outputCurrency=" + CA;
$$("[data-buy]").forEach(b => b.addEventListener("click", e => { e.preventDefault(); CA ? open(uni(), "_blank", "noopener") : toast("Trading opens at launch. The contract address will be posted here."); }));
$$("[data-ext]").forEach(b => b.addEventListener("click", e => { e.preventDefault(); const u = { pump: "https://pump.fun/coin/", dex: "https://dexscreener.com/solana/" }[b.dataset.ext]; CA ? open(u + CA, "_blank", "noopener") : toast("This link goes live at launch."); }));
$$("[data-ca]").forEach(c => c.textContent = CA || "Posted here at launch");
$$("[data-copy]").forEach(b => b.addEventListener("click", () => { if (!CA) return toast("No contract address yet. It will be posted at launch."); navigator.clipboard.writeText(CA).then(() => toast("Contract address copied")); }));
$$("img.model").forEach(i => i.addEventListener("error", () => i.style.visibility = "hidden"));

/* launch form: live preview */
$$("[data-launch]").forEach(f => {
  const pv = $(f.dataset.launch) || document, g = n => $(`[name=${n}]`, f);
  const set = (sel, v) => $$(sel, pv).forEach(e => e.textContent = v);
  function sync() {
    const nm = (g("name").value || "Your coin").trim(), tk = (g("ticker").value || "TICKER").replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 10);
    set("[data-p=name]", nm); set("[data-p=ticker]", "$" + tk);
    if (g("desc")) set("[data-p=desc]", g("desc").value.trim() || "Your description shows here.");
    $$("[data-p=ava]", pv).forEach(a => { if (!a.dataset.img) a.textContent = nm[0].toUpperCase(); });
  }
  f.addEventListener("input", sync); sync();
  const file = g("image");
  file && file.addEventListener("change", () => { const x = file.files[0]; if (!x) return; const u = URL.createObjectURL(x); $$("[data-p=ava]", pv).forEach(a => { a.style.backgroundImage = `url(${u})`; a.textContent = ""; a.dataset.img = 1; }); $("[data-file]", f).textContent = x.name; });
  f.addEventListener("submit", e => { e.preventDefault(); if (!g("name").value.trim() || !g("ticker").value.trim()) { toast("Add a name and a ticker to continue."); (g("name").value.trim() ? g("ticker") : g("name")).focus(); return; } toast("Launching opens soon. Your coin is ready in the preview."); });
});

/* coins board (example data until launch) */
const board = $("#coins");
if (board) {
  const D = [["Pinky", "PINKY", 412, 18.4, "trending"], ["Flip", "FLIP", 96, 6.1, "new"], ["Loop Cat", "LOOP", 1240, -3.2, "graduated"], ["Two Arrows", "ARROW", 58, 41.7, "new"], ["Slippage", "SLIP", 233, -8.9, "trending"], ["Route", "ROUTE", 870, 12.3, "graduated"], ["Tap", "TAP", 31, 2.4, "new"], ["Rosé", "ROSE", 149, 27.5, "trending"], ["Pool Boy", "POOL", 2010, 4.8, "graduated"]];
  const hues = [322, 268, 18, 340, 290, 200, 46, 330, 250];
  const spark = (i, up) => { let y = 30, p = ""; for (let x = 0; x <= 20; x++) { y += Math.sin(i * 7 + x * 1.7) * 5 + (up ? -1 : 1) * .9; y = Math.max(6, Math.min(48, y)); p += (x ? "L" : "M") + x * 10 + " " + y.toFixed(1); } return `<svg viewBox="0 0 200 54" preserveAspectRatio="none" aria-hidden="true"><path d="${p}" fill="none" stroke="${up ? "#ff37c7" : "#c9a9be"}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`; };
  let tab = "all", q = "";
  function render() {
    const rows = D.map((d, i) => [d, i]).filter(([d]) => (tab === "all" || d[4] === tab) && (d[0] + d[1]).toLowerCase().includes(q));
    board.innerHTML = rows.length ? rows.map(([d, i]) => `<article class="coin"><div class="head"><span class="ava" style="background:hsl(${hues[i]} 95% 72%)">${d[0][0]}</span><div><div class="nm">${d[0]}</div><div class="tk">$${d[1]}</div></div><span class="chip">${d[4]}</span></div>${spark(i, d[3] > 0)}<div class="nums"><span>Market cap</span><b>$${d[2] >= 1000 ? (d[2] / 1000).toFixed(2) + "M" : d[2] + "K"}</b></div><div class="nums"><span>24h</span><b class="${d[3] > 0 ? "up" : "dn"}">${d[3] > 0 ? "+" : ""}${d[3]}%</b></div><button class="btn ghost full" data-ex>Trade on Uniswap</button></article>`).join("") : `<div class="empty">No coins match that search. Try a different name.</div>`;
  }
  $$(".pills button").forEach(b => b.addEventListener("click", () => { tab = b.dataset.tab; $$(".pills button").forEach(x => x.setAttribute("aria-pressed", x === b)); render(); }));
  $("#q").addEventListener("input", e => { q = e.target.value.trim().toLowerCase(); render(); });
  board.addEventListener("click", e => { if (e.target.closest("[data-ex]")) toast("This is an example coin. Real coins show here when the launchpad opens."); });
  render();
}
