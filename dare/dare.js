// Dare: import coins, choose which wallets are ready, and buy with one button that splits the buy across
// them. Importing a coin never buys it: it sits in the list until you press Buy. Runs on Truth's engine
// (../truth/background.js) and reads the same encrypted vault, so the wallets you already have in Truth
// are here after one unlock.
import { isAddress } from '../truth/lib/base58.js';

const send = (m) => new Promise((res, rej) => chrome.runtime.sendMessage(m, r => r?.ok ? res(r.result) : rej(new Error(r?.error || 'No response from the engine'))));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const short = (a) => a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const store = {
  get(k, d) { try { const v = localStorage.getItem('dare.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('dare.' + k, JSON.stringify(v)); } catch {} },
};
const fmtUsd = (x) => x == null || !isFinite(x) ? '–' : '$' + (x >= 1e9 ? (x / 1e9).toFixed(2) + 'B' : x >= 1e6 ? (x / 1e6).toFixed(2) + 'M' : x >= 1e3 ? (x / 1e3).toFixed(x >= 1e5 ? 0 : 1) + 'K' : x.toFixed(0));
const fmtCap = (i) => i?.mcapUsd != null ? fmtUsd(i.mcapUsd) : i?.mcapSol != null ? i.mcapSol.toFixed(1) + ' SOL' : '–';
const f3 = (x) => (Math.round(x * 1000) / 1000).toFixed(3);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const num = (s) => { const n = Number(s); return n > 0 && isFinite(n) ? n : 0; };
const app = $('#app');
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200); }

const RESERVE = 0.012;   // SOL every buying wallet keeps for fees and the token account (same as the engine)
const MIN_BUY = 0.001;   // the engine skips anything smaller

let st = null;                         // engine state (wallets, settings, jobs)
let coins = store.get('coins', []);    // imported coin addresses, newest first
let info = {};                         // mint -> { symbol, name, icon, mcapUsd, curvePct, migrated }
let sel = store.get('sel', null);      // coin the buy button is pointed at
let ready = null;                      // Set of wallets that are ready to buy
let split = store.get('split', 'even');       // even | balance | custom
let custom = store.get('custom', {});         // address -> percent of the buy (custom split)
let mode = store.get('mode', 'total');        // total = split a SOL amount · pct = each wallet spends a % of its SOL
let total = store.get('total', '1');
let pctOf = store.get('pctOf', '50');
let view = 'buy';                             // page tab: buy (import, chart, buy) | fund (fund wallets)
let fund = store.get('fund', { from: '', kind: 'each', amt: '0.1' });
let bal = {};                          // address -> lamports
let bags = null;                       // { mint, raw: bigint, decimals, holders }
let busy = false;                      // a buy, the buy-all queue or a funding run is going
let queue = null;                      // buy-all: { status: { mint: 'run' | 'ok 3/5' | 'bad …' } }
let shownJob = 0;                      // startedAt of the job whose rows are on screen
let armedAll = 0, armedFund = 0;

const solOf = (a) => Number(bal[a] || 0) / 1e9;
const spendable = (a) => Math.max(0, solOf(a) - RESERVE);
const readyList = () => st.wallets.map(w => w.address).filter(a => ready.has(a));
const nameOf = (a) => st.wallets.find(w => w.address === a)?.name || short(a);
const label = (m) => info[m]?.symbol ? '$' + info[m].symbol : short(m);
const icoHtml = (m) => `<span class="ico">${info[m]?.icon ? `<img src="${esc(info[m].icon)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc((info[m]?.symbol || m).slice(0, 2).toUpperCase())}</span>`;
const saveReady = () => store.set('ready', [...ready]);

// Each ready wallet's share of the buy, in percent.
function shares() {
  const list = readyList(), out = {};
  if (!list.length) return out;
  if (split === 'custom') { for (const a of list) out[a] = num(custom[a]); return out; }
  if (split === 'balance') {
    const sum = list.reduce((t, a) => t + spendable(a), 0);
    if (sum > 0) { for (const a of list) out[a] = spendable(a) / sum * 100; return out; }
  }
  for (const a of list) out[a] = 100 / list.length;
  return out;
}
// What each ready wallet spends with the amounts on screen, in SOL.
function plan() {
  const out = {};
  if (mode === 'pct') { const p = Math.min(100, num(pctOf)); for (const a of readyList()) out[a] = spendable(a) * p / 100; return out; }
  const t = num(total), sh = shares();
  for (const a of readyList()) out[a] = t * (sh[a] || 0) / 100;
  return out;
}

// ---------------- gate: no vault yet, or locked ----------------
function renderGate() {
  if (!st.hasVault || !(st.allCount ?? st.wallets.length)) {
    app.innerHTML = `<div class="gate"><span class="mark">D</span><h1>Add wallets in Truth first</h1>
      <p>Dare buys with the wallets in your Truth vault on this browser. Create the vault and add wallets there, then come back.</p>
      <a class="btn buy" href="../truth/">Open Truth</a></div>`;
    return;
  }
  app.innerHTML = `<div class="gate"><span class="mark">D</span><h1>Unlock Dare</h1>
    <p>${plural(st.allCount ?? st.wallets.length, 'wallet')} in your Truth vault. Same password as Truth.</p>
    <label class="field"><span>Password</span><input id="pw" type="password" autocomplete="current-password"></label>
    <button class="btn buy wide" id="unlock">Unlock</button><p class="err" id="gerr"></p></div>`;
  const go = async () => {
    const b = $('#unlock'); b.disabled = true;
    try { await send({ type: 'unlock', password: $('#pw').value }); await boot(); }
    catch (e) { $('#gerr').textContent = e.message; b.disabled = false; $('#pw').select(); }
  };
  $('#unlock').onclick = go;
  $('#pw').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  $('#pw').focus();
}

// ---------------- shell ----------------
function renderShell() {
  app.innerHTML = `
    <header class="top"><span class="mark">D</span><b>Dare</b>
      <nav class="seg" id="nav" aria-label="Pages">${[['buy', 'Trade'], ['fund', 'Fund wallets']].map(([k, l]) => `<button data-v="${k}">${l}</button>`).join('')}</nav><span class="sp"></span>
      <span class="pill num" id="pillSet"></span><a class="pill" href="../truth/">Truth</a><button class="pill" id="lock" style="background:none">Lock</button></header>
    <div id="page"></div>`;
  $('#pillSet').textContent = `${st.settings.slippagePct}% slip · ${({ auto: 'auto route', jupiter: 'Jupiter', pumpportal: 'PumpPortal' })[st.settings.buyRoute] || 'auto route'}`;
  $('#pillSet').title = 'Slippage and route come from Truth → Settings';
  $('#lock').onclick = async () => { st = await send({ type: 'lock' }); renderGate(); };
  $$('[data-v]').forEach(b => b.onclick = () => { if (view === b.dataset.v) return; view = b.dataset.v; renderView(); });
  renderView();
}
// Trade: import a coin, see its chart, buy when you want. Fund wallets: its own page.
function renderView() {
  $$('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  shownJob = 0; chartShown = '';
  if (view === 'fund') {
    $('#page').innerHTML = `<div class="grid fundgrid">
      <section class="card col-wallets" id="wallets"></section>
      <aside class="card col-side" id="fundPanel"></aside></div>`;
    renderWallets(); renderFund($('#fundPanel'));
    return;
  }
  $('#page').innerHTML = `<div class="grid">
      <div class="col-coins">
        <section class="card">
          <h2>Import a coin</h2>
          <textarea id="imp" spellcheck="false" placeholder="Paste a coin address (CA) or pump.fun link. One or many."></textarea>
          <div class="row" style="margin-top:10px"><button class="btn buy" id="impGo">Import</button><span class="sp"></span><span class="muted" id="impMsg" style="font-size:12.5px">Shows the chart. Buys nothing.</span></div>
        </section>
        <section class="card">
          <div class="row" style="margin-bottom:12px"><h2 style="margin:0">Coins · <span id="coinN">0</span></h2><span class="sp"></span><button class="link" id="buyAll" style="font-size:12.5px"></button></div>
          <div id="coins"></div>
        </section>
      </div>
      <div class="col-mid">
        <section class="card" id="chart"></section>
        <section class="card col-wallets" id="wallets"></section>
      </div>
      <aside class="card col-side" id="side"></aside>
    </div>`;
  $('#impGo').onclick = importCoins;
  $('#imp').onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) importCoins(); };
  $('#buyAll').onclick = buyAll;
  renderCoins(); renderChart(); renderWallets(); renderSide();
}

function importCoins() {
  const found = [...new Set(($('#imp').value.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) || []).filter(a => isAddress(a)))];
  const fresh = found.filter(m => !coins.includes(m));
  const msg = $('#impMsg');
  if (!found.length) { msg.textContent = 'No coin address found in that text'; return; }
  if (coins.length + fresh.length > 40) { msg.textContent = 'Up to 40 coins at a time. Remove some first.'; return; }
  coins = [...fresh, ...coins]; store.set('coins', coins);
  $('#imp').value = '';
  msg.textContent = fresh.length ? `Imported ${plural(fresh.length, 'coin')}. Nothing bought yet.` : 'Already in your list';
  if (fresh.length) pickCoin(fresh[0], true);
  renderCoins(); loadInfo();
}
function pickCoin(m, force) {
  if (sel === m && !force) return;
  sel = m; store.set('sel', sel); bags = null; shownJob = 0;
  $$('.coin').forEach(c => c.classList.toggle('on', c.dataset.m === m));
  renderChart();
  renderSide();
  loadBags();
}

// ---------------- chart: shows for any imported coin, bought or not ----------------
let chartSrc = store.get('chartSrc', 'dex');   // dex = DexScreener · bird = Birdeye
const pairs = {};                              // mint -> DexScreener pair address, or '' when it has none yet
let chartShown = '';                           // what the iframe is showing, so price ticks never reload it
async function dexPair(mint) {
  if (pairs[mint] != null) return pairs[mint];
  try {
    const r = await fetch('https://api.dexscreener.com/latest/dex/tokens/' + mint, { signal: AbortSignal.timeout(6000) });
    const list = ((await r.json())?.pairs || []).filter(p => p.chainId === 'solana');
    list.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
    pairs[mint] = list[0]?.pairAddress || '';
  } catch { return ''; }   // not cached: try again next time
  return pairs[mint];
}
const birdUrl = (m) => `https://birdeye.so/tv-widget/${m}?chain=solana&viewMode=pair&chartInterval=1&chartType=CANDLE&chartLeftToolbar=hide&theme=dark`;
const dexUrl = (pair) => `https://dexscreener.com/solana/${pair}?embed=1&loadChartSettings=0&trades=0&tabs=0&info=0&chartLeftToolbar=0&chartTheme=dark&theme=dark&chartStyle=1&chartType=usd&interval=1`;
async function renderChart() {
  const box = $('#chart'); if (!box) return;
  const m = sel && coins.includes(sel) ? sel : null;
  if (!m) { chartShown = ''; box.innerHTML = '<div class="empty"><b>No coin picked</b>Import a coin and its chart shows here. You don\'t have to buy it.</div>'; return; }
  if (!$('#chartFrame')) {
    box.innerHTML = `<div class="row" style="margin-bottom:10px"><h2 style="margin:0">Chart · <span id="chName"></span></h2><span class="sp"></span>
      <div class="seg">${[['dex', 'DexScreener'], ['bird', 'Birdeye']].map(([k, l]) => `<button data-cs="${k}">${l}</button>`).join('')}</div></div>
      <div class="chartbox"><iframe id="chartFrame" title="Price chart" loading="lazy" referrerpolicy="no-referrer" allow="clipboard-write"></iframe><p class="chartmsg" id="chMsg"></p></div>`;
    $$('[data-cs]', box).forEach(b => b.onclick = () => { chartSrc = b.dataset.cs; store.set('chartSrc', chartSrc); renderChart(); });
    chartShown = '';
  }
  $('#chName').textContent = label(m);
  $$('[data-cs]', box).forEach(b => b.classList.toggle('on', b.dataset.cs === chartSrc));
  let url = birdUrl(m), note = '';
  if (chartSrc === 'dex') {
    const pair = await dexPair(m);
    if (m !== sel) return;            // another coin was picked while this one was looking up
    if (pair) url = dexUrl(pair); else note = 'DexScreener has no chart for this coin yet, so this is Birdeye.';
  }
  $('#chMsg').textContent = note;
  if (chartShown !== url) { chartShown = url; $('#chartFrame').src = url; }
}

// ---------------- coin list ----------------
function renderCoins() {
  if (!$('#coins')) return;
  $('#coinN').textContent = coins.length;
  const all = $('#buyAll');
  all.hidden = coins.length < 2;
  all.textContent = armedAll > Date.now() ? `Click again: buy all ${coins.length}` : 'Buy every coin';
  all.disabled = busy;
  const box = $('#coins');
  if (!coins.length) { box.innerHTML = '<div class="empty"><b>No coins yet</b>Paste a coin address above. It just gets added here, ready for when you want to buy.</div>'; return; }
  box.innerHTML = `<ul class="coins">${coins.map(m => `<li><div class="coin${m === sel ? ' on' : ''}" data-m="${m}" role="button" tabindex="0">
    ${icoHtml(m)}<span style="min-width:0"><span class="nm" data-f="nm"></span><span class="sub" data-f="sub"></span></span>
    <span class="mc num"><span data-f="mc"></span><small data-f="st"></small></span>
    <button class="x" data-x="${m}" title="Remove" aria-label="Remove coin">×</button></div></li>`).join('')}</ul>`;
  $$('.coin', box).forEach(el => {
    el.onclick = (e) => { if (!e.target.closest('[data-x]')) pickCoin(el.dataset.m); };
    el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickCoin(el.dataset.m); } };
  });
  $$('[data-x]', box).forEach(b => b.onclick = () => {
    coins = coins.filter(m => m !== b.dataset.x); store.set('coins', coins);
    if (sel === b.dataset.x) { sel = coins[0] || null; store.set('sel', sel); bags = null; shownJob = 0; renderChart(); renderSide(); loadBags(); }
    renderCoins();
  });
  paintCoins();
}
// Prices tick in without rebuilding the list (a rebuild under the cursor eats clicks).
function paintCoins() {
  for (const el of $$('.coin')) {
    const m = el.dataset.m, i = info[m] || {}, q = queue?.status?.[m];
    $('[data-f="nm"]', el).textContent = i.symbol ? '$' + i.symbol : short(m);
    $('[data-f="sub"]', el).textContent = i.name || short(m);
    $('[data-f="mc"]', el).textContent = fmtCap(i);
    const s = $('[data-f="st"]', el);
    s.className = q ? 'qs ' + q.split(' ')[0] : '';
    s.textContent = q ? ({ run: 'buying…', ok: 'bought ', bad: 'failed ' }[q.split(' ')[0]] + (q.split(' ').slice(1).join(' '))) : i.migrated == null ? '' : i.migrated ? 'graduated' : `curve ${Math.round(i.curvePct || 0)}%`;
    const ico = $('.ico', el);
    if (i.icon && !$('img', ico)) ico.outerHTML = icoHtml(m);
  }
}

// ---------------- wallets: who is ready, and each one's share ----------------
function renderWallets() {
  const box = $('#wallets');
  box.innerHTML = `
    <div class="row"><h2 style="margin:0">Wallets · <span id="wN"></span> ready</h2><span class="sp"></span>
      <button class="link" id="wAll">All</button><button class="link" id="wFund">Funded</button><button class="link" id="wNone">None</button></div>
    <div class="row splitbar" ${view === 'fund' ? 'hidden' : ''}><span class="muted">Split</span>
      <div class="seg" id="segSplit">${[['even', 'Even'], ['balance', 'By balance'], ['custom', 'Custom %']].map(([k, l]) => `<button data-s="${k}" class="${split === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <button class="link" id="wRand" title="Uneven shares that still add up to 100%">Randomize</button><span class="sp"></span><span class="num muted" id="shSum"></span></div>
    <div class="wt"><div class="wh"><span></span><span>Wallet</span><span class="r">SOL</span><span class="r">${view === 'fund' ? '' : 'Share'}</span><span class="r">${view === 'fund' ? 'Gets' : 'Spends'}</span></div>
      ${st.wallets.map(w => `<label class="w" data-w="${w.address}"><input type="checkbox" class="tg" ${ready.has(w.address) ? 'checked' : ''} aria-label="Ready to buy"><span class="n">${esc(w.name)}</span><span class="b num r">–</span>
        <span class="r">${view === 'fund' ? '<span class="num sh fundtag"></span>' : split === 'custom' ? `<span class="pin"><input class="pc num" inputmode="decimal" value="${esc(custom[w.address] ?? '')}" placeholder="0" aria-label="Share for ${esc(w.name)}"><i>%</i></span>` : '<span class="num sh">–</span>'}</span><span class="sp2 num r">–</span></label>`).join('')}</div>
    <p class="hint" id="wHint"></p>`;
  const setReady = (fn) => { ready = new Set(st.wallets.filter(fn).map(w => w.address)); saveReady(); $$('.w', box).forEach(l => { $('.tg', l).checked = ready.has(l.dataset.w); }); paintAll(); };
  $('#wAll').onclick = () => setReady(() => true);
  $('#wNone').onclick = () => setReady(() => false);
  $('#wFund').onclick = () => setReady(w => spendable(w.address) >= MIN_BUY);
  $$('[data-s]', box).forEach(b => b.onclick = () => {
    if (b.dataset.s === 'custom' && split !== 'custom') { const sh = shares(); custom = {}; for (const a in sh) custom[a] = String(Math.round(sh[a] * 100) / 100); store.set('custom', custom); }
    split = b.dataset.s; store.set('split', split); renderWallets(); paintAll();
  });
  $('#wRand').onclick = () => {
    const list = readyList(); if (!list.length) return;
    const w = list.map(() => 0.45 + Math.random() * 1.1), sum = w.reduce((t, x) => t + x, 0);
    custom = {}; let left = 100;
    list.forEach((a, i) => { const v = i === list.length - 1 ? Math.round(left * 10) / 10 : Math.round(w[i] / sum * 1000) / 10; left -= v; custom[a] = String(v); });
    store.set('custom', custom); split = 'custom'; store.set('split', split); renderWallets(); paintAll();
  };
  $$('.w', box).forEach(l => {
    $('.tg', l).onchange = (e) => { e.target.checked ? ready.add(l.dataset.w) : ready.delete(l.dataset.w); saveReady(); paintAll(); };
    const pc = $('.pc', l);
    if (pc) { pc.oninput = () => { custom[l.dataset.w] = pc.value.trim(); store.set('custom', custom); paintAll(); }; pc.onclick = (e) => e.preventDefault(); }
  });
  paintWallets();
}
function paintWallets() {
  if (!$('#wN')) return;
  if (view === 'fund') {
    const fp = fundPlan();
    $('#wN').textContent = `${readyList().length} of ${st.wallets.length}`;
    for (const l of $$('.w')) {
      const a = l.dataset.w, on = ready.has(a), pays = a === fund.from;
      l.classList.toggle('off', !on && !pays);
      $('.b', l).textContent = bal[a] != null ? f3(solOf(a)) : '–';
      $('.fundtag', l).textContent = pays ? 'pays' : '';
      const sp = $('.sp2', l); sp.textContent = fp[a] ? '+' + f3(fp[a]) : '–'; sp.classList.remove('bad');
    }
    $('#wHint').textContent = 'Ticked wallets get funded. The same ticks decide which wallets buy on the Trade page.';
    return;
  }
  const sh = shares(), pl = plan(), list = readyList();
  $('#wN').textContent = `${list.length} of ${st.wallets.length}`;
  let short2 = 0, tiny = 0;
  for (const l of $$('.w')) {
    const a = l.dataset.w, on = ready.has(a), spend = pl[a] || 0;
    l.classList.toggle('off', !on);
    $('.b', l).textContent = bal[a] != null ? f3(solOf(a)) : '–';
    const shEl = $('.sh', l); if (shEl) shEl.textContent = on && mode === 'total' ? (sh[a] || 0).toFixed(1) + '%' : '–';
    const pc = $('.pc', l); if (pc) pc.disabled = !on || mode !== 'total';
    const over = on && bal[a] != null && spend > spendable(a) + 1e-9, small = on && spend > 0 && spend < MIN_BUY;
    if (over) short2++; if (small) tiny++;
    const sp = $('.sp2', l); sp.textContent = on && spend > 0 ? f3(spend) : '–'; sp.classList.toggle('bad', over || small);
  }
  const sum = Object.values(sh).reduce((t, x) => t + x, 0);
  const sEl = $('#shSum');
  sEl.textContent = mode === 'total' && split === 'custom' && list.length ? `${(Math.round(sum * 10) / 10)}% assigned` : '';
  sEl.classList.toggle('bad', sum > 100.05);
  $('#wHint').textContent = short2 ? `${plural(short2, 'wallet')} can't cover its share (each keeps ${RESERVE} SOL for fees) and will be skipped. Fund them on the Fund wallets page.` : tiny ? `${plural(tiny, 'wallet')} would spend under ${MIN_BUY} SOL and will be skipped.` : 'Ticked wallets are ready to buy. The buy button on the right splits the buy across them.';
}

// ---------------- side panel: buy / fund ----------------
function renderSide() {
  const p = $('#side'); if (!p) return;
  renderBuy(p, '');
}
function renderBuy(p, tabs) {
  shownJob = 0;
  if (!sel || !coins.includes(sel)) { p.innerHTML = tabs + '<div class="empty" style="margin-top:16px"><b>Pick a coin</b>Import a coin on the left, then set how much to buy.</div>'; return; }
  p.innerHTML = `${tabs}
    <div class="head">${icoHtml(sel)}<div style="min-width:0;flex:1"><h1 id="pName"></h1><button class="ca" id="pCa" title="Copy address">${esc(sel)}</button></div></div>
    <div class="stats">
      <div class="stat"><span>Market cap</span><b id="sMc">–</b></div>
      <div class="stat"><span>Curve</span><b id="sCv">–</b><div class="bar"><i id="sBar" style="width:0"></i></div></div>
      <div class="stat wide2"><span>Your bag</span><b id="sBag">–</b></div>
    </div>
    <div class="seg" id="segMode" style="margin-bottom:10px">${[['total', 'Split a total'], ['pct', '% of each wallet']].map(([k, l]) => `<button data-m2="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="with"><input id="amt" class="big" type="text" inputmode="decimal" autocomplete="off" value="${esc(mode === 'total' ? total : pctOf)}" aria-label="${mode === 'total' ? 'Total SOL to spend' : 'Percent of each wallet'}"><span class="unit">${mode === 'total' ? 'SOL' : '%'}</span></div>
    <div class="chips">${(mode === 'total' ? ['0.5', '1', '2', '5', '10'] : ['10', '25', '50', '75', '100']).map(x => `<button data-a="${x}">${x}${mode === 'pct' ? '%' : ''}</button>`).join('')}</div>
    <div class="sum"><span id="sumL"></span><span class="num" id="sumR"></span></div>
    <button class="btn buy wide" id="buy"></button>
    <p class="err" id="perr"></p>
    <a class="link" href="https://pump.fun/coin/${esc(sel)}" target="_blank" rel="noopener" style="font-size:12.5px">Open on pump.fun</a>
    <div class="prog" id="prog"></div>`;
  $('#pCa').onclick = () => navigator.clipboard?.writeText(sel).then(() => toast('Address copied'));
  const setAmt = (v) => { if (mode === 'total') { total = v; store.set('total', total); } else { pctOf = v; store.set('pctOf', pctOf); } paintAll(); };
  $('#amt').oninput = (e) => setAmt(e.target.value.trim());
  $$('[data-a]', p).forEach(b => b.onclick = () => { $('#amt').value = b.dataset.a; setAmt(b.dataset.a); });
  $$('[data-m2]', p).forEach(b => b.onclick = () => { if (mode === b.dataset.m2) return; mode = b.dataset.m2; store.set('mode', mode); renderSide(); paintAll(); });
  $('#buy').onclick = () => buyOne();
  paintBuy();
  const job = st.jobs?.buy;
  if (job && job.mint === sel && job.side === 'buy') paintJob(job);
}
// Wallets that will actually buy with the numbers on screen (enough SOL, above the minimum).
function buyers() {
  const pl = plan();
  return readyList().filter(a => pl[a] >= MIN_BUY && (bal[a] == null || pl[a] <= spendable(a) + 1e-9));
}
function paintBuy() {
  if (!$('#buy')) return;
  const i = info[sel] || {};
  $('#pName').textContent = i.symbol ? `$${i.symbol}${i.name ? ' · ' + i.name : ''}` : short(sel);
  $('#sMc').textContent = fmtCap(i);
  $('#sCv').textContent = i.migrated == null ? '–' : i.migrated ? 'Graduated' : `${(i.curvePct || 0).toFixed(1)}%`;
  $('#sBar').style.width = (i.migrated ? 100 : Math.min(100, i.curvePct || 0)) + '%';
  const b = bags && bags.mint === sel ? bags : null;
  $('#sBag').textContent = !b ? '–' : b.raw === 0n ? 'None' : `${(Number(b.raw) / 10 ** b.decimals / 1e9 * 100).toFixed(2)}% of supply · ${plural(b.holders, 'wallet')}`;
  const ico = $('.head .ico');
  if (i.icon && ico && !$('img', ico)) ico.outerHTML = icoHtml(sel);
  const pl = plan(), who = buyers(), spend = who.reduce((t, a) => t + pl[a], 0), n = readyList().length;
  $('#sumL').textContent = !n ? 'Tick wallets in the list to get them ready' : `${who.length} of ${plural(n, 'ready wallet')} will buy`;
  $('#sumR').textContent = spend ? f3(spend) + ' SOL' : '';
  const btn = $('#buy');
  btn.disabled = busy || !who.length;
  btn.textContent = busy ? 'Working…' : !n ? 'No wallets ready' : !who.length ? (mode === 'total' && !num(total) ? 'Enter the total SOL' : mode === 'pct' && !num(pctOf) ? 'Enter a percent' : 'No ready wallet can cover it') : `Buy ${label(sel)} · ${f3(spend)} SOL across ${plural(who.length, 'wallet')}`;
}
function paintAll() { paintWallets(); paintBuy(); paintFund(); }

// ---------------- buying ----------------
const DOT = { waiting: '', preparing: 'run', buying: 'run', bought: 'ok', failed: 'bad', skipped: '' };
const WORD = { waiting: 'waiting', preparing: 'building', buying: 'sent', bought: 'bought', failed: 'failed', skipped: 'skipped' };
// Rows are built once per buy, then only their dots and words change.
function paintJob(job) {
  const box = $('#prog'); if (!box || job.mint !== sel) return;
  if (shownJob !== job.startedAt) {
    shownJob = job.startedAt;
    box.innerHTML = `<div class="row" style="margin-bottom:6px"><h2 style="margin:0" id="jT"></h2><span class="sp"></span><a class="link" id="jTruth" href="../truth/" style="font-size:12.5px">Sell in Truth</a></div>
      ${job.rows.map(r => `<div class="prow" data-r="${r.address}"><span class="dot"></span><span class="n">${esc(nameOf(r.address))}</span><span class="num muted">${f3(Number(r.lamports) / 1e9)}</span><span class="num" data-f="s"></span><span class="e" data-f="e" hidden></span></div>`).join('')}`;
    $('#jTruth').onclick = () => { try { localStorage.setItem('truthweb.coin', job.mint); } catch {} };
  }
  const ok = job.rows.filter(r => r.state === 'bought').length;
  $('#jT').textContent = job.done ? `Bought from ${ok} of ${job.rows.length}` : `Buying · ${ok}/${job.rows.length}`;
  for (const r of job.rows) {
    const el = $(`.prow[data-r="${r.address}"]`, box); if (!el) continue;
    $('.dot', el).className = 'dot ' + (DOT[r.state] || '');
    const s = $('[data-f="s"]', el);
    if (r.signature && r.state === 'bought') s.innerHTML = `<a href="https://solscan.io/tx/${esc(r.signature)}" target="_blank" rel="noopener">bought</a>`;
    else s.textContent = WORD[r.state] || r.state;
    const e = $('[data-f="e"]', el); e.hidden = !r.error; e.textContent = r.error || '';
  }
}
async function runBuy(mint) {
  const who = buyers(), pl = plan();
  if (!who.length) throw new Error('No ready wallet can cover its share');
  if (mode === 'pct') await send({ type: 'buyRun', mint, addresses: who, mode: 'pct', amount: String(Math.min(100, num(pctOf))) });
  else await send({ type: 'buyRun', mint, addresses: who, mode: 'sol', amount: '0', amounts: Object.fromEntries(who.map(a => [a, pl[a].toFixed(6)])) });
  for (;;) {
    st = await send({ type: 'getState' });
    const job = st.jobs?.buy;
    if (job) paintJob(job);
    if (!job || job.done) return job;
    await sleep(350);
  }
}
function fail(e, id = '#perr') {
  const el = $(id); if (el) el.textContent = e.message;
  if (/locked/i.test(e.message)) send({ type: 'getState' }).then(s => { st = s; if (!st.unlocked) renderGate(); });
}
async function buyOne() {
  if (busy || !buyers().length) return;
  busy = true; $('#perr').textContent = ''; paintAll(); renderCoins();
  try { const job = await runBuy(sel); const ok = job?.rows.filter(r => r.state === 'bought').length || 0; toast(`Bought ${label(sel)} from ${ok} of ${job?.rows.length || 0}`); }
  catch (e) { fail(e); }
  busy = false; paintAll(); renderCoins(); loadBal(); loadBags();
}
// Buys run one coin after another, each with the same split that is on screen.
async function buyAll() {
  if (busy || coins.length < 2) return;
  if (view !== 'buy') { view = 'buy'; renderView(); }
  const who = buyers(), pl = plan(), each = who.reduce((t, a) => t + pl[a], 0);
  if (!who.length) { toast('Set the amount and get wallets ready first'); return; }
  if (armedAll < Date.now()) { armedAll = Date.now() + 4000; renderCoins(); setTimeout(() => { if (!busy) renderCoins(); }, 4100); toast(mode === 'pct' ? `${coins.length} coins, ${pctOf}% of each wallet's SOL every time` : `${coins.length} coins × ${f3(each)} SOL = ${f3(coins.length * each)} SOL`); return; }
  armedAll = 0; busy = true; queue = { status: {} }; paintAll(); renderCoins();
  for (const m of [...coins]) {
    queue.status[m] = 'run'; paintCoins();
    pickCoin(m, true);
    try { const job = await runBuy(m); const ok = job?.rows.filter(r => r.state === 'bought').length || 0; queue.status[m] = `${ok ? 'ok' : 'bad'} ${ok}/${job?.rows.length || 0}`; }
    catch (e) { queue.status[m] = 'bad'; fail(e); if (/locked/i.test(e.message)) break; }
    paintCoins();
    await loadBal();
  }
  busy = false; paintAll(); renderCoins(); loadBags();
}

// ---------------- funding: send SOL from one wallet to the ready wallets ----------------
function renderFund(p) {
  if (!fund.from || !st.wallets.some(w => w.address === fund.from)) fund.from = [...st.wallets].sort((a, b) => solOf(b.address) - solOf(a.address))[0]?.address || '';
  p.innerHTML = `<h2>Fund wallets</h2>
    <p class="hint" style="margin:0 0 14px">Send SOL from one of your wallets to every ticked wallet, so each one can buy.</p>
    <label class="field"><span>Pay from</span><select id="fFrom">${st.wallets.map(w => `<option value="${w.address}" ${w.address === fund.from ? 'selected' : ''}>${esc(w.name)} · ${bal[w.address] != null ? f3(solOf(w.address)) : '–'} SOL</option>`).join('')}</select></label>
    <div class="seg" id="segFund" style="margin-bottom:10px">${[['each', 'Send each'], ['topup', 'Top up each to']].map(([k, l]) => `<button data-fk="${k}" class="${fund.kind === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="with"><input id="fAmt" class="big" type="text" inputmode="decimal" autocomplete="off" value="${esc(fund.amt)}" aria-label="SOL per wallet"><span class="unit">SOL</span></div>
    <div class="chips">${['0.05', '0.1', '0.25', '0.5', '1'].map(x => `<button data-fa="${x}">${x}</button>`).join('')}</div>
    <div class="sum"><span id="fL"></span><span class="num" id="fR"></span></div>
    <button class="btn buy wide" id="fGo"></button>
    <p class="err" id="ferr"></p><div class="note" id="fRes" hidden></div>`;
  const save = () => store.set('fund', fund);
  $('#fFrom').onchange = (e) => { fund.from = e.target.value; save(); armedFund = 0; paintAll(); };
  $('#fAmt').oninput = (e) => { fund.amt = e.target.value.trim(); save(); armedFund = 0; paintAll(); };
  $$('[data-fa]', p).forEach(b => b.onclick = () => { fund.amt = b.dataset.fa; $('#fAmt').value = fund.amt; save(); armedFund = 0; paintAll(); });
  $$('[data-fk]', p).forEach(b => b.onclick = () => { fund.kind = b.dataset.fk; save(); armedFund = 0; $$('[data-fk]', p).forEach(x => x.classList.toggle('on', x === b)); paintAll(); });
  $('#fGo').onclick = fundGo;
  paintFund();
}
// address -> SOL to send, for the ready wallets other than the paying one.
function fundPlan() {
  const a = num(fund.amt), out = {};
  for (const w of readyList()) {
    if (w === fund.from) continue;
    const v = fund.kind === 'topup' ? a - solOf(w) : a;
    if (v >= 0.0005) out[w] = v;
  }
  return out;
}
function paintFund() {
  if (!$('#fGo')) return;
  const pl = fundPlan(), n = Object.keys(pl).length, sum = Object.values(pl).reduce((t, x) => t + x, 0);
  const have = solOf(fund.from), fees = 0.002 + Math.ceil(n / 15) * 0.0001, enough = bal[fund.from] == null || have >= sum + fees;
  $('#fL').textContent = !readyList().filter(w => w !== fund.from).length ? 'Tick the wallets to fund in the list' : !n ? (fund.kind === 'topup' && num(fund.amt) ? 'Every ready wallet already has that much' : 'Enter SOL per wallet') : enough ? `${plural(n, 'wallet')} get funded` : `${nameOf(fund.from)} only has ${f3(have)} SOL`;
  $('#fL').classList.toggle('bad', !!n && !enough);
  $('#fR').textContent = n ? f3(sum) + ' SOL' : '';
  const b = $('#fGo');
  b.disabled = busy || !n || !enough;
  b.classList.toggle('armed', armedFund > Date.now());
  b.textContent = busy ? 'Sending…' : armedFund > Date.now() ? `Click again: send ${f3(sum)} SOL to ${plural(n, 'wallet')}` : n ? `Fund ${plural(n, 'wallet')} · ${f3(sum)} SOL` : 'Fund wallets';
}
async function fundGo() {
  if (busy) return;
  const pl = fundPlan(), to = Object.keys(pl); if (!to.length) return;
  if (armedFund < Date.now()) { armedFund = Date.now() + 4000; paintFund(); setTimeout(() => { if (!busy) paintFund(); }, 4100); return; }
  armedFund = 0; busy = true; $('#ferr').textContent = ''; $('#fRes').hidden = true; paintAll(); renderCoins();
  try {
    const lam = Object.fromEntries(to.map(a => [a, String(Math.round(pl[a] * 1e9))]));
    const avg = Math.round(to.reduce((t, a) => t + pl[a], 0) / to.length * 1e9);
    const r = await send({ type: 'distribute', from: fund.from, asset: { kind: 'SOL' }, recipients: to, perRecipient: String(avg), amounts: lam, label: fund.kind === 'topup' ? 'Dare top-up' : 'Dare funding' });
    const sent = to.length - (r.notSent?.length || 0), err = r.results?.find(x => !x.ok)?.error;
    const res = $('#fRes');
    if (res) { res.hidden = false; res.className = 'note' + (r.notSent?.length ? ' bad' : ''); res.textContent = `Funded ${sent} of ${plural(to.length, 'wallet')}.${r.notSent?.length ? ` ${r.notSent.length} not sent${err ? ': ' + err : ''}. Check balances before running it again.` : ''}`; }
    toast(`Funded ${sent} of ${to.length}`);
  } catch (e) { fail(e, '#ferr'); }
  busy = false; await loadBal(); paintAll(); renderCoins();
  const s = $('#fFrom'); if (s) for (const o of s.options) o.textContent = `${nameOf(o.value)} · ${bal[o.value] != null ? f3(solOf(o.value)) : '–'} SOL`;
}

// ---------------- data ----------------
async function loadInfo() {
  if (!coins.length) return;
  try { info = { ...info, ...(await send({ type: 'coinInfo', mints: coins })) }; } catch {}
  paintCoins(); paintBuy();
  const cn = $('#chName'); if (cn && sel) cn.textContent = label(sel);
}
async function loadBal() {
  try { bal = await send({ type: 'balances', addresses: st.wallets.map(w => w.address) }); } catch {}
  paintAll();
}
async function loadBags() {
  const m = sel; if (!m) return;
  try {
    const h = await send({ type: 'coinBags', mint: m, addresses: st.wallets.map(w => w.address) });
    const vals = Object.values(h.holdings || {}).map(x => BigInt(x || 0));
    if (m === sel) bags = { mint: m, raw: vals.reduce((t, x) => t + x, 0n), decimals: h.decimals ?? 6, holders: vals.filter(x => x > 0n).length };
  } catch { if (m === sel) bags = { mint: m, raw: 0n, decimals: 6, holders: 0 }; }
  paintBuy();
}

let ticking = false;
async function boot() {
  st = await send({ type: 'getState' });
  if (!st.hasVault || !st.unlocked) return renderGate();
  if (!st.wallets.length) { app.innerHTML = '<div class="gate"><span class="mark">D</span><h1>This wallet group is empty</h1><p>Dare uses the wallet group that is active in Truth. Switch to a group with wallets there, then reload.</p><a class="btn buy" href="../truth/">Open Truth</a></div>'; return; }
  const saved = store.get('ready', null), all = st.wallets.map(w => w.address);
  ready = new Set(saved ? saved.filter(a => all.includes(a)) : all);
  renderShell();
  loadInfo(); loadBal(); loadBags();
  if (ticking) return; ticking = true;
  setInterval(() => { if (!document.hidden && st?.unlocked && $('#coins')) loadInfo(); }, 5000);
  setInterval(() => { if (!document.hidden && st?.unlocked && $('#page') && !busy) loadBal(); }, 20000);
}
boot().catch(e => { app.innerHTML = `<div class="gate"><span class="mark">D</span><h1>Couldn't start</h1><p>${esc(e.message)}</p></div>`; });
