// Dare: paste a coin and its chart shows. Buy or sell from as many of your wallets as you choose, with one
// button. Adding a coin never buys it. Runs on Truth's engine (../truth/background.js) and reads the same
// encrypted vault, so the wallets you already have in Truth are here after one unlock.
import { isAddress, encode as b58enc } from '../truth/lib/base58.js?v=3.21.62';
import { rpc as rpcCall, isOnCurve, TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from '../truth/lib/solana.js?v=3.21.62';
import { watchTrades, fmtTok, agoShort, appBadge } from '../truth/lib/trades.js?v=3.21.62';

// The fonts load beside the page, not before it, so a slow Google Fonts can't hold Dare back.
{ const p = document.querySelector('link[rel=preload][as=style]'), l = document.createElement('link'); if (p) { l.rel = 'stylesheet'; l.href = p.href; document.head.append(l); } }
const send = (m) => new Promise((res, rej) => chrome.runtime.sendMessage(m, r => r?.ok ? res(r.result) : rej(new Error(r?.error || 'No response from the engine'))));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const LOCK = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V8a3 3 0 0 0-6 0z"/></svg>';
const short = (a) => a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const store = {
  get(k, d) { try { const v = localStorage.getItem('dare.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('dare.' + k, JSON.stringify(v)); } catch {} },
};
const fmtUsd = (x) => x == null || !isFinite(x) ? '–' : '$' + (x >= 1e9 ? (x / 1e9).toFixed(2) + 'B' : x >= 1e6 ? (x / 1e6).toFixed(2) + 'M' : x >= 1e3 ? (x / 1e3).toFixed(x >= 1e5 ? 0 : 1) + 'K' : x.toFixed(0));
const fmtCap = (i) => i?.mcapUsd != null ? fmtUsd(i.mcapUsd) : i?.mcapSol != null ? i.mcapSol.toFixed(1) + ' SOL' : '–';
const f3 = (x) => (Math.round(x * 1000) / 1000).toFixed(3);
const plural = (n, w, many) => `${n} ${n === 1 ? w : many || w + 's'}`;
const num = (s) => { const n = Number(s); return n > 0 && isFinite(n) ? n : 0; };
const app = $('#app');
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200); }

const RESERVE = 0.012;   // SOL every buying wallet keeps for fees and the token account (same as the engine)
const MIN_BUY = 0.001;   // the engine skips anything smaller
const SELL_FEE = 0.003;  // SOL a wallet needs to pay for a sell

let st = null;                         // engine state (wallets, settings, jobs)
let coins = store.get('coins', []);    // added coin addresses, newest first
let info = store.get('info', {});      // mint -> { symbol, name, icon, mcapUsd, curvePct, migrated } (last figures kept so the list shows at once)
let sel = store.get('sel', null);      // coin on the chart and in the ticket
let view = 'buy';                      // page: buy (coins, chart, ticket) | fund (fund wallets)
let side = 'buy';                      // ticket side: buy | sell
let ready = null;                      // Set of wallets that will trade
let usePct = store.get('usePct', 100); // "use this share of my wallets"
let split = store.get('split', 'mixed');      // mixed | even | balance | custom
// "Mixed" is the default: every wallet buys a different amount. Anyone still on the old default (Evenly) is
// moved to it once; picking Evenly again afterwards sticks.
if (!store.get('splitMixed', false)) { store.set('splitMixed', true); if (split === 'even') { split = 'mixed'; store.set('split', split); } }
let mix = {};                                 // wallet -> random weight for a mixed split; re-rolled after every buy
let custom = store.get('custom', {});         // address -> percent of the buy (custom split)
let mode = store.get('mode', 'total');        // total = split a SOL amount · pct = each wallet spends a % of its SOL
let total = store.get('total', '1');
let pctOf = store.get('pctOf', '50');
let sellPct = store.get('sellPct', '100');
// "Gather, then one sell" is switched off for now: set GATHER_ON to true to bring the button back.
const GATHER_ON = false;
let sellMode = GATHER_ON ? store.get('sellMode', 'each') : 'each';   // each = every wallet sells its own bag · gather = move the bags into one wallet, then one sell
let gatherTo = store.get('gatherTo', '');
let fund = store.get('fund', { from: '', kind: 'each', amt: '0.1' });
let bal = store.get('bal', {});        // address -> lamports (last figures kept so balances show at once)
let bags = null;                       // { mint, raw: bigint, decimals, holders, by: { address: bigint } }
const bagCache = {};                   // mint -> bags, so switching back to a coin shows its bags at once
let busy = false;                      // a trade, the buy-all queue or a funding run is going
let queue = null;                      // buy-all: { status: { mint: 'run' | 'ok 3/5' | 'bad …' } }
let feed = store.get('feed', 'trades');  // narrower screens show one list at a time: trades | holders
let shownJob = 0;                      // startedAt of the job whose rows are on screen
let armedAll = 0, armedFund = 0, armedNuke = { until: 0, key: '' };
let unit = store.get('unit', 'sol');    // show money as sol | usd
let pnl = (() => { const x = store.get('pnl', {}); return x && typeof x === 'object' ? x : {}; })();   // mint -> PnL across the wallet group (engine coinPnl); last figures kept so they show at once

globalThis.__pageBusy = () => busy || !!queue && Object.values(queue.status || {}).includes('run');   // read by truth/web/update.js
const solOf = (a) => Number(bal[a] || 0) / 1e9;
const spendable = (a) => Math.max(0, solOf(a) - RESERVE);
const bagOf = (a) => (bags && bags.mint === sel ? bags.by[a] : 0n) || 0n;
// SOL per raw token: what your whole bag would sell for (from the PnL, so the curve's price impact is in it),
// else the plain market-cap price. Used to show how much a sell is worth before you press it.
function perRaw(m = sel) {
  const d = pnl[m]; if (d && !d.error && d.heldSol > 0 && Number(d.heldRaw) > 0) return d.heldSol / Number(d.heldRaw);
  const i = info[m] || {}, dec = (bags && bags.mint === m ? bags.decimals : null) ?? d?.decimals ?? 6;
  return i.mcapSol ? i.mcapSol / 1e9 / 10 ** dec : null;
}
const worthOf = (raw) => { const p = perRaw(); return p == null ? null : Number(raw) * p; };
const usdRef = () => (pnl[sel]?.solUsd ? pnl[sel] : info[sel]) || {};
const tokTxt = (raw) => fmtTok(Number(raw), bags?.decimals ?? 6);
const worthTxt = (raw) => { const w = worthOf(raw); return w == null ? '' : '≈' + money(w, usdRef()); };
const readyList = () => st.wallets.map(w => w.address).filter(a => ready.has(a));
const nameOf = (a) => st.wallets.find(w => w.address === a)?.name || short(a);
const label = (m) => info[m]?.symbol ? '$' + info[m].symbol : short(m);
const icoHtml = (m) => `<span class="ico">${info[m]?.icon ? `<img src="${esc(info[m].icon)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc((info[m]?.symbol || m).slice(0, 2).toUpperCase())}</span>`;
const saveReady = () => store.set('ready.' + (st?.activeGroup || 'main'), [...ready]);
// A steady colour per wallet, so the same wallet is easy to spot in every list.
const hue = (a) => { let h = 0; for (let i = 0; i < 8; i++) h = (h * 31 + a.charCodeAt(i)) % 360; return h; };
const dotHtml = (a) => `<i class="wdot" style="background:hsl(${hue(a)} 70% 62%)"></i>`;

// Each ready wallet's share of the buy, in percent.
function shares() {
  const list = readyList(), out = {};
  if (!list.length) return out;
  if (split === 'custom') { for (const a of list) out[a] = num(custom[a]); return out; }
  if (split === 'balance') {
    const sum = list.reduce((t, a) => t + spendable(a), 0);
    if (sum > 0) { for (const a of list) out[a] = spendable(a) / sum * 100; return out; }
  }
  if (split === 'mixed') {
    // Uneven on purpose: each wallet gets a weight between 0.45 and 1.55, so in a 10-wallet buy the smallest
    // is roughly a third of the largest. A share is never more than the wallet can spend; what it can't take
    // goes to the others, in proportion to their weights.
    for (const a of list) mix[a] ??= 0.45 + Math.random() * 1.1;
    const t = num(total), cap = (a) => bal[a] == null || !(t > 0) ? Infinity : spendable(a) / t * 100;
    let free = list.filter(a => cap(a) > 0), left = 100;
    for (const a of list) out[a] = 0;
    for (let pass = 0; pass < list.length && free.length && left > 1e-9; pass++) {
      const sum = free.reduce((x, a) => x + mix[a], 0), over = free.filter(a => left * mix[a] / sum > cap(a) - out[a] + 1e-12);
      if (!over.length) { for (const a of free) out[a] += left * mix[a] / sum; left = 0; break; }
      for (const a of over) { left -= cap(a) - out[a]; out[a] = cap(a); }
      free = free.filter(a => !over.includes(a));
    }
    if (left > 1e-6) { const sum = list.reduce((x, a) => x + mix[a], 0); for (const a of list) out[a] += left * mix[a] / sum; }   // not enough SOL anywhere: show it, the ticket flags the short wallets
    return out;
  }
  for (const a of list) out[a] = 100 / list.length;
  return out;
}
const remix = () => { mix = {}; };
// What each ready wallet spends with the amounts on screen, in SOL.
function plan() {
  const out = {};
  if (mode === 'pct') { const p = Math.min(100, num(pctOf)); for (const a of readyList()) out[a] = spendable(a) * p / 100; return out; }
  const t = num(total), sh = shares();
  for (const a of readyList()) out[a] = t * (sh[a] || 0) / 100;
  return out;
}
// Wallets that will actually buy (enough SOL, above the minimum) or sell (hold the coin, can pay the fee).
function buyers() { const pl = plan(); return readyList().filter(a => pl[a] >= MIN_BUY && (bal[a] == null || pl[a] <= spendable(a) + 1e-9)); }
// Wallets that never sell: ones you locked, and the coin's dev wallet (the engine enforces both on every sell).
let locks = { list: [], auto: true };
const devOf = (m = sel) => info[m]?.creator || null;
const lockWhy = (a) => locks.list.includes(a) ? 'Locked' : locks.auto && a === devOf() ? 'Dev wallet' : '';
function sellers() { return readyList().filter(a => !lockWhy(a) && bagOf(a) > 0n && (bal[a] == null || solOf(a) >= SELL_FEE)); }
async function loadLocks() { try { locks = await send({ type: 'sellLocks' }); } catch {} }
async function setLocks(next) { try { locks = await send({ type: 'setSellLocks', ...next }); } catch (e) { toast(e.message); } renderWallets(); paintAll(); }

// "Use 25% of my wallets": picks that share at random. Buying prefers wallets that have SOL; selling
// picks among the wallets holding the coin.
function pickShare(p) {
  usePct = Math.max(0, Math.min(100, Math.round(p))); store.set('usePct', usePct);
  const all = st.wallets.map(w => w.address), shuffle = (l) => l.map(a => [Math.random(), a]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  let pool, base;
  if (side === 'sell') { pool = shuffle(all.filter(a => bagOf(a) > 0n)); base = pool.length; }
  else { pool = [...shuffle(all.filter(a => spendable(a) >= MIN_BUY)), ...shuffle(all.filter(a => spendable(a) < MIN_BUY))]; base = all.length; }
  const n = usePct === 0 ? 0 : Math.max(1, Math.round(base * usePct / 100));
  ready = new Set(pool.slice(0, n)); saveReady();
  $$('.w').forEach(l => { const t = $('.tg', l); if (t) t.checked = ready.has(l.dataset.w); });
  paintAll();
}

// Money in the unit picked (SOL, or USD at the live SOL price).
function money(sol, d, signed) {
  if (sol == null || !isFinite(sol)) return '–';
  const usd = unit === 'usd' && d?.solUsd, v = usd ? sol * d.solUsd : sol, a = Math.abs(v);
  const sign = signed ? (v > 0.0000005 ? '+' : v < -0.0000005 ? '−' : '') : v < 0 ? '−' : '';
  return sign + (usd ? '$' + (a >= 1000 ? a.toLocaleString('en-US', { maximumFractionDigits: 0 }) : a.toFixed(2)) : a.toFixed(3) + ' SOL');
}
const pctTxt = (p) => p == null ? '' : (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toFixed(Math.abs(p) >= 100 ? 0 : 1) + '%';
const tone = (v) => v == null || Math.abs(v) < 0.0000005 ? '' : v > 0 ? 'gain' : 'loss';
const unitSeg = () => `<div class="seg small unitseg">${[['sol', 'SOL'], ['usd', 'USD']].map(([k, l]) => `<button data-un="${k}" class="${unit === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
function wireUnit(root) {
  $$('[data-un]', root).forEach(b => b.onclick = () => { unit = b.dataset.un; store.set('unit', unit); $$('[data-un]').forEach(x => x.classList.toggle('on', x.dataset.un === unit)); paintPnl(); paintPnlPage(); paintLiq(); paintTrades(); });
}

// ---------------- gate: no vault yet, or locked ----------------
const MARK = '<span class="mark" aria-hidden="true">D</span>';
function renderGate() {
  if (!st.hasVault || !(st.allCount ?? st.wallets.length)) {
    app.innerHTML = `<div class="gate">${MARK}<h1>Add wallets in Truth first</h1>
      <p>Dare trades with the wallets in your Truth vault on this browser. Create the vault and add wallets there, then come back.</p>
      <a class="btn brand" href="../truth/">Open Truth</a></div>`;
    return;
  }
  app.innerHTML = `<div class="gate">${MARK}<h1>Unlock Dare</h1>
    <p>${plural(st.allCount ?? st.wallets.length, 'wallet')} in your Truth vault. Same password as Truth.</p>
    <label class="field"><span>Password</span><input id="pw" type="password" autocomplete="current-password"></label>
    <button class="btn brand wide" id="unlock">Unlock</button><p class="err" id="gerr"></p></div>`;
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
    <header class="top">${MARK}<b class="word">Dare</b>
      <nav id="nav" aria-label="Pages">${[['buy', 'Trade'], ['pnl', 'PnL'], ['fund', 'Fund wallets']].map(([k, l]) => `<button data-v="${k}">${l}</button>`).join('')}</nav><span class="sp"></span>
      ${groupPicker()}<span class="pill" id="pillSet"></span><a class="pill" href="../truth/">Truth</a><button class="pill" id="lock">Lock</button></header>
    <div id="page"></div>`;
  $('#pillSet').textContent = `${st.settings.slippagePct}% slippage, ${({ auto: 'auto route', jupiter: 'Jupiter', pumpportal: 'PumpPortal' })[st.settings.buyRoute] || 'auto route'}`;
  $('#pillSet').title = 'Slippage and route come from Truth, in Settings';
  $('#lock').onclick = async () => { st = await send({ type: 'lock' }); renderGate(); };
  wireGroupPicker();
  $$('[data-v]').forEach(b => b.onclick = () => { if (view === b.dataset.v) return; view = b.dataset.v; renderView(); });
  renderView();
}
// Trade: add a coin, see its chart, trade when you want. Fund wallets: its own page.
function renderView() {
  $$('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  shownJob = 0; chartShown = '';
  if (view !== 'buy') stopTrades();
  if (view === 'pnl') { $('#page').innerHTML = '<div class="grid pnlgrid"><section class="card" id="pnlPage"></section></div>'; renderPnlPage(); return; }
  if (view === 'fund') {
    $('#page').innerHTML = `<div class="grid fundgrid">
      <section class="card" id="wallets"></section>
      <aside class="card ticket" id="fundPanel"></aside></div>`;
    renderFund($('#fundPanel')); renderWallets();
    return;
  }
  $('#page').innerHTML = `<div class="grid">
      <section class="card col-coins">
        <div class="add"><input id="imp" type="text" spellcheck="false" autocomplete="off" placeholder="Paste a coin address or pump.fun link" aria-label="Coin address"><button class="btn brand" id="impGo">Add</button></div>
        <p class="hint" id="impMsg">Adding a coin shows its chart. It doesn't buy anything.</p>
        <div id="coins"></div>
        <button class="link" id="buyAll"></button>
      </section>
      <div class="col-mid">
        <section class="card" id="chart"></section>
        <section class="card" id="wallets"></section>
      </div>
      <div class="col-right">
        <aside class="card ticket" id="side"></aside>
        <div class="feeds" data-feed="${feed}">
          <div class="feedtabs" role="tablist">${[['trades', 'Live trades'], ['holders', 'Holders']].map(([k, l]) => `<button role="tab" data-fd="${k}" aria-selected="${feed === k}">${l} <i id="fdN-${k}"></i></button>`).join('')}</div>
          <section class="card trades" id="trades"></section>
          <section class="card holders" id="holders"></section>
        </div>
      </div>
    </div>`;
  $('#impGo').onclick = importCoins;
  $('#imp').onkeydown = (e) => { if (e.key === 'Enter') importCoins(); };
  $('#imp').onpaste = () => setTimeout(importCoins, 0);   // pasting a CA adds it straight away
  $('#buyAll').onclick = buyAll;
  $$('[data-fd]').forEach(b => b.onclick = () => { feed = b.dataset.fd; store.set('feed', feed); $('.feeds').dataset.feed = feed; $$('[data-fd]').forEach(x => x.setAttribute('aria-selected', String(x === b))); paintTrades(); paintHolders(); });
  renderCoins(); renderChart(); renderTrades(); renderHolders(); renderWallets(); renderSide(); startTrades();
}

function importCoins() {
  const box = $('#imp'), msg = $('#impMsg'); if (!box.value.trim()) return;
  const found = [...new Set((box.value.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) || []).filter(a => isAddress(a)))];
  const fresh = found.filter(m => !coins.includes(m));
  if (!found.length) { msg.textContent = 'No coin address found in that text'; return; }
  if (coins.length + fresh.length > 40) { msg.textContent = 'Up to 40 coins at a time. Remove some first.'; return; }
  coins = [...fresh, ...coins]; store.set('coins', coins);
  box.value = '';
  msg.textContent = fresh.length ? `Added ${plural(fresh.length, 'coin')}. Nothing bought.` : 'Already in your list';
  renderCoins();
  pickCoin(fresh[0] || found[0], true);
  loadInfo();
}
function pickCoin(m, force) {
  if (sel === m && !force) return;
  sel = m; store.set('sel', sel); bags = bagCache[m] || null; shownJob = 0;
  $$('.coin').forEach(c => c.classList.toggle('on', c.dataset.m === m));
  renderChart(); renderSide(); paintWallets(); startTrades();
  loadBags(); loadPnl(m); loadInfo([m]); loadOwn(); loadHolders(); paintHolders();
}

// ---------------- chart: shows for any added coin, bought or not ----------------
let chartSrc = store.get('chartSrc', 'dex');   // dex = DexScreener · bird = Birdeye
const pairs = {}, pairLiq = {};               // mint -> DexScreener pair address ('' when none yet) · its pool's SOL
let chartShown = '';                           // what the iframe is showing, so price ticks never reload it
async function dexPair(mint) {
  if (pairs[mint] != null) return pairs[mint];
  try {
    const r = await fetch('https://api.dexscreener.com/latest/dex/tokens/' + mint, { signal: AbortSignal.timeout(6000) });
    const list = ((await r.json())?.pairs || []).filter(p => p.chainId === 'solana');
    list.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
    pairs[mint] = list[0]?.pairAddress || '';
    const top = list[0];   // the SOL side of the biggest pool, for "Others' liquidity" after graduation
    if (top?.liquidity) pairLiq[mint] = { sol: top.quoteToken?.address === 'So11111111111111111111111111111111111111112' ? Number(top.liquidity.quote) || null : top.baseToken?.address === 'So11111111111111111111111111111111111111112' ? Number(top.liquidity.base) || null : null, usd: top.liquidity.usd ?? null, at: Date.now() };
  } catch { return ''; }   // not cached: try again next time
  return pairs[mint];
}
const birdUrl = (m) => `https://birdeye.so/tv-widget/${m}?chain=solana&viewMode=pair&chartInterval=1&chartType=CANDLE&chartLeftToolbar=hide&theme=dark`;
const dexUrl = (pair) => `https://dexscreener.com/solana/${pair}?embed=1&loadChartSettings=0&trades=0&tabs=0&info=0&chartLeftToolbar=0&chartTheme=dark&theme=dark&chartStyle=1&chartType=usd&interval=1`;
async function renderChart() {
  const box = $('#chart'); if (!box) return;
  const m = sel && coins.includes(sel) ? sel : null;
  if (!m) { chartShown = ''; box.innerHTML = '<div class="empty tall"><b>Paste a coin to see its chart</b>Nothing is bought until you press Buy.</div>'; return; }
  if (!$('#chartFrame') || box.dataset.m !== m) {
    box.dataset.m = m;
    box.innerHTML = `<div class="coinbar">${icoHtml(m)}
        <div class="cb-name"><h1 id="cbName"></h1><button class="ca" id="cbCa" title="Copy address">${esc(m)}</button></div>
        <div class="cb-stat"><span>Market cap</span><b id="cbMc">–</b></div>
        <div class="cb-stat"><span>Bonding curve</span><b id="cbCv">–</b><div class="bar"><i id="cbBar"></i></div></div>
        <div class="cb-stat cb-liq" id="cbLiqBox" title=""><span>Others' liquidity</span><b id="cbLiq">–</b></div>
        <div class="seg small" id="chSrc">${[['dex', 'DexScreener'], ['bird', 'Birdeye']].map(([k, l]) => `<button data-cs="${k}">${l}</button>`).join('')}</div>
      </div>
      <div class="pnlbar">
        <div class="ps"><span>Bought</span><b id="pB">–</b><small id="pBn"></small></div>
        <div class="ps"><span>Sold</span><b id="pS">–</b><small id="pSn"></small></div>
        <div class="ps"><span>Own</span><b id="pO">–</b><small id="pOn"></small></div>
        <div class="ps"><span>PnL</span><b id="pP">–</b><small id="pPn"></small></div>
        <div class="ps"><span>Buy fees</span><b id="pF">–</b><small id="pFn"></small></div>
        <span class="sp"></span>${unitSeg()}<button class="link" id="pnlCard">PnL card</button><button class="link" id="pnlRef">Refresh</button>
      </div>
      <div class="chartbox"><iframe id="chartFrame" title="Price chart" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms" referrerpolicy="no-referrer" allow="clipboard-write"></iframe><p class="chartmsg" id="chMsg"></p></div>`;
    $('#pnlCard').onclick = () => { const d = pnl[m]; if (!d || d.error || d.pnlSol == null) return toast('No PnL to show yet'); openPnlCard(cardOf(label(m), 'Coin PnL', d.boughtSol, d.soldSol, d.heldSol, d.pnlSol, d.solUsd, plural(d.buys, 'buy') + ', ' + plural(d.sells, 'sell'))); };
    $('#cbCa').onclick = () => navigator.clipboard?.writeText(m).then(() => toast('Address copied'));
    $$('[data-cs]', box).forEach(b => b.onclick = () => { chartSrc = b.dataset.cs; store.set('chartSrc', chartSrc); renderChart(); });
    wireUnit(box); $('#pnlRef').onclick = () => { $('#pP').textContent = '…'; loadPnl(m, true); };
    chartShown = '';
    paintCoinBar(); paintPnl();
  }
  $$('[data-cs]', box).forEach(b => b.classList.toggle('on', b.dataset.cs === chartSrc));
  let url = birdUrl(m), note = '';
  if (chartSrc === 'dex') {
    const pair = await dexPair(m);
    if (m !== sel || !$('#chartFrame')) return;   // another coin was picked while this one was looking up
    if (pair) url = dexUrl(pair); else note = 'DexScreener has no chart for this coin yet, so this is Birdeye.';
  }
  $('#chMsg').textContent = note;
  if (chartShown !== url) { chartShown = url; $('#chartFrame').src = url; }
}
let lastCap = {};
function paintCoinBar() {
  if (!$('#cbName') || !sel) return;
  const i = info[sel] || {};
  $('#cbName').textContent = i.symbol ? `$${i.symbol}` : short(sel);
  $('#cbName').title = i.name || '';
  const mc = $('#cbMc'), cap = i.mcapUsd ?? i.mcapSol ?? null;
  mc.textContent = fmtCap(i);
  if (cap != null && lastCap[sel] != null && cap !== lastCap[sel]) { mc.classList.remove('up', 'down'); void mc.offsetWidth; mc.classList.add(cap > lastCap[sel] ? 'up' : 'down'); }
  if (cap != null) lastCap[sel] = cap;
  $('#cbCv').textContent = i.migrated == null ? '–' : i.migrated ? 'Graduated' : `${(i.curvePct || 0).toFixed(1)}%`;
  $('#cbBar').style.width = (i.migrated ? 100 : Math.min(100, i.curvePct || 0)) + '%';
  const ico = $('.coinbar .ico');
  if (i.icon && ico && !$('img', ico)) ico.outerHTML = icoHtml(sel);
  paintLiq();
}
// Others' liquidity: the SOL other people have put in by buying (less what they sold), and nothing else. It is
// the pool's SOL minus what your own wallets, in every group, and the wallets you sent the coin to put in.
function paintLiq() {
  const el = $('#cbLiq'); if (!el || !sel) return;
  const i = info[sel] || {}, pl = pairLiq[sel], ow = owned[sel], v = othersLiq(sel);
  const pool = i.migrated ? pl?.sol ?? null : i.liqSol ?? null;
  el.textContent = v != null ? money(v, i) : pool != null && !ow?.err ? '…' : '–';
  $('#cbLiqBox').title = v == null ? (ow?.err ? 'Couldn\'t read your wallets\' trades from the RPC' : 'Working out which SOL is yours…') : `SOL other people put in by buying, less their sells. Your wallets and wallets you sent the coin to are not counted.\n${i.migrated ? 'Trading pool' : 'Bonding curve'} holds ${f3(pool)} SOL in all.`;
}
function othersLiq(m) {
  const i = info[m] || {}, pool = i.migrated ? pairLiq[m]?.sol ?? null : i.liqSol ?? null, net = owned[m]?.netLam;
  return pool == null || net == null ? null : Math.max(0, Math.min(pool, pool - net / 1e9));
}

// ---------------- PnL: bought, sold, own and profit for a coin across the wallet group ----------------
const supplyPct = (d) => Number(d.heldRaw) / 10 ** (d.decimals ?? 6) / 1e9 * 100;
const pnlNote = (d) => d.failed ? `${plural(d.failed, 'wallet')} couldn't be read, so this may be short` : d.partial ? 'Very long history: oldest trades not counted' : d.noBuys ? 'No buys found in these wallets' : '';
// Buy fees: network and priority fees plus trading fees (pump.fun, creator, PumpPortal). Already inside PnL.
const feeNote = (d) => !d.buys ? '' : d.feeUnknownBuys ? `network only on ${plural(d.feeUnknownBuys, 'buy')}` : d.boughtSol > 0 ? `${(d.feeBuySol / d.boughtSol * 100).toFixed(2)}% of what you spent` : '';
const feeTip = (d) => `Network and priority: ${money(d.feeBuyNetSol, d)}\nTrading fees (pump.fun, creator, PumpPortal): ${money(d.feeBuyTradeSol, d)}\nToken-account rent, not counted as a fee: ${money(d.rentSol, d)}\nFees on sells: ${money(d.feeSellSol, d)}${d.feeUnknownBuys ? `\n${plural(d.feeUnknownBuys, 'buy')} happened off the bonding curve, where only the network fee can be measured.` : ''}`;
function paintPnl() {
  if (!$('#pB') || !sel) return;
  const d = pnl[sel];
  if (!d || d.error) { for (const id of ['pB', 'pS', 'pO', 'pP', 'pF']) $('#' + id).textContent = d?.error ? '–' : '…'; for (const id of ['pBn', 'pSn', 'pOn', 'pFn']) $('#' + id).textContent = ''; $('#pPn').textContent = d?.error || ''; $('#pP').className = ''; return; }
  $('#pB').textContent = money(d.boughtSol, d); $('#pBn').textContent = plural(d.buys, 'buy');
  $('#pS').textContent = money(d.soldSol, d); $('#pSn').textContent = plural(d.sells, 'sell');
  $('#pO').textContent = d.heldRaw === '0' ? 'None' : money(d.heldSol, d); $('#pOn').textContent = d.heldRaw === '0' ? '' : `${supplyPct(d).toFixed(2)}% of supply, ${plural(d.holders, 'wallet')}`;
  $('#pP').textContent = money(d.pnlSol, d, true); $('#pP').className = tone(d.pnlSol);
  $('#pF').textContent = money(d.feeBuySol, d); $('#pFn').textContent = feeNote(d); $('#pF').parentElement.title = feeTip(d);
  const n = $('#pPn'); n.textContent = [pctTxt(d.pct), pnlNote(d)].filter(Boolean).join(' · '); n.className = pnlNote(d) ? '' : tone(d.pnlSol);
}
const pnlLoading = new Set();
// The last figures for each coin are kept in the browser, so a coin's PnL is on screen the moment you open it
// and the fresh numbers replace it when they arrive (a failed refresh keeps the old numbers).
async function loadPnl(m = sel, force = false) {
  if (!m || pnlLoading.has(m)) return;
  const g = st?.activeGroup; pnlLoading.add(m);
  try { const d = await send({ type: 'coinPnl', mint: m, force }); if (g !== st?.activeGroup) { pnlLoading.delete(m); return loadPnl(m, force); } pnl[m] = d; savePnl(); }
  catch (e) { if (!pnl[m] || pnl[m].error) pnl[m] = { error: e.message }; }
  pnlLoading.delete(m);
  paintPnl(); paintPnlPage(); paintLiq();
}
function savePnl() { const keep = {}; for (const m of coins) if (pnl[m] && !pnl[m].error) keep[m] = pnl[m]; try { store.set('pnl', keep); } catch {} }
function renderPnlPage() {
  const box = $('#pnlPage'); if (!box) return;
  if (!coins.length) { box.innerHTML = '<div class="empty tall"><b>No coins yet</b>Add a coin on the Trade page and its PnL shows here.</div>'; return; }
  box.innerHTML = `<div class="row"><h2>PnL by coin</h2><span class="sp"></span>${unitSeg()}<button class="link" id="pnlCardAll">PnL card</button><button class="link" id="pnlAll">Refresh all</button></div>
    <p class="hint" style="margin:4px 0 14px">Counted across every wallet in the group as one wallet, from the chain. Own is what the bag would sell for right now.</p>
    <div class="pt"><div class="ph"><span>Coin</span><span class="r">Bought</span><span class="r">Sold</span><span class="r">Own</span><span class="r">PnL</span><span class="r">Return</span><span class="r">Buy fees</span></div>
      ${coins.map(m => `<div class="pr" data-pm="${m}" role="button" tabindex="0">${icoHtml(m)}<span class="cn"><span class="nm">${esc(label(m))}</span><span class="sub">${esc(info[m]?.name || short(m))}</span></span>
        <span class="r" data-f="b">…</span><span class="r" data-f="s">…</span><span class="r" data-f="o">…</span><span class="r" data-f="p">…</span><span class="r" data-f="r"></span><span class="r" data-f="f"></span></div>`).join('')}
      <div class="pr total"><span></span><span class="cn"><span class="nm">All coins</span><span class="sub" id="ptNote"></span></span>
        <span class="r" id="ptB"></span><span class="r" id="ptS"></span><span class="r" id="ptO"></span><span class="r" id="ptP"></span><span class="r" id="ptR"></span><span class="r" id="ptF"></span></div></div>`;
  wireUnit(box);
  $$('.pr[data-pm]', box).forEach(el => { const go = () => { view = 'buy'; renderView(); pickCoin(el.dataset.pm, true); }; el.onclick = go; el.onkeydown = (e) => { if (e.key === 'Enter') go(); }; });
  const loadAll = async (force) => {
    const todo = [...coins].filter(m => force || !pnl[m] || pnl[m].error || Date.now() - (pnl[m].at || 0) > 20000);
    const next = async () => { while (todo.length) { if (!$('#pnlPage')) return; await loadPnl(todo.shift(), force); } };
    await Promise.all([next(), next(), next()]);
  };
  $('#pnlAll').onclick = () => { $$('.pr[data-pm] [data-f="p"]', box).forEach(x => { x.textContent = '…'; x.className = 'r'; }); loadAll(true); };
  $('#pnlCardAll').onclick = () => {
    const ok = coins.map(m => pnl[m]).filter(d => d && !d.error), t = (k) => ok.reduce((x, d) => x + (d[k] || 0), 0);
    if (!ok.length) return toast('No PnL to show yet');
    openPnlCard(cardOf('All coins', 'Total PnL', t('boughtSol'), t('soldSol'), t('heldSol'), t('pnlSol'), ok.find(d => d.solUsd)?.solUsd, plural(ok.length, 'coin')));
  };
  paintPnlPage(); loadAll(false);
}

// ---------------- PnL card (Truth's shareable image, with Dare's numbers) ----------------
function cardOf(title, sub, bought, sold, held, p, solUsd, note) {
  const v = (x) => solUsd ? '$' + (x * solUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : x.toFixed(3) + ' SOL';
  return { title, sub, pnlSol: p, pnlUsd: solUsd ? p * solUsd : null, pct: bought > 0 ? p / bought * 100 : null, note,
    stats: [['Bought', v(bought)], ['Sold', v(sold)], ['Own', held > 0 ? v(held) : 'None']] };
}
let cardBg = null;
const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
function drawPnlCard(cv, d, img) {
  const W = cv.width = 1200, H = cv.height = 675, x = cv.getContext('2d');
  x.fillStyle = '#15101c'; x.fillRect(0, 0, W, H);
  if (img) { const s = Math.max(W / img.width, H / img.height), w = img.width * s, h = img.height * s; x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); }
  const g = x.createLinearGradient(0, 0, W * 0.78, 0); g.addColorStop(0, 'rgba(14,9,20,.94)'); g.addColorStop(1, 'rgba(14,9,20,.25)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const font = (px, wt = 700, fam = '"Bricolage Grotesque", "DM Sans"') => { x.font = `${wt} ${px}px ${fam}, system-ui, sans-serif`; };
  const up = d.pnlSol >= 0, col = up ? '#37d99a' : '#ff5d73', sg = (v) => v >= 0 ? '+' : '−';
  x.textBaseline = 'alphabetic';
  font(32, 800); x.fillStyle = '#ff7a2f'; x.fillText('Dare', 64, 86);
  const bw = x.measureText('Dare').width;
  font(22, 500, '"DM Sans"'); x.fillStyle = 'rgba(255,255,255,.6)'; x.fillText([d.sub, d.note].filter(Boolean).join('  ·  '), 64 + bw + 22, 86);
  font(64, 800); x.fillStyle = '#fff'; x.fillText(d.title.length > 24 ? d.title.slice(0, 23) + '…' : d.title, 64, 196);
  const big = d.pnlUsd != null ? sg(d.pnlUsd) + '$' + Math.abs(d.pnlUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : sg(d.pnlSol) + Math.abs(d.pnlSol).toFixed(3) + ' SOL';
  font(big.length > 12 ? 104 : 132, 800); x.fillStyle = col; x.fillText(big, 60, 356);
  font(40, 700, '"DM Sans"');
  x.fillText([d.pnlUsd != null ? sg(d.pnlSol) + Math.abs(d.pnlSol).toFixed(3) + ' SOL' : '', d.pct != null ? sg(d.pct) + Math.abs(d.pct).toFixed(1) + '%' : ''].filter(Boolean).join('   ·   '), 64, 424);
  let cx = 64;
  for (const [k, v] of d.stats) {
    font(20, 500, '"DM Sans"'); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillText(k.toUpperCase(), cx, 528);
    font(32, 700, '"DM Sans"'); x.fillStyle = '#fff'; x.fillText(v, cx, 572);
    cx += Math.max(x.measureText(v).width, 150) + 56;
  }
  font(20, 500, '"DM Sans"'); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillText(new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), 64, 632);
}
async function openPnlCard(d) {
  $('#pnlcard')?.remove();
  const o = document.createElement('div'); o.id = 'pnlcard'; o.className = 'pnlcard';
  o.innerHTML = `<div class="pnlcard-in" role="dialog" aria-modal="true" aria-label="PnL card"><canvas></canvas>
    <div class="pc-actions"><label class="btn">Choose photo<input type="file" id="pcFile" accept="image/*" hidden></label><button class="btn brand" id="pcSave">Save image</button><button class="btn" id="pcCopy">Copy image</button><button class="btn" id="pcClose">Close</button></div></div>`;
  document.body.appendChild(o);
  const cv = $('canvas', o);
  try { await document.fonts.load('800 64px "Bricolage Grotesque"'); await document.fonts.load('700 40px "DM Sans"'); } catch {}
  // Your own photo if you picked one (here or on Truth), otherwise Truth's default.
  const saved = () => store.get('pnlBg', '') || (() => { try { return JSON.parse(localStorage.getItem('truth.pnlBg') || '""'); } catch { return ''; } })();
  const paint = async () => drawPnlCard(cv, d, cardBg || (cardBg = await loadImg(saved() || '../truth/images/bg.jpg')));
  await paint();
  const close = () => o.remove();
  o.addEventListener('click', (e) => { if (e.target === o) close(); });
  $('#pcClose', o).onclick = close;
  $('#pcFile', o).onchange = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = async () => {
      const img = await loadImg(String(rd.result)); if (!img) return toast('Couldn\'t read that image');
      const c = document.createElement('canvas'), k = Math.min(1, 1400 / Math.max(img.width, img.height));
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      try { store.set('pnlBg', c.toDataURL('image/jpeg', 0.82)); } catch {}
      cardBg = img; paint();
    };
    rd.readAsDataURL(f);
  };
  $('#pcSave', o).onclick = () => cv.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `pnl-${d.title.replace(/[^a-z0-9]+/gi, '') || 'dare'}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }, 'image/png');
  $('#pcCopy', o).onclick = () => cv.toBlob(async (b) => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); toast('Image copied'); } catch { toast('Couldn\'t copy. Use Save image.'); } }, 'image/png');
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#pnlcard')?.remove(); });
function paintPnlPage() {
  if (!$('#pnlPage .pt')) return;
  const t = { b: 0, s: 0, o: 0, p: 0, f: 0, n: 0, usd: null };
  for (const el of $$('.pr[data-pm]')) {
    const d = pnl[el.dataset.pm], f = (k) => $(`[data-f="${k}"]`, el);
    if (!d) continue;
    if (d.error) { f('b').textContent = f('s').textContent = f('o').textContent = '–'; f('p').textContent = 'failed'; f('p').title = d.error; continue; }
    f('b').textContent = money(d.boughtSol, d); f('s').textContent = money(d.soldSol, d); f('o').textContent = d.heldRaw === '0' ? 'None' : money(d.heldSol, d);
    f('p').textContent = money(d.pnlSol, d, true); f('p').className = 'r ' + tone(d.pnlSol); f('p').title = pnlNote(d);
    f('r').textContent = pctTxt(d.pct); f('r').className = 'r ' + tone(d.pnlSol);
    f('f').textContent = money(d.feeBuySol, d); f('f').title = feeTip(d);
    t.f += d.feeBuySol || 0; t.b += d.boughtSol; t.s += d.soldSol; t.o += d.heldSol || 0; t.p += d.pnlSol || 0; t.n++; t.usd = d.solUsd || t.usd;
  }
  const d = { solUsd: t.usd }, pct = t.b > 0 ? t.p / t.b * 100 : null;
  $('#ptNote').textContent = t.n < coins.length ? `${t.n} of ${coins.length} loaded` : plural(t.n, 'coin');
  $('#ptB').textContent = money(t.b, d); $('#ptS').textContent = money(t.s, d); $('#ptO').textContent = money(t.o, d);
  $('#ptF').textContent = money(t.f, d);
  $('#ptP').textContent = money(t.p, d, true); $('#ptP').className = 'r ' + tone(t.p); $('#ptR').textContent = pctTxt(pct); $('#ptR').className = 'r ' + tone(t.p);
}

// ---------------- coin list ----------------
function renderCoins() {
  const box = $('#coins'); if (!box) return;
  const all = $('#buyAll');
  all.hidden = coins.length < 2;
  all.textContent = armedAll > Date.now() ? `Click again to buy all ${coins.length}` : `Buy all ${coins.length} coins`;
  all.disabled = busy;
  if (!coins.length) { box.innerHTML = '<div class="empty"><b>No coins yet</b>Paste one above.</div>'; return; }
  box.innerHTML = `<ul class="coins">${coins.map(m => `<li><div class="coin${m === sel ? ' on' : ''}" data-m="${m}" role="button" tabindex="0">
    ${icoHtml(m)}<span class="cn"><span class="nm" data-f="nm"></span><span class="sub" data-f="sub"></span></span>
    <span class="mc"><span data-f="mc"></span><small data-f="st"></small></span>
    <button class="x" data-x="${m}" title="Remove" aria-label="Remove coin">×</button></div></li>`).join('')}</ul>`;
  $$('.coin', box).forEach(el => {
    el.onclick = (e) => { if (!e.target.closest('[data-x]')) pickCoin(el.dataset.m); };
    el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickCoin(el.dataset.m); } };
  });
  $$('[data-x]', box).forEach(b => b.onclick = () => {
    coins = coins.filter(m => m !== b.dataset.x); store.set('coins', coins);
    if (sel === b.dataset.x) { sel = coins[0] || null; store.set('sel', sel); bags = sel ? bagCache[sel] || null : null; shownJob = 0; renderChart(); renderSide(); loadBags(); startTrades(); }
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

// ---------------- wallets: who trades, and each one's share ----------------
function renderWallets() {
  const box = $('#wallets'); if (!box) return;
  const cols = view === 'fund' ? ['', 'Gets'] : side === 'sell' ? ['Bag', 'Sells'] : ['Share', 'Spends'];
  box.innerHTML = `
    <div class="row"><h2 id="wTitle"></h2><span class="sp"></span>
      <button class="link" id="wCopy" title="Copy every wallet address in this group, one per line">Copy addresses</button><button class="link" id="wAll">All</button><button class="link" id="wFund">${side === 'sell' && view !== 'fund' ? 'Holding' : 'Funded'}</button><button class="link" id="wNone">None</button></div>
    <div class="row splitbar" ${view === 'fund' || side === 'sell' ? 'hidden' : ''}><span class="muted">Split the buy</span>
      <div class="seg small" id="segSplit">${[['mixed', 'Mixed'], ['even', 'Evenly'], ['balance', 'By balance'], ['custom', 'My own %']].map(([k, l]) => `<button data-s="${k}" class="${split === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <button class="link" id="wRand" title="${split === 'mixed' ? 'Deal new uneven amounts' : 'Uneven shares that still add up to 100%'}">${split === 'mixed' ? 'Reshuffle' : 'Randomize'}</button><span class="sp"></span><span class="muted" id="shSum"></span></div>
    <div class="wt"><div class="wh"><span></span><span>Wallet</span><span class="r">SOL</span><span class="r">${cols[0]}</span><span class="r">${cols[1]}</span></div>
      ${st.wallets.map(w => `<label class="w" data-w="${w.address}"><input type="checkbox" class="tg" ${ready.has(w.address) ? 'checked' : ''} aria-label="Use ${esc(w.name)}"><span class="n">${dotHtml(w.address)}${esc(w.name)}<button class="lk" data-lk="${w.address}" title="Never sell from this wallet" aria-label="Never sell from ${esc(w.name)}" aria-pressed="false">${LOCK}</button><em class="lkt"></em></span><span class="b r">–</span>
        <span class="r">${view !== 'fund' && side === 'buy' && split === 'custom' ? `<span class="pin"><input class="pc" inputmode="decimal" value="${esc(custom[w.address] ?? '')}" placeholder="0" aria-label="Share for ${esc(w.name)}"><i>%</i></span>` : '<span class="sh"></span>'}</span><span class="sp2 r">–</span></label>`).join('')}</div>
    <p class="hint" id="wHint"></p>
    <label class="lkauto"><input type="checkbox" id="lkAuto" ${locks.auto ? 'checked' : ''}> The coin's dev wallet never sells</label>`;
  $$('[data-lk]', box).forEach(b => b.onclick = (e) => {
    e.preventDefault(); e.stopPropagation();
    const a = b.dataset.lk, on = locks.list.includes(a);
    setLocks({ list: on ? locks.list.filter(x => x !== a) : [...locks.list, a] });
    toast(on ? `${nameOf(a)} can sell again` : `${nameOf(a)} will never sell`);
  });
  $('#lkAuto').onchange = (e) => setLocks({ auto: e.target.checked });
  const setReady = (fn) => { ready = new Set(st.wallets.filter(fn).map(w => w.address)); saveReady(); $$('.w', box).forEach(l => { $('.tg', l).checked = ready.has(l.dataset.w); }); paintAll(); };
  $('#wCopy').onclick = async () => {
    const list = st.wallets.map(w => w.address), g = st.groups?.find(x => x.id === st.activeGroup)?.name;
    try { await navigator.clipboard.writeText(list.join('\n')); toast(`Copied ${plural(list.length, 'address', 'addresses')}${g ? ' from ' + g : ''}`); }
    catch { toast('Couldn\'t copy. Allow clipboard access and try again.'); }
  };
  $('#wAll').onclick = () => setReady(() => true);
  $('#wNone').onclick = () => setReady(() => false);
  $('#wFund').onclick = () => setReady(w => side === 'sell' && view !== 'fund' ? bagOf(w.address) > 0n : spendable(w.address) >= MIN_BUY);
  $$('[data-s]', box).forEach(b => b.onclick = () => {
    if (b.dataset.s === 'custom' && split !== 'custom') { const sh = shares(); custom = {}; for (const a in sh) custom[a] = String(Math.round(sh[a] * 100) / 100); store.set('custom', custom); }
    split = b.dataset.s; store.set('split', split); renderWallets(); paintAll();
  });
  $('#wRand').onclick = () => {
    if (split === 'mixed') { remix(); paintAll(); return; }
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
  if (!$('#wTitle')) return;
  const list = readyList();
  for (const l of $$('.w')) {
    const a = l.dataset.w, why = lockWhy(a), b = $('.lk', l);
    if (b) { b.classList.toggle('on', locks.list.includes(a)); b.setAttribute('aria-pressed', String(locks.list.includes(a))); }
    const t = $('.lkt', l); if (t) t.textContent = why === 'Dev wallet' ? 'dev' : '';
    l.classList.toggle('locked', !!why);
  }
  $('#wTitle').textContent = `${list.length} of ${plural(st.wallets.length, 'wallet')} ${view === 'fund' ? 'ticked' : 'in'}`;
  if (view === 'fund') {
    const fp = fundPlan();
    for (const l of $$('.w')) {
      const a = l.dataset.w, on = ready.has(a), pays = a === fund.from;
      l.classList.toggle('off', !on && !pays);
      $('.b', l).textContent = bal[a] != null ? f3(solOf(a)) : '–';
      $('.sh', l).textContent = pays ? 'pays' : '';
      const sp = $('.sp2', l); sp.textContent = fp[a] ? '+' + f3(fp[a]) : '–'; sp.classList.remove('bad');
    }
    $('#wHint').textContent = 'Ticked wallets get funded. The same ticks decide which wallets trade on the Trade page.';
    return;
  }
  if (side === 'sell') {
    const p = Math.min(100, num(sellPct)), dec = bags?.decimals ?? 6; let dry = 0;
    for (const l of $$('.w')) {
      const a = l.dataset.w, on = ready.has(a), raw = bagOf(a), noFee = on && raw > 0n && bal[a] != null && solOf(a) < SELL_FEE;
      if (noFee) dry++;
      l.classList.toggle('off', !on);
      $('.b', l).textContent = bal[a] != null ? f3(solOf(a)) : '–';
      $('.sh', l).textContent = raw > 0n ? (Number(raw) / 10 ** dec / 1e9 * 100).toFixed(2) + '%' : '–';
      const sp = $('.sp2', l);
      if (sellMode === 'gather') { const to = gatherTarget(); sp.textContent = a === to ? (p ? p + '%' : 'keeps') : on && raw > 0n ? 'moves' : '–'; sp.title = ''; sp.classList.remove('bad'); }
      else { const part = Number(raw) * p / 100; sp.textContent = on && raw > 0n && p ? worthTxt(part) || p + '%' : '–'; sp.title = on && raw > 0n && p ? `${p}% of the bag: ${tokTxt(part)} tokens` : ''; sp.classList.toggle('bad', noFee); }
      if (lockWhy(a) && raw > 0n) { sp.textContent = 'never sells'; sp.classList.remove('bad'); }
    }
    if (sellMode === 'gather') { $('#wHint').textContent = `Ticked wallets holding the coin send their whole bag to ${nameOf(gatherTarget())}, which then sells in one transaction.`; return; }
    const lk = readyList().filter(a => lockWhy(a) && bagOf(a) > 0n).length;
    $('#wHint').textContent = [dry ? `${plural(dry, 'wallet')} can't pay the sell fee (${SELL_FEE} SOL) and will be skipped.` : 'Ticked wallets that hold the coin sell. Bag is each wallet\'s share of the supply.', lk ? `${plural(lk, 'locked wallet')} keep${lk === 1 ? 's' : ''} its bag.` : ''].filter(Boolean).join(' ');
    return;
  }
  const sh = shares(), pl = plan();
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
  $('#wHint').textContent = short2 ? `${plural(short2, 'wallet')} can't cover its share (each keeps ${RESERVE} SOL for fees) and will be skipped. Top them up on the Fund wallets page.` : tiny ? `${plural(tiny, 'wallet')} would spend under ${MIN_BUY} SOL and will be skipped.` : 'Ticked wallets buy. Tick them by hand, or set a share of your wallets in the ticket.';
}

// ---------------- the ticket: buy or sell ----------------
function renderSide() {
  const p = $('#side'); if (!p) return;
  shownJob = 0;
  const has = sel && coins.includes(sel);
  p.className = 'card ticket ' + side;
  p.innerHTML = `
    <div class="sides">${[['buy', 'Buy'], ['sell', 'Sell']].map(([k, l]) => `<button data-sd="${k}" class="${side === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${has ? '<button class="nuke" id="nuke"></button><p class="nukeh" id="nukeH"></p>' : ''}
    ${!has ? '<div class="empty" style="margin-top:14px"><b>Pick a coin</b>Paste a coin on the left. You decide if and when to trade it.</div>' : side === 'buy' ? `
      <div class="lrow"><span class="tlabel">Amount</span><div class="seg small" id="segMode">${[['total', 'Total SOL'], ['pct', '% of each wallet']].map(([k, l]) => `<button data-m2="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="with"><input id="amt" class="big" type="text" inputmode="decimal" autocomplete="off" value="${esc(mode === 'total' ? total : pctOf)}" aria-label="${mode === 'total' ? 'Total SOL to spend' : 'Percent of each wallet'}"><span class="unit">${mode === 'total' ? 'SOL' : '%'}</span></div>
      <div class="chips">${(mode === 'total' ? ['0.5', '1', '2', '5', '10'] : ['10', '25', '50', '75', '100']).map(x => `<button data-a="${x}">${x}${mode === 'pct' ? '%' : ''}</button>`).join('')}</div>` : `
      ${GATHER_ON ? `<div class="seg" id="segSell">${[['each', 'Each wallet sells'], ['gather', 'Gather, then one sell']].map(([k, l]) => `<button data-sm="${k}" class="${sellMode === k ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}
      <div class="lrow"><span class="tlabel">${sellMode === 'gather' ? 'Sell this much once it is gathered (0 to only gather)' : 'Sell this much of each bag'}</span></div>
      <div class="with"><input id="amt" class="big" type="text" inputmode="decimal" autocomplete="off" value="${esc(sellPct)}" aria-label="Percent of each bag to sell"><span class="unit">%</span></div>
      <div class="chips">${['10', '25', '50', '75', '100'].map(x => `<button data-a="${x}">${x}%</button>`).join('')}</div>
      ${sellMode === 'gather' ? `<label class="field" style="margin:14px 0 0"><span>Gather into</span><select id="gTo">${[...st.wallets].sort((a, b) => solOf(b.address) - solOf(a.address)).map(w => `<option value="${w.address}" ${w.address === gatherTarget() ? 'selected' : ''}>${esc(w.name)} (${bal[w.address] != null ? f3(solOf(w.address)) : '–'} SOL${bagOf(w.address) > 0n ? ', holds it' : ''})</option>`).join('')}</select></label>` : ''}`}
    ${!has ? '' : `
      <div class="use">
        <div class="lrow"><span class="tlabel">${side === 'sell' ? 'Sell from' : 'Buy with'}</span><b id="useN"></b></div>
        <input type="range" id="useR" min="0" max="100" step="1" value="${usePct}" aria-label="Percent of wallets to use">
        <div class="chips tight">${[10, 25, 50, 75, 100].map(x => `<button data-u="${x}">${x}%</button>`).join('')}<button id="useMix" title="Pick a different random set">Shuffle</button></div>
      </div>
      <button class="go" id="go"></button>
      <div class="sum"><span id="sumL"></span><span id="sumR"></span></div>
      <p class="err" id="perr"></p>
      <div class="prog" id="prog"></div>`}`;
  $$('[data-sd]', p).forEach(b => b.onclick = () => { if (side === b.dataset.sd) return; side = b.dataset.sd; renderSide(); renderWallets(); });
  if (!has) return;
  const setAmt = (v) => { if (side === 'sell') { sellPct = v; store.set('sellPct', v); } else if (mode === 'total') { total = v; store.set('total', v); } else { pctOf = v; store.set('pctOf', v); } paintAll(); };
  $('#amt').oninput = (e) => setAmt(e.target.value.trim());
  $$('[data-a]', p).forEach(b => b.onclick = () => { $('#amt').value = b.dataset.a; setAmt(b.dataset.a); });
  $$('[data-sm]', p).forEach(b => b.onclick = () => { if (sellMode === b.dataset.sm) return; sellMode = b.dataset.sm; store.set('sellMode', sellMode); renderSide(); paintAll(); });
  const gt = $('#gTo'); if (gt) gt.onchange = () => { gatherTo = gt.value; store.set('gatherTo', gatherTo); paintAll(); };
  $$('[data-m2]', p).forEach(b => b.onclick = () => { if (mode === b.dataset.m2) return; mode = b.dataset.m2; store.set('mode', mode); renderSide(); paintAll(); });
  $('#useR').oninput = (e) => pickShare(Number(e.target.value));
  $$('[data-u]', p).forEach(b => b.onclick = () => { $('#useR').value = b.dataset.u; pickShare(Number(b.dataset.u)); });
  $('#useMix').onclick = () => pickShare(usePct);
  $('#go').onclick = () => trade();
  $('#nuke').onclick = () => nuke();
  paintTicket();
  const job = st.jobs?.buy;
  if (job && job.mint === sel && (job.side === 'buy' || job.side === 'sell')) paintJob(job);
}
// Gather mode: the wallet everything is moved into (the ticked holder with the most SOL unless one was picked),
// and the ticked holders that send their bag to it.
function gatherTarget() {
  if (gatherTo && st.wallets.some(w => w.address === gatherTo)) return gatherTo;
  const holders = readyList().filter(a => bagOf(a) > 0n && !lockWhy(a)), pool = holders.length ? holders : st.wallets.map(w => w.address).filter(a => !lockWhy(a));
  return [...pool].sort((a, b) => solOf(b) - solOf(a))[0] || '';
}
const gatherFrom = () => { const to = gatherTarget(); return readyList().filter(a => a !== to && bagOf(a) > 0n && !lockWhy(a)); };
// NUKE: sells 100% from every wallet in the open group that holds the coin, biggest bags first. Ticks don't
// matter. Locked wallets and the coin's dev wallet keep their bags, like on every other sell.
const nukeKey = () => sel + '|' + (st?.activeGroup || '');
const nukeArmed = () => armedNuke.until > Date.now() && armedNuke.key === nukeKey();
function nukeSet() {
  const held = st.wallets.map(w => w.address).filter(a => bagOf(a) > 0n), who = held.filter(a => !lockWhy(a));
  return { who, kept: held.length - who.length, poor: who.filter(a => bal[a] != null && solOf(a) < SELL_FEE).length };
}
function paintNuke() {
  const b = $('#nuke'); if (!b) return;
  const { who, kept, poor } = nukeSet(), w = worthTxt(who.reduce((t, a) => t + Number(bagOf(a)), 0)), on = nukeArmed();
  b.disabled = busy || !who.length; b.classList.toggle('armed', on && !b.disabled);
  b.textContent = on && !b.disabled ? `Click again to nuke ${plural(who.length, 'wallet')}` : 'NUKE';
  $('#nukeH').textContent = [who.length ? `Sells 100% from ${plural(who.length, 'wallet')}${w ? ` (${w})` : ''}, biggest first.` : bags?.mint === sel ? 'No wallet here has a bag it can sell.' : 'Checking bags…',
    kept ? kept === 1 ? '1 locked wallet keeps its bag.' : `${kept} locked wallets keep their bags.` : '', poor ? `${plural(poor, 'wallet')} can't pay the fee (${SELL_FEE} SOL).` : ''].filter(Boolean).join(' ');
}
async function nuke() {
  if (busy || !nukeSet().who.length) return;
  if (!nukeArmed()) { armedNuke = { until: Date.now() + 4000, key: nukeKey() }; paintNuke();
    send({ type: 'sellWarm', mint: sel, addresses: nukeSet().who.sort((x, y) => bagOf(y) > bagOf(x) ? 1 : -1) }).catch(() => {});   // gets the slow lookups done before the second click
    setTimeout(paintNuke, 4100); return; }
  armedNuke.until = 0; const m = sel;
  busy = true; $('#perr').textContent = ''; paintAll(); renderCoins();
  try {
    // Every unlocked wallet goes to the engine, which reads the bags fresh, so a bag bought a second ago sells too.
    await send({ type: 'sellRun', mint: m, addresses: st.wallets.map(w => w.address).filter(a => !lockWhy(a)), pct: 100, order: 'big', slippagePct: Math.max(30, Number(st.settings.slippagePct) || 0), ...routeFor(m) });
    const job = await watchJob(), ok = job?.rows.filter(r => r.state === 'sold').length || 0;
    toast(`Nuked ${label(m)}: sold from ${ok} of ${job?.rows.length || 0}`);
  } catch (e) { fail(e); }
  busy = false; paintAll(); renderCoins(); loadBal(); loadBags();
  loadPnl(m); setTimeout(() => loadPnl(m), 4000);   // wallets whose bag changed are read again, the rest aren't
}
function paintTicket() {
  paintNuke();
  const btn = $('#go'); if (!btn) return;
  const n = readyList().length, all = st.wallets.length;
  { const cur = side === 'sell' ? sellPct : mode === 'total' ? total : pctOf; $$('#side [data-a]').forEach(b => b.classList.toggle('on', b.dataset.a === cur)); }
  $$('[data-u]').forEach(b => b.classList.toggle('on', Number(b.dataset.u) === usePct && n === (side === 'sell' ? sellers().length : n)));
  if (side === 'sell' && sellMode === 'gather') {
    const to = gatherTarget(), src = gatherFrom(), holders = st.wallets.filter(w => bagOf(w.address) > 0n).length, p = Math.min(100, num(sellPct)), toHas = bagOf(to) > 0n;
    const need = 0.005 + Math.ceil(src.length / 5) * 0.0001 + (toHas ? 0 : 0.0022), low = !!src.length && bal[to] != null && solOf(to) < need;
    $('#useN').textContent = bags && bags.mint === sel ? `${src.length + (toHas && ready.has(to) ? 1 : 0)} of ${holders} holding` : 'checking bags…';
    $('#sumL').textContent = low ? `${nameOf(to)} needs about ${need.toFixed(3)} SOL for fees` : src.length ? `${plural(src.length, 'wallet')} send their bag to ${nameOf(to)}` : toHas ? `Everything is already in ${nameOf(to)}` : 'None of the ticked wallets hold this coin';
    $('#sumL').classList.toggle('bad', low);
    const gRaw = (src.reduce((t, a) => t + Number(bagOf(a)), 0) + Number(bagOf(to))) * p / 100, gW = worthTxt(gRaw);
    $('#sumR').textContent = p && (src.length || toHas) ? `then sell ${tokTxt(gRaw)}${gW ? ' ' + gW : ''}` : '';
    btn.disabled = busy || low || !(src.length || (toHas && p));
    btn.textContent = busy ? 'Working…' : src.length ? `Gather ${plural(src.length, 'wallet')} into ${nameOf(to)}${p ? ` and sell ${p}%${gW ? ` (${gW})` : ''}` : ''}` : toHas && p ? `Sell ${p}% from ${nameOf(to)}${gW ? ` (${gW})` : ''}` : 'Nothing to gather';
    return;
  }
  if (side === 'sell') {
    $('#sumL').classList.remove('bad');
    const who = sellers(), holders = st.wallets.filter(w => bagOf(w.address) > 0n).length, p = Math.min(100, num(sellPct));
    $('#useN').textContent = bags && bags.mint === sel ? `${who.length} of ${holders} holding` : 'checking bags…';
    $('#sumL').textContent = !holders ? 'None of your wallets hold this coin' : `${plural(who.length, 'wallet')} will sell`;
    const sRaw = who.reduce((t, a) => t + Number(bagOf(a)), 0) * p / 100, sW = worthTxt(sRaw);
    $('#sumR').textContent = who.length && p ? `${tokTxt(sRaw)} tokens${sW ? ' ' + sW : ''}` : '';
    $('#sumR').title = who.length && p ? `${p}% of each bag. Worth is what it sells for at the current price, before slippage.` : '';
    btn.disabled = busy || !who.length || !p;
    btn.textContent = busy ? 'Working…' : !holders ? 'Nothing to sell' : !p ? 'Enter a percent' : !who.length ? 'Tick wallets that hold it' : `Sell ${p}% of ${label(sel)}${sW ? ` (${sW})` : ''} from ${plural(who.length, 'wallet')}`;
    return;
  }
  const pl = plan(), who = buyers(), spend = who.reduce((t, a) => t + pl[a], 0);
  $('#useN').textContent = `${n} of ${all} wallets`;
  $('#sumL').textContent = !n ? 'No wallets picked yet' : who.length === n ? `${plural(n, 'wallet')} will buy` : `${who.length} of ${n} can cover it`;
  $('#sumR').textContent = spend ? f3(spend) + ' SOL' : '';
  btn.disabled = busy || !who.length;
  btn.textContent = busy ? 'Working…' : !n ? 'Pick wallets to buy with' : !who.length ? (mode === 'total' && !num(total) ? 'Enter the total SOL' : mode === 'pct' && !num(pctOf) ? 'Enter a percent' : 'No picked wallet can cover it') : `Buy ${label(sel)} with ${f3(spend)} SOL from ${plural(who.length, 'wallet')}`;
}
function paintAll() { paintWallets(); paintTicket(); paintFund(); }

// ---------------- trading ----------------
const DOT = { waiting: '', preparing: 'run', buying: 'run', selling: 'run', bought: 'ok', sold: 'ok', failed: 'bad', skipped: '' };
const WORD = { waiting: 'waiting', preparing: 'building', buying: 'sent', selling: 'sent', bought: 'bought', sold: 'sold', failed: 'failed', skipped: 'skipped' };
// Rows are built once per trade, then only their dots and words change.
function paintJob(job) {
  const box = $('#prog'); if (!box || job.mint !== sel) return;
  const sell = job.side === 'sell', done = sell ? 'sold' : 'bought';
  if (shownJob !== job.startedAt) {
    shownJob = job.startedAt;
    box.innerHTML = `<div class="row"><h2 id="jT"></h2><span class="sp"></span>${sell ? '' : '<a class="link" id="jTruth" href="../truth/">Track it in Truth</a>'}</div>
      <div class="meter"><i id="jBar"></i></div>
      <div class="prows">${job.rows.map(r => `<div class="prow" data-r="${r.address}"><span class="dot"></span><span class="n">${esc(nameOf(r.address))}</span><span class="muted" data-f="a">${sell ? '' : f3(Number(r.lamports) / 1e9)}</span><span data-f="s"></span><span class="e" data-f="e" hidden></span></div>`).join('')}</div>`;
    const t = $('#jTruth'); if (t) t.onclick = () => { try { localStorage.setItem('truthweb.coin', job.mint); } catch {} };
  }
  const ok = job.rows.filter(r => r.state === done).length, over = job.rows.filter(r => ['bought', 'sold', 'failed', 'skipped'].includes(r.state)).length;
  const secs = job.done && job.endedAt ? ` in ${((job.endedAt - job.startedAt) / 1000).toFixed(1)}s` : '';
  const got = sell ? job.rows.reduce((t, r) => t + Math.max(0, Number(r.solChange) || 0), 0) : 0;
  $('#jT').textContent = job.done ? `${sell ? 'Sold' : 'Bought'} from ${ok} of ${job.rows.length}${sell && got ? `, got ${money(got, usdRef())}` : ''}${secs}` : `${sell ? 'Selling' : 'Buying'}, ${ok} of ${job.rows.length} landed${sell && got ? `, ${money(got, usdRef())} so far` : ''}`;
  $('#jBar').style.width = (job.rows.length ? over / job.rows.length * 100 : 0) + '%';
  for (const r of job.rows) {
    const el = $(`.prow[data-r="${r.address}"]`, box); if (!el) continue;
    $('.dot', el).className = 'dot ' + (DOT[r.state] || '');
    if (sell && r.solChange != null) $('[data-f="a"]', el).textContent = '+' + f3(Math.max(0, r.solChange));
    const s = $('[data-f="s"]', el);
    if (r.signature && r.state === done) s.innerHTML = `<a href="https://solscan.io/tx/${esc(r.signature)}" target="_blank" rel="noopener">${done}</a>`;
    else s.textContent = WORD[r.state] || r.state;
    const e = $('[data-f="e"]', el); e.hidden = !r.error; e.textContent = r.error || '';
  }
}
async function watchJob() {
  for (;;) {
    st = await send({ type: 'getState' });
    const job = st.jobs?.buy;
    if (job && job.done && !job.endedAt) job.endedAt = Date.now();
    if (job) paintJob(job);
    if (!job || job.done) return job;
    await sleep(250);
  }
}
// A coin still on the bonding curve only trades through PumpPortal, so skip asking Jupiter at all.
const routeFor = (mint) => info[mint]?.migrated === false ? { route: 'pumpportal' } : {};
async function runBuy(mint) {
  const who = buyers(), pl = plan();
  if (!who.length) throw new Error('No picked wallet can cover its share');
  if (mode === 'pct') await send({ type: 'buyRun', mint, addresses: who, mode: 'pct', amount: String(Math.min(100, num(pctOf))), fast: true, ...routeFor(mint) });
  else await send({ type: 'buyRun', mint, addresses: who, mode: 'sol', amount: '0', amounts: Object.fromEntries(who.map(a => [a, pl[a].toFixed(6)])), fast: true, ...routeFor(mint) });
  if (split === 'mixed') remix();
  return watchJob();
}
async function runSell(mint) {
  const who = sellers(), p = Math.min(100, num(sellPct));
  if (!who.length || !p) throw new Error('No picked wallet holds this coin');
  await send({ type: 'sellRun', mint, addresses: who, pct: p, ...routeFor(mint) });
  return watchJob();
}
function fail(e, id = '#perr') {
  const el = $(id); if (el) el.textContent = e.message;
  if (/locked/i.test(e.message)) send({ type: 'getState' }).then(s => { st = s; if (!st.unlocked) renderGate(); });
}
// Gather every ticked holder's bag into one wallet (5 wallets per transaction), then that wallet sells once.
async function runGather(mint) {
  const to = gatherTarget(), src = gatherFrom(), p = Math.min(100, num(sellPct));
  const box = $('#prog'); if (box) { shownJob = 0; box.innerHTML = `<div class="row"><h2>Gathering ${plural(src.length, 'bag')} into ${esc(nameOf(to))}…</h2></div><div class="meter"><i class="busy"></i></div>`; }
  const r = await send({ type: 'consolidateSell', mint, to, addresses: src, sellPct: p, symbol: info[mint]?.symbol || '', migrated: info[mint]?.migrated });
  const moved = `Gathered ${r.moved} of ${plural(src.length, 'wallet')}${r.failed ? `, ${r.failed} didn't land` : ''}`;
  if (!r.sold) { if (box) box.innerHTML = `<div class="row"><h2>${esc(moved)}</h2></div>`; toast(moved); return null; }
  toast(moved + '. Selling…');
  return watchJob();
}
async function trade() {
  if (busy) return;
  const sell = side === 'sell', m = sel;   // m: you may look at another coin while this one trades
  if (sell && sellMode === 'gather') {
    if ($('#go').disabled) return;
    busy = true; $('#perr').textContent = ''; paintAll(); renderCoins();
    try { const job = await runGather(sel); if (job) toast(job.rows.some(r => r.state === 'sold') ? `Sold ${label(sel)} from ${nameOf(gatherTarget())}` : 'The sell did not land'); }
    catch (e) { fail(e); const box = $('#prog'); if (box && !shownJob) box.innerHTML = ''; }
    busy = false; await loadBags(); paintAll(); renderCoins(); loadBal();
    loadPnl(sel); setTimeout(() => loadPnl(sel), 4000);
    return;
  }
  if (!(sell ? sellers() : buyers()).length) return;
  busy = true; $('#perr').textContent = ''; paintAll(); renderCoins();
  try {
    const job = await (sell ? runSell(m) : runBuy(m)), ok = job?.rows.filter(r => r.state === (sell ? 'sold' : 'bought')).length || 0;
    toast(`${sell ? 'Sold' : 'Bought'} ${label(m)} from ${ok} of ${job?.rows.length || 0}`);
  } catch (e) { fail(e); }
  busy = false; paintAll(); renderCoins(); loadBal(); loadBags();
  loadPnl(m); setTimeout(() => loadPnl(m), 4000);   // again once the chain has settled
}
// Buys run one coin after another, each with the same amounts that are on screen.
async function buyAll() {
  if (busy || coins.length < 2) return;
  if (view !== 'buy') { view = 'buy'; renderView(); }
  if (side !== 'buy') { side = 'buy'; renderSide(); renderWallets(); }
  const who = buyers(), pl = plan(), each = who.reduce((t, a) => t + pl[a], 0);
  if (!who.length) { toast('Set the amount and pick wallets first'); return; }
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

// ---------------- funding: send SOL from one wallet to the ticked wallets ----------------
function renderFund(p) {
  if (!fund.from || !st.wallets.some(w => w.address === fund.from)) fund.from = [...st.wallets].sort((a, b) => solOf(b.address) - solOf(a.address))[0]?.address || '';
  p.innerHTML = `<h2>Fund wallets</h2>
    <p class="hint" style="margin:4px 0 16px">Send SOL from one of your wallets to every ticked wallet, so each one can trade.</p>
    <label class="field"><span>Pay from</span><select id="fFrom">${st.wallets.map(w => `<option value="${w.address}" ${w.address === fund.from ? 'selected' : ''}>${esc(w.name)} (${bal[w.address] != null ? f3(solOf(w.address)) : '–'} SOL)</option>`).join('')}</select></label>
    <div class="seg" id="segFund">${[['each', 'Send each'], ['topup', 'Top up each to']].map(([k, l]) => `<button data-fk="${k}" class="${fund.kind === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="with"><input id="fAmt" class="big" type="text" inputmode="decimal" autocomplete="off" value="${esc(fund.amt)}" aria-label="SOL per wallet"><span class="unit">SOL</span></div>
    <div class="chips">${['0.05', '0.1', '0.25', '0.5', '1'].map(x => `<button data-fa="${x}">${x}</button>`).join('')}</div>
    <div class="sum"><span id="fL"></span><span id="fR"></span></div>
    <button class="go brand" id="fGo"></button>
    <p class="err" id="ferr"></p><div class="note" id="fRes" hidden></div>`;
  const save = () => store.set('fund', fund);
  $('#fFrom').onchange = (e) => { fund.from = e.target.value; save(); armedFund = 0; paintAll(); };
  $('#fAmt').oninput = (e) => { fund.amt = e.target.value.trim(); save(); armedFund = 0; paintAll(); };
  $$('[data-fa]', p).forEach(b => b.onclick = () => { fund.amt = b.dataset.fa; $('#fAmt').value = fund.amt; save(); armedFund = 0; paintAll(); });
  $$('[data-fk]', p).forEach(b => b.onclick = () => { fund.kind = b.dataset.fk; save(); armedFund = 0; $$('[data-fk]', p).forEach(x => x.classList.toggle('on', x === b)); paintAll(); });
  $('#fGo').onclick = fundGo;
  paintFund();
}
// address -> SOL to send, for the ticked wallets other than the paying one.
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
  $('#fL').textContent = !readyList().filter(w => w !== fund.from).length ? 'Tick the wallets to fund in the list' : !n ? (fund.kind === 'topup' && num(fund.amt) ? 'Every ticked wallet already has that much' : 'Enter SOL per wallet') : enough ? `${plural(n, 'wallet')} get funded` : `${nameOf(fund.from)} only has ${f3(have)} SOL`;
  $('#fL').classList.toggle('bad', !!n && !enough);
  $('#fR').textContent = n ? f3(sum) + ' SOL' : '';
  const b = $('#fGo');
  b.disabled = busy || !n || !enough;
  b.classList.toggle('armed', armedFund > Date.now());
  b.textContent = busy ? 'Sending…' : armedFund > Date.now() ? `Click again to send ${f3(sum)} SOL to ${plural(n, 'wallet')}` : n ? `Fund ${plural(n, 'wallet')} with ${f3(sum)} SOL` : 'Fund wallets';
}
async function fundGo() {
  if (busy) return;
  const pl = fundPlan(), to = Object.keys(pl); if (!to.length) return;
  if (armedFund < Date.now()) { armedFund = Date.now() + 4000; paintFund(); setTimeout(() => { if (!busy) paintFund(); }, 4100); return; }
  armedFund = 0; busy = true; $('#ferr').textContent = ''; $('#fRes').hidden = true; paintAll();
  try {
    const lam = Object.fromEntries(to.map(a => [a, String(Math.round(pl[a] * 1e9))]));
    const avg = Math.round(to.reduce((t, a) => t + pl[a], 0) / to.length * 1e9);
    const r = await send({ type: 'distribute', from: fund.from, asset: { kind: 'SOL' }, recipients: to, perRecipient: String(avg), amounts: lam, label: fund.kind === 'topup' ? 'Dare top-up' : 'Dare funding' });
    const sent = to.length - (r.notSent?.length || 0), err = r.results?.find(x => !x.ok)?.error;
    const res = $('#fRes');
    if (res) { res.hidden = false; res.className = 'note' + (r.notSent?.length ? ' bad' : ''); res.textContent = `Funded ${sent} of ${plural(to.length, 'wallet')}.${r.notSent?.length ? ` ${r.notSent.length} not sent${err ? ': ' + err : ''}. Check balances before running it again.` : ''}`; }
    toast(`Funded ${sent} of ${to.length}`);
  } catch (e) { fail(e, '#ferr'); }
  busy = false; await loadBal(); paintAll();
  const s = $('#fFrom'); if (s) for (const o of s.options) o.textContent = `${nameOf(o.value)} (${bal[o.value] != null ? f3(solOf(o.value)) : '–'} SOL)`;
}

// ---------------- data ----------------
// The coin on screen refreshes every few seconds; the rest of the list less often (pricing 40 coins every
// few seconds kept the RPC busy and slowed everything else down).
const infoAt = {};   // mint -> when it was last asked for
async function loadInfo(only) {
  const list = only || coins; if (!list.length) return; for (const m of list) infoAt[m] = Date.now();
  try {
    const got = await send({ type: 'coinInfo', mints: list });
    for (const m in got) info[m] = { ...info[m], ...Object.fromEntries(Object.entries(got[m]).filter(([, v]) => v != null)) };
    const keep = {}; for (const m of coins) if (info[m]) keep[m] = info[m]; store.set('info', keep);
  } catch {}
  if (sel && info[sel]?.migrated && Date.now() - (pairLiq[sel]?.at || 0) > 30000) { delete pairs[sel]; dexPair(sel).then(paintLiq); }
  paintCoins(); paintCoinBar(); paintTicket();
}
async function loadBal() {
  try { bal = await send({ type: 'balances', addresses: st.wallets.map(w => w.address) }); store.set('bal', bal); } catch {}
  paintAll();
}
let bagReq = 0, bagRetry = 0;
async function loadBags() {
  const m = sel, req = ++bagReq; if (!m) return; clearTimeout(bagRetry);
  try {
    const h = await send({ type: 'coinBags', mint: m, addresses: st.wallets.map(w => w.address) });
    if (req !== bagReq) return;   // a newer read (other coin, other group, or after a trade) is on its way
    const by = Object.fromEntries(Object.entries(h.holdings || {}).map(([a, x]) => [a, BigInt(x || 0)])), vals = Object.values(by);
    bagCache[m] = { mint: m, raw: vals.reduce((t, x) => t + x, 0n), decimals: h.decimals ?? 6, holders: vals.filter(x => x > 0n).length, by };
    if (m === sel) bags = bagCache[m];
  } catch { if (req !== bagReq) return; bagRetry = setTimeout(loadBags, 1500); }   // keep the last bags (or "checking bags…") and ask again: a failed read is not an empty bag
  paintAll();
}

// ---------------- long lists: only the rows on screen exist, and a row is never rebuilt while you use it ----------------
// Keeps your place when new rows arrive above it. rows need a unique `k`; onEnd fires near the bottom.
function vlist(box, h, render, onEnd) {
  box.innerHTML = '<div class="vl"></div>';
  const inner = box.firstChild, live = new Map(); let rows = [], raf = 0;
  const paint = () => {
    raf = 0; if (!box.isConnected) return;
    const top = box.scrollTop, ht = box.clientHeight || 400, a = Math.max(0, Math.floor(top / h) - 6), z = Math.min(rows.length, Math.ceil((top + ht) / h) + 6), want = new Set();
    for (let i = a; i < z; i++) {
      const r = rows[i]; want.add(r.k);
      let e = live.get(r.k), html = render(r, i);
      if (!e) { const t = document.createElement('template'); t.innerHTML = html; e = { el: t.content.firstElementChild, html }; e.el.style.position = 'absolute'; e.el.style.height = h + 'px'; live.set(r.k, e); inner.append(e.el); }
      else if (e.html !== html) { const t = document.createElement('template'); t.innerHTML = html; const n = t.content.firstElementChild; e.el.className = n.className; if (n.getAttribute('style')) { e.el.style.cssText = n.getAttribute('style') + `;position:absolute;height:${h}px`; e.y = null; } e.el.replaceChildren(...n.childNodes); e.html = html; }
      if (e.y !== i) { e.y = i; e.el.style.transform = `translateY(${i * h}px)`; }
    }
    for (const [k, e] of live) if (!want.has(k)) { e.el.remove(); live.delete(k); }
    if (onEnd && rows.length && top + ht > rows.length * h - h * 25) onEnd();
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };
  box.addEventListener('scroll', ask, { passive: true });
  const ro = new ResizeObserver(ask); ro.observe(box);
  return {
    box, ask,
    set(next, anchor = true) {
      // Keep the row at the top of the view where it is, whatever was added above it.
      if (anchor && box.scrollTop > h) {
        const i = Math.floor(box.scrollTop / h), key = rows[i]?.k, at = key == null ? -1 : next.findIndex(r => r.k === key);
        if (at >= 0 && at !== i) { inner.style.height = next.length * h + 'px'; box.scrollTop += (at - i) * h; }
      }
      rows = next; inner.style.height = rows.length * h + 'px'; ask();
    },
    size: () => rows.length,
    reset() { rows = []; box.scrollTop = 0; },
  };
}

// ---------------- which wallets are yours, for the coin on screen ----------------
// Every wallet in Truth (all groups, not just the open one), wallets those sent this coin to, and any you mark
// by hand. They never show as holders and their SOL never counts as others' liquidity.
let ownAll = [];                                         // [{ address, name }] every wallet in the vault
const owned = store.get('owned', {});                    // mint -> { sent: [addresses], netLam, at }
let marked = store.get('marked', []), ownBusy = null, ownDirty = false, ownTouch = new Set();
const mineSet = () => new Set([...ownAll.map(w => w.address), ...st.wallets.map(w => w.address)]);
const sentSet = (m) => new Set([...(owned[m]?.sent || []), ...marked]);
const ownName = (a) => ownAll.find(w => w.address === a)?.name || nameOf(a);
async function loadOwn(force) {
  const m = hdMint(); if (!m) return;
  if (!force && owned[m]?.live && Date.now() - owned[m].at < 45000) return;
  if (ownBusy) { if (ownBusy !== m || force) ownDirty = true; return; }
  ownBusy = m;
  try {
    ownAll = await send({ type: 'ownWallets' });
    const touch = [...ownTouch]; ownTouch.clear();
    const r = await send({ type: 'coinOwn', mint: m, extra: marked, touch }), was = (owned[m]?.moved || []).filter(x => Date.now() - x[1] < 120000);
    owned[m] = { sent: [...new Set([...r.sent, ...was.map(x => x[0])])], moved: was, netLam: r.netLam ?? owned[m]?.netLam ?? null, at: Date.now(), live: true, err: r.failed ? `${plural(r.failed, 'wallet')} couldn't be read` : '' };
    const keep = {}; for (const c of coins) if (owned[c]) keep[c] = { sent: owned[c].sent, netLam: owned[c].netLam, at: 0 }; store.set('owned', keep);
  } catch (e) { owned[m] = { sent: [], netLam: null, ...owned[m], at: Date.now(), live: true, err: e.message }; }
  ownBusy = null; paintHolders(); paintLiq(); paintTrades();
  if (ownDirty) { ownDirty = false; loadOwn(true); }
}
// A transfer out of one of your wallets, seen live: the receiver is hidden straight away, then confirmed by a read.
function sawMove(m, mv) {
  tw.tradeAt = Date.now();
  if (!hd.mint || m !== hdMint()) return;
  if (hd.by && mv.slot > hd.slot) { hd.want = true; loadHolders(); }
  const mine = mineSet(), sent = sentSet(m); if (!mv.from.some(a => mine.has(a) || sent.has(a))) return;
  const o = (owned[m] ||= { sent: [], netLam: null, at: 0 }); o.sent = [...new Set([...o.sent, ...mv.to])]; o.moved = [...(o.moved || []), ...mv.to.map(a => [a, Date.now()])];
  mv.from.forEach(a => ownTouch.add(a)); paintHolders(); paintTrades(); clearTimeout(o.t); o.t = setTimeout(() => loadOwn(true), 1200);
}
function mark(a, on) { marked = on ? [...new Set([...marked, a])] : marked.filter(x => x !== a); store.set('marked', marked); paintHolders(); paintTrades(); loadOwn(true); }

// ---------------- live trades for the coin on screen, read from your RPC ----------------
// Every buy and sell: new ones are pushed by the RPC, older ones load a page at a time as you scroll down.
const TR_FILTERS = [['all', 'All'], ['buy', 'Buys'], ['sell', 'Sells'], ['others', 'Others'], ['mine', 'Mine']];
// Paints at most 5 times a second on a busy coin, and at once on a quiet one.
let lastSoon = 0; const soon = (fn) => setTimeout(() => requestAnimationFrame(() => { lastSoon = Date.now(); fn(); }), Math.max(0, 200 - (Date.now() - lastSoon))) || 1;
let tw = { mint: null, stop: null, list: [], sigs: new Set(), status: '', dirty: false, older: false, end: false }, trRaf = 0, trBagT = 0, trList = null;
let trF = store.get('trF', 'all'); if (!TR_FILTERS.some(f => f[0] === trF)) trF = 'all';
const trCache = new Map();                               // mint -> trades already read, so going back to a coin shows them at once
function stopTrades() { tw.stop?.(); if (tw.mint && tw.list.length) { trCache.delete(tw.mint); trCache.set(tw.mint, tw.list.slice(0, 5000)); if (trCache.size > 8) trCache.delete(trCache.keys().next().value); } tw.stop = null; tw.mint = null; }
function startTrades() {
  const m = view === 'buy' && sel && coins.includes(sel) ? sel : null;
  if (tw.mint === m && (tw.stop || !m)) return;
  stopTrades();
  tw = { mint: m, stop: null, list: [...(trCache.get(m) || [])], sigs: new Set(), status: '', dirty: true, older: false, end: false };
  tw.list.forEach(t => tw.sigs.add(t.sig)); trList?.reset();
  if (m && st?.settings?.rpc) {
    const me = tw, take = (l) => {
      if (tw !== me) return;
      const mine = mineSet(); me.sent = sentSet(m); let newest = null;
      for (const t of l) {
        if (me.sigs.has(t.sig)) continue;
        me.tradeAt = Date.now();
        me.sigs.add(t.sig); me.list.push(t); me.dirty = true;
        if (Date.now() - t.at < 120000) {
          // One of your own wallets traded: refresh bags and balances right away instead of waiting for the timer.
          if (mine.has(t.trader) || me.sent?.has(t.trader)) { ownTouch.add(t.trader); clearTimeout(trBagT); trBagT = setTimeout(() => { if (!busy) { loadBags(); loadBal(); } loadOwn(true); }, 600); }
          if (!newest || t.slot >= newest.slot) newest = t;
        }
        hdTrade(m, t);
      }
      // The market cap follows the trades themselves, so it moves with each one instead of on a timer.
      if (newest?.mc && Date.now() - newest.at < 15000 && info[m] && newest.slot >= (me.mcSlot || 0)) {
        me.mcSlot = newest.slot; info[m].mcapSol = newest.mc; if (info[m].solUsd) info[m].mcapUsd = newest.mc * info[m].solUsd;
        if (!me.infoT) me.infoT = setTimeout(() => { me.infoT = 0; if (tw === me) loadInfo([m]); }, Math.max(500, 2500 - (Date.now() - (infoAt[m] || 0))));
      }
      if (!trRaf) trRaf = soon(() => { trRaf = 0; paintTrades(); paintCoinBar(); });
    };
    me.stop = watchTrades({ rpcUrl: st.settings.rpc, mint: m, backfill: 300, onTrade: (t) => take([t]), onTrades: take, onMove: (mv) => { if (tw === me) sawMove(m, mv); },
      onStatus: (s) => { if (tw === me) { me.status = s; paintTradesHead(); } } });
  }
  paintTrades();
}
// Each page is 300 transactions (30 Helius credits). A filter that matches little could otherwise read the coin's whole
// history by itself, so after 2 pages in a row it waits until you scroll the list.
async function olderTrades() {
  const me = tw; if (!me.stop || me.older || me.end || (me.auto || 0) >= 2) return;
  me.auto = (me.auto || 0) + 1;
  if (me.stop.pending() > 40) return;   // the last page is still being read
  me.older = true; paintTradesHead();
  try { await me.stop.older(300); me.end = me.stop.atEnd(); me.fails = 0; } catch { me.fails = (me.fails || 0) + 1; await sleep(1500 * me.fails); }
  me.older = false; if (tw === me) { paintTradesHead(); if (me.fails !== 5) trList?.ask(); }
}
function renderTrades() {
  const box = $('#trades'); if (!box) return;
  box.innerHTML = `<div class="fhead"><h2>Live trades</h2><span class="trst" id="trSt"></span><span class="sp"></span><span class="fnum" id="trN"></span></div>
    <div class="seg small fseg" id="trSeg">${TR_FILTERS.map(([k, l]) => `<button data-tm="${k}" class="${trF === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="press" id="trPress"><i></i><span id="trB"></span><span id="trS"></span></div>
    <div class="fcols trg"><span>Age</span><span>Wallet</span><span class="r">Amount</span><span class="r">Mkt cap</span></div>
    <div class="flist" id="trList" tabindex="0" aria-label="Trades"></div><button class="newup" id="trUp" hidden>Back to newest</button>`;
  $$('[data-tm]', box).forEach(b => b.onclick = () => { trF = b.dataset.tm; tw.auto = 0; store.set('trF', trF); $$('[data-tm]', box).forEach(x => x.classList.toggle('on', x === b)); trList.reset(); paintTrades(); });
  let mine = null, sent = null, at = 0;
  trList = vlist($('#trList'), 34, (t) => {
    if (Date.now() - at > 250) { mine = mineSet(); sent = sentSet(sel); at = Date.now(); }
    const me = mine.has(t.trader), s2 = !me && sent.has(t.trader), ref = usdRef(), usd = unit === 'usd' && ref.solUsd;
    const amt = usd ? fmtUsd(t.sol * ref.solUsd) : (t.sol >= 100 ? t.sol.toFixed(1) : t.sol >= 1 ? t.sol.toFixed(2) : t.sol.toFixed(3));
    return `<a class="trow trg ${t.side}${me || s2 ? ' me' : ''}" style="--w:${Math.min(100, Math.round(Math.sqrt(t.sol / 5) * 100))}%" href="https://solscan.io/tx/${esc(t.tx || t.sig)}" target="_blank" rel="noopener" title="${t.side === 'buy' ? 'Bought' : 'Sold'} ${fmtTok(t.tok, t.dec)} for ${f3(t.sol)} SOL&#10;${esc(t.trader)}">
      <span class="ago" data-at="${t.at}">${agoShort(t.at)}</span><span class="who">${appBadge(t.app, esc)}${me ? `<b>${esc(ownName(t.trader))}</b>` : `${esc(short(t.trader))}${s2 ? ' <em>yours</em>' : ''}`}</span>
      <b class="r amt">${t.side === 'buy' ? '+' : '−'}${amt}</b><span class="r muted">${t.mc ? (ref.solUsd ? fmtUsd(t.mc * ref.solUsd) : t.mc.toFixed(0)) : '–'}</span></a>`;
  }, olderTrades);
  $('#trList').addEventListener('scroll', (e) => { $('#trUp').hidden = e.target.scrollTop < 200; }, { passive: true });
  for (const ev of ['wheel', 'touchmove', 'pointerdown', 'keydown']) $('#trList').addEventListener(ev, () => { const more = tw.auto >= 2; tw.auto = 0; if (more) { trList.ask(); if (!trList.size()) olderTrades(); } }, { passive: true });
  $('#trUp').onclick = () => { $('#trList').scrollTop = 0; };
  tw.dirty = true; paintTrades();
}
function paintTradesHead() {
  const el = $('#trSt'); if (!el) return;
  const s = tw.status;
  el.className = 'trst ' + (s === 'live' ? 'on' : s.startsWith('error') ? 'bad' : '');
  el.textContent = !tw.mint ? '' : s === 'live' ? 'live' : s === 'polling' ? 'every 2s' : s.startsWith('error') ? 'RPC error' : 'connecting…';
  el.title = s.startsWith('error') ? s.slice(7) : s === 'polling' ? 'Your RPC has no websocket, so new trades are checked every 2 seconds' : 'Straight from your RPC';
  $('#trN').textContent = !tw.list.length ? '' : tw.older ? 'loading older…' : tw.end ? `all ${tw.list.length.toLocaleString('en-US')}` : `${tw.list.length.toLocaleString('en-US')} loaded`;
  const n = $('#fdN-trades'); if (n) n.textContent = tw.list.length ? tw.list.length.toLocaleString('en-US') + (tw.end ? '' : '+') : '';
  let b = 0, sl = 0, bn = 0, sn = 0; const from = Date.now() - 300000;
  for (const t of tw.list) { if (t.at < from) break; if (t.side === 'buy') { b += t.sol; bn++; } else { sl += t.sol; sn++; } }
  const ref = usdRef(), pr = $('#trPress'); pr.classList.toggle('none', !(bn + sn)); $('i', pr).style.width = (b + sl ? b / (b + sl) * 100 : 50) + '%';
  $('#trB').textContent = bn + sn ? `${plural(bn, 'buy')} ${money(b, ref)}` : 'No trades in the last 5 minutes'; $('#trS').textContent = bn + sn ? `${plural(sn, 'sell')} ${money(sl, ref)}` : ''; pr.title = 'Buys against sells, last 5 minutes';
}
function paintTrades() {
  if (!trList || !$('#trList')) return;
  if (tw.dirty) { tw.list.sort((a, b) => b.slot - a.slot || b.at - a.at); tw.dirty = false; }
  paintTradesHead();
  const mine = mineSet(), sent = sentSet(sel), isMe = (t) => mine.has(t.trader) || sent.has(t.trader);
  const rows = (trF === 'all' ? tw.list : tw.list.filter(t => trF === 'mine' ? isMe(t) : trF === 'others' ? !isMe(t) : t.side === trF)).map(t => (t.k ??= t.sig, t));
  trList.set(rows);
  $('#trList').dataset.empty = rows.length ? '' : !tw.mint ? 'Pick a coin to see its trades.' : tw.list.length ? 'None in the trades loaded so far.' + (tw.end ? '' : ' Scroll here to look further back.') : tw.status.startsWith('error') ? 'Couldn\'t read trades. Check the RPC in Truth Settings.' : 'Waiting for trades…';
  if (!rows.length && tw.list.length && !tw.end) olderTrades();   // nothing matches yet: keep looking back
}
setInterval(() => { if (document.hidden) return; $$('#trList .ago').forEach(el => { const t = agoShort(Number(el.dataset.at)); if (el.textContent !== t) el.textContent = t; }); if (tw.mint) paintTradesHead(); }, 1000);

// ---------------- holders of the coin on screen ----------------
// Every wallet holding the coin, read from your RPC, valued at the current market cap, and kept up to date by
// the live trades between reads. Your wallets, wallets you sent the coin to, and pools / the curve are left out.
const hd = { mint: null, by: null, slot: 0, prog: {}, at: 0, busy: false, err: '', late: [], min: store.get('hdMin', 50), max: store.get('hdMax', 300) };
const HD_RANGES = [['All', 0, ''], ['$50–300', 50, 300], ['$300–1K', 300, 1000], ['$1K+', 1000, '']];
let hdL = null, hdMine = false, hdRaf = 0;
const hdMint = () => view === 'buy' && sel && coins.includes(sel) ? sel : null;
function hdTrade(m, t) {
  if (hd.mint !== m) return;
  if (hd.busy) hd.late.push(t);           // a read is under way: applied to its result if it is newer
  if (!hd.by || t.slot <= hd.slot) return;
  hdApply(hd.by, t); if (!hdRaf) hdRaf = setTimeout(() => { hdRaf = 0; paintHolders(); }, 1000);   // thousands of rows are sorted here: once a second is enough
}
function hdApply(by, t) {
  const h = by.get(t.trader), raw = Math.max(0, (h?.raw || 0) + (t.side === 'buy' ? t.tok : -t.tok));
  if (raw > 0) by.set(t.trader, { ...(h || { o: t.trader, k: t.trader, pda: false }), raw }); else by.delete(t.trader);
}
async function loadHolders(force) {
  const m = hdMint(), rpcUrl = st?.settings?.rpc; if (!m || !rpcUrl) return;
  if (hd.mint !== m) { Object.assign(hd, { mint: m, by: null, slot: 0, at: 0, err: '', late: [], busy: false }); hdL?.reset(); }
  // Live trades keep the list right between full reads, so with the live feed on a full read is only needed now and then.
  if (hd.busy || (!force && Date.now() - hd.at < (hd.err ? 8000 : hd.want ? 15000 : tw.status === 'live' ? (tw.mint === m && !(tw.tradeAt > hd.at - 5000) ? 300000 : 90000) : 20000))) return;   // nobody traded or moved it since the last read: the list is the same
  hd.busy = true; hd.want = false; hd.late = []; paintHolders();
  try {
    const get = (prog) => rpcCall(rpcUrl, 'getProgramAccounts', [prog, { encoding: 'base64', commitment: 'confirmed', withContext: true, dataSlice: { offset: 32, length: 40 }, filters: [...(prog === TOKEN_PROGRAM ? [{ dataSize: 165 }] : []), { memcmp: { offset: 0, bytes: m } }] }], 3, true);
    // The first read asks both token programs; after that only the one the coin lives on.
    const progs = hd.prog[m] ? [hd.prog[m]] : [TOKEN_PROGRAM, TOKEN_2022_PROGRAM];
    const got = await Promise.all(progs.map(p => get(p).then(r => ({ p, slot: r?.context?.slot || 0, v: r?.value || r || [] })).catch(e => ({ p, e }))));
    if (hd.mint !== m) return;
    const good = got.filter(g => g.v?.length); if (!good.length && got.some(g => g.e)) throw got.find(g => g.e).e;
    if (good.length === 1) hd.prog[m] = good[0].p;
    const by = new Map(); let slot = Math.min(...good.map(g => g.slot), Infinity); if (!isFinite(slot)) slot = 0;
    for (const g of good) for (const acc of g.v) {
      const d = Uint8Array.from(atob(acc.account.data[0]), c => c.charCodeAt(0)); if (d.length < 40) continue;
      const dv = new DataView(d.buffer), raw = dv.getUint32(32, true) + dv.getUint32(36, true) * 4294967296;
      if (!raw) continue;
      const ob = d.slice(0, 32), o = b58enc(ob), prev = by.get(o);
      by.set(o, { o, k: o, pda: prev ? prev.pda : hdPda(o, ob), raw: (prev?.raw || 0) + raw });
    }
    for (const t of hd.late) if (t.slot > slot) hdApply(by, t);
    Object.assign(hd, { by, slot, err: '' });
  } catch (e) { if (hd.mint === m) hd.err = e.message || 'RPC error'; }
  finally { if (hd.mint === m) { hd.busy = false; hd.at = Date.now(); hd.late = []; paintHolders(); } }
}
const pdaCache = new Map();
function hdPda(o, bytes) { let v = pdaCache.get(o); if (v == null) { v = !isOnCurve(bytes); pdaCache.set(o, v); } return v; }
function hdSplit() {
  const m = hdMint(); if (!m || !hd.by || hd.mint !== m || !owned[m] || (!owned[m].live && !owned[m].sent.length)) return null;
  const mc = info[m]?.mcapUsd; if (mc == null) return null;
  const per = mc / 1e15, mine = mineSet(), sent = sentSet(m), others = [], yours = [];
  for (const h of hd.by.values()) { if (h.pda) continue; h.usd = h.raw * per; h.pct = h.raw / 1e13; h.tag = mine.has(h.o) ? 'mine' : marked.includes(h.o) ? 'marked' : sent.has(h.o) ? 'sent' : ''; (h.tag ? yours : others).push(h); }
  const big = (x, y) => y.raw - x.raw; return { others: others.sort(big), yours: yours.sort(big) };
}
function hdRows(sp = hdSplit()) {
  if (!sp) return null; if (hdMine) return sp.yours;
  const lo = Number(hd.min) || 0, hi = Number(hd.max) || Infinity;
  return sp.others.filter(h => h.usd >= lo && h.usd <= hi);
}
function renderHolders() {
  const box = $('#holders'); if (!box) return;
  hdMine = false;
  box.innerHTML = `<div class="fhead"><h2>Holders</h2><span class="sp"></span><button class="link" id="hdCopy">Copy addresses</button><button class="ibtn" id="hdRf" title="Refresh holders" aria-label="Refresh holders">↻</button></div>
    <div class="hdbar"><div class="seg small fseg" id="hdSeg">${HD_RANGES.map(([l], i) => `<button data-hr="${i}">${l}</button>`).join('')}</div>
      <span class="hdr">$<input id="hdMin" type="text" inputmode="decimal" value="${esc(String(hd.min))}" aria-label="Lowest value in dollars">to<input id="hdMax" type="text" inputmode="decimal" placeholder="any" value="${esc(String(hd.max))}" aria-label="Highest value in dollars"></span></div>
    <div class="hdsum"><span id="hdSum"></span><button class="link" id="hdYours"></button></div>
    <div class="fcols hdg"><span>#</span><span>Wallet</span><span class="r">Value</span><span class="r">Supply</span><span></span></div>
    <div class="flist" id="hdList" tabindex="0" aria-label="Holders"></div>`;
  const setR = (id, k) => { $('#' + id).oninput = (e) => { hd[k] = e.target.value.trim(); store.set(id, hd[k]); hdL.reset(); paintHolders(); }; };
  setR('hdMin', 'min'); setR('hdMax', 'max');
  $$('[data-hr]', box).forEach(b => b.onclick = () => { const [, lo, hi] = HD_RANGES[b.dataset.hr]; hd.min = lo; hd.max = hi; store.set('hdMin', lo); store.set('hdMax', hi); $('#hdMin').value = lo; $('#hdMax').value = hi; hdMine = false; hdL.reset(); paintHolders(); });
  $('#hdRf').onclick = () => { loadHolders(true); loadOwn(true); };
  $('#hdYours').onclick = () => { hdMine = !hdMine; hdL.reset(); paintHolders(); };
  $('#hdCopy').onclick = () => { const r = hdRows() || []; if (!r.length) return toast('No holders to copy'); navigator.clipboard.writeText(r.map(h => h.o).join('\n')).then(() => toast(`Copied ${plural(r.length, 'address', 'addresses')}`)).catch(() => toast('Couldn\'t copy. Allow clipboard access and try again.')); };
  hdL = vlist($('#hdList'), 34, (h, i) => `<div class="hrow hdg" style="--w:${Math.min(100, h.pct / 2 * 100).toFixed(1)}%"><span class="muted">${i + 1}</span><a class="who" href="https://solscan.io/account/${esc(h.o)}" target="_blank" rel="noopener" title="${esc(h.o)}">${dotHtml(h.o)}${h.tag === 'mine' ? `<b>${esc(ownName(h.o))}</b>` : esc(short(h.o))}${h.tag === 'sent' ? ' <em>you sent it</em>' : h.tag === 'marked' ? ' <em>marked yours</em>' : ''}</a><b class="r">${fmtUsd(h.usd)}</b><span class="r muted">${h.pct.toFixed(2)}%</span>${h.tag === '' ? `<button class="hx" data-hx="${esc(h.o)}" title="This wallet is mine: hide it" aria-label="Hide ${esc(short(h.o))}, it is mine">×</button>` : h.tag === 'marked' ? `<button class="hx" data-hu="${esc(h.o)}" title="Not mine: show it again" aria-label="Show ${esc(short(h.o))} again">↺</button>` : '<span></span>'}</div>`);
  $('#hdList').onclick = (e) => { const x = e.target.closest('[data-hx]'), u = e.target.closest('[data-hu]'); if (x) { mark(x.dataset.hx, true); toast(`${short(x.dataset.hx)} hidden as yours`); } else if (u) mark(u.dataset.hu, false); };
  paintHolders(); loadHolders(); loadOwn();
}
function paintHolders() {
  const box = $('#hdList'); if (!box || !hdL) return;
  const m = hdMint(), sp = hdSplit(), rows = hdRows(sp), ow = owned[m];
  $$('[data-hr]').forEach(b => { const [, lo, hi] = HD_RANGES[b.dataset.hr]; b.classList.toggle('on', !hdMine && String(hd.min || 0) === String(lo) && String(hd.max) === String(hi)); });
  $('#hdSum').textContent = hd.err ? (sp ? 'Last refresh failed, showing the previous read' : 'Couldn\'t read holders: ' + hd.err) : !sp ? '' : hdMine ? `${plural(rows.length, 'wallet')} of yours, ${rows.reduce((t, h) => t + h.pct, 0).toFixed(2)}%` : `${rows.length.toLocaleString('en-US')} of ${sp.others.length.toLocaleString('en-US')}, holding ${fmtUsd(rows.reduce((t, h) => t + h.usd, 0))}`;
  const y = $('#hdYours'); y.hidden = !sp || (!sp.yours.length && !hdMine); if (sp) y.textContent = hdMine ? 'Back to holders' : `${sp.yours.length} of yours hidden${ow?.err ? ' (some unread)' : ''}`;
  y.title = ow?.err || 'Your wallets in every group, and wallets you sent this coin to';
  const n = $('#fdN-holders'); if (n) n.textContent = sp ? sp.others.length.toLocaleString('en-US') : '';
  hdL.set(rows || [], false);
  box.dataset.empty = rows?.length ? '' : !m ? 'Pick a coin to see its holders.' : !sp ? (hd.err ? 'Check the RPC in Truth Settings.' : hd.by && !owned[m]?.live ? 'Sorting out which wallets are yours…' : hd.by ? 'Waiting for the price…' : 'Reading every holder of this coin…') : hdMine ? 'None of your wallets hold this coin.' : 'No holders in this range right now.';
}
setInterval(() => { if (away() || !hdMint()) return; loadHolders(); loadOwn(); }, 3000);

// ---------------- wallet groups: the same groups as Truth, switchable here ----------------
function groupPicker() {
  const gs = st?.groups || []; if (gs.length < 2) return '';
  return `<label class="grp" title="Wallet group"><span>Group</span><select id="grpSel">${gs.map(g => `<option value="${esc(g.id)}" ${g.id === st.activeGroup ? 'selected' : ''}>${esc(g.name)} · ${g.count}</option>`).join('')}</select></label>`;
}
function wireGroupPicker() {
  const sel_ = $('#grpSel'); if (!sel_) return;
  sel_.onchange = async () => {
    sel_.disabled = true;
    try {
      st = await send({ type: 'groupSwitch', id: sel_.value });
      bal = {}; bags = null; bagReq++; pnl = {}; for (const k in bagCache) delete bagCache[k]; stopTrades(); shownJob = 0;
      toast(`Switched to ${st.groups.find(g => g.id === st.activeGroup)?.name || 'that group'}`);
      await boot();
    } catch (e) { toast(e.message); sel_.disabled = false; }
  };
}

// The live trade feed is paid for by the megabyte, so it stops while you are away (see truth/lib/meter.js) and
// catches up on what it missed the moment you come back.
window.addEventListener('hel-away', () => stopTrades());
window.addEventListener('hel-back', () => { if (st?.unlocked && $('#trList')) { startTrades(); loadHolders(); } });
const away = () => document.hidden || !!globalThis.__helAway?.();
let ticking = false;
async function boot() {
  st = await send({ type: 'getState' });
  if (!st.hasVault || !st.unlocked) return renderGate();
  if (!st.wallets.length) { app.innerHTML = `<div class="gate">${MARK}<h1>This wallet group is empty</h1><p>Pick a group that has wallets.</p>${groupPicker()}<a class="btn" href="../truth/" style="margin-top:14px">Open Truth</a></div>`; wireGroupPicker(); return; }
  const saved = store.get('ready.' + st.activeGroup, null) || store.get('ready', null), all = st.wallets.map(w => w.address);
  ready = new Set(saved ? saved.filter(a => all.includes(a)) : all);
  ownAll = await send({ type: 'ownWallets' }).catch(() => []);
  renderShell();
  if (sel) { loadInfo([sel]); loadPnl(sel); } loadInfo(); loadBal(); loadBags(); loadLocks().then(() => { renderWallets(); paintAll(); });
  if (ticking) return; ticking = true;
  let infoN = 0;
  setInterval(() => { if (!away() && st?.unlocked && $('#coins')) {
    if (++infoN % 10 === 0 || !sel) loadInfo();
    // The price only moves when somebody trades, and the live feed already asks again after every trade.
    else if (tw.mint !== sel || tw.status !== 'live' || Date.now() - (infoAt[sel] || 0) > 14000) loadInfo([sel]);
  } }, 2500);
  setInterval(() => { if (!away() && st?.unlocked && $('#page') && !busy) loadBal(); }, 20000);
  setInterval(() => { if (!away() && st?.unlocked && $('#pB') && sel && !busy) loadPnl(sel); }, 30000);
}
boot().catch(e => { app.innerHTML = `<div class="gate">${MARK}<h1>Couldn't start</h1><p>${esc(e.message)}</p></div>`; });
