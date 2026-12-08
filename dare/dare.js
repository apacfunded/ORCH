// Dare: import coins, buy them from every wallet at once. Runs on Truth's engine (../truth/background.js)
// and reads the same encrypted vault, so the wallets you already have in Truth are here after one unlock.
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
const fmtSol = (lamports) => (Number(lamports || 0) / 1e9).toFixed(3);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const app = $('#app');
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1800); }

let st = null;                       // engine state (wallets, settings, jobs)
let coins = store.get('coins', []);  // imported coin addresses, newest first
let info = {};                       // mint -> { symbol, name, icon, mcapUsd, curvePct, migrated }
let sel = store.get('sel', null);    // coin open in the buy panel
let picked = null;                   // Set of wallet addresses that will buy (null = all, until first change)
let amount = store.get('amount', '0.1');
let bal = {};                        // address -> lamports
let bags = null;                     // { mint, raw: bigint, decimals, holders }
let busy = false;                    // a buy (or the buy-all queue) is running
let queue = null;                    // buy-all: { status: { mint: 'run' | 'ok 3/5' | 'bad …' } }
let shownJob = 0;                    // startedAt of the job whose rows are on screen
let armedAll = 0;

const walletsPicked = () => st.wallets.filter(w => picked.has(w.address)).map(w => w.address);
const amt = () => { const n = Number(amount); return n > 0 && isFinite(n) ? n : 0; };
const label = (m) => info[m]?.symbol ? '$' + info[m].symbol : short(m);
const icoHtml = (m) => `<span class="ico">${info[m]?.icon ? `<img src="${esc(info[m].icon)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc((info[m]?.symbol || m).slice(0, 2).toUpperCase())}</span>`;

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
    <header class="top"><span class="mark">D</span><b>Dare</b><span class="tag">Import coins. Buy them from every wallet.</span><span class="sp"></span>
      <span class="pill num" id="pillSet"></span><a class="pill" href="../truth/">Truth</a><button class="pill" id="lock" style="background:none">Lock</button></header>
    <div class="grid">
      <div>
        <section class="card">
          <h2>Import coins</h2>
          <textarea id="imp" spellcheck="false" placeholder="Paste coin addresses or pump.fun links. One or many."></textarea>
          <div class="row" style="margin-top:10px"><button class="btn buy" id="impGo">Import</button><span class="sp"></span><span class="muted" id="impMsg" style="font-size:12.5px"></span></div>
        </section>
        <section class="card">
          <div class="row" style="margin-bottom:12px"><h2 style="margin:0">Coins · <span id="coinN">0</span></h2><span class="sp"></span><button class="link" id="buyAll" style="font-size:12.5px"></button></div>
          <div id="coins"></div>
        </section>
      </div>
      <section class="card" id="panel"></section>
    </div>`;
  $('#pillSet').textContent = `${st.settings.slippagePct}% slip · ${({ auto: 'auto route', jupiter: 'Jupiter', pumpportal: 'PumpPortal' })[st.settings.buyRoute] || 'auto route'}`;
  $('#pillSet').title = 'Slippage and route come from Truth → Settings';
  $('#lock').onclick = async () => { st = await send({ type: 'lock' }); renderGate(); };
  $('#impGo').onclick = importCoins;
  $('#imp').onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) importCoins(); };
  $('#buyAll').onclick = buyAll;
  renderCoins(); renderPanel();
}

function importCoins() {
  const found = [...new Set(($('#imp').value.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) || []).filter(a => isAddress(a)))];
  const fresh = found.filter(m => !coins.includes(m));
  const msg = $('#impMsg');
  if (!found.length) { msg.textContent = 'No coin address found in that text'; return; }
  if (coins.length + fresh.length > 40) { msg.textContent = 'Up to 40 coins at a time. Remove some first.'; return; }
  coins = [...fresh, ...coins]; store.set('coins', coins);
  $('#imp').value = '';
  msg.textContent = fresh.length ? `Imported ${plural(fresh.length, 'coin')}` : 'Already in your list';
  if (fresh.length) { sel = fresh[0]; store.set('sel', sel); bags = null; }
  renderCoins(); renderPanel(); loadInfo(); loadBags();
}

// ---------------- coin list ----------------
function renderCoins() {
  $('#coinN').textContent = coins.length;
  const all = $('#buyAll');
  all.hidden = coins.length < 2;
  all.textContent = armedAll > Date.now() ? `Click again: buy all ${coins.length}` : 'Buy every coin';
  all.disabled = busy;
  const box = $('#coins');
  if (!coins.length) { box.innerHTML = '<div class="empty"><b>No coins yet</b>Paste a coin address above to start.</div>'; return; }
  box.innerHTML = `<ul class="coins">${coins.map(m => `<li><div class="coin${m === sel ? ' on' : ''}" data-m="${m}" role="button" tabindex="0">
    ${icoHtml(m)}<span><span class="nm" data-f="nm"></span><span class="sub" data-f="sub"></span></span>
    <span class="mc num"><span data-f="mc"></span><small data-f="st"></small></span>
    <button class="x" data-x="${m}" title="Remove" aria-label="Remove coin">×</button></div></li>`).join('')}</ul>`;
  $$('.coin', box).forEach(el => {
    const pick = () => { if (sel === el.dataset.m) return; sel = el.dataset.m; store.set('sel', sel); bags = null; $$('.coin', box).forEach(c => c.classList.toggle('on', c === el)); renderPanel(); loadBags(); };
    el.onclick = (e) => { if (!e.target.closest('[data-x]')) pick(); };
    el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
  });
  $$('[data-x]', box).forEach(b => b.onclick = () => {
    coins = coins.filter(m => m !== b.dataset.x); store.set('coins', coins);
    if (sel === b.dataset.x) { sel = coins[0] || null; store.set('sel', sel); bags = null; renderPanel(); loadBags(); }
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

// ---------------- buy panel ----------------
function renderPanel() {
  const p = $('#panel');
  shownJob = 0;
  if (!sel || !coins.includes(sel)) { p.innerHTML = '<div class="empty" style="margin:40px 0"><b>Pick a coin</b>Import a coin on the left, then choose how much each wallet buys.</div>'; return; }
  if (picked === null) picked = new Set(st.wallets.map(w => w.address));
  p.innerHTML = `
    <div class="head">${icoHtml(sel)}<div style="min-width:0"><h1 id="pName"></h1>
      <button class="ca" id="pCa" title="Copy address">${esc(sel)}</button></div><span style="flex:1"></span>
      <a class="btn" href="https://pump.fun/coin/${esc(sel)}" target="_blank" rel="noopener">pump.fun</a></div>
    <div class="stats">
      <div class="stat"><span>Market cap</span><b id="sMc">–</b></div>
      <div class="stat"><span>Bonding curve</span><b id="sCv">–</b><div class="bar"><i id="sBar" style="width:0"></i></div></div>
      <div class="stat"><span>Your bag</span><b id="sBag">–</b></div>
    </div>
    <h2>Each wallet spends</h2>
    <div class="amt"><div class="with"><input id="amt" type="text" inputmode="decimal" autocomplete="off" value="${esc(amount)}" aria-label="SOL per wallet"><span class="unit">SOL</span></div>
      <div class="chips">${['0.05', '0.1', '0.25', '0.5', '1'].map(x => `<button data-a="${x}">${x}</button>`).join('')}</div></div>
    <div class="row" style="margin-top:18px"><h2 style="margin:0">Wallets · <span id="wN"></span></h2><span class="sp"></span>
      <button class="link" id="wAll">All</button><button class="link" id="wFund">Funded</button><button class="link" id="wNone">None</button></div>
    <div class="wl">${st.wallets.map(w => `<label class="w" data-w="${w.address}"><input type="checkbox" ${picked.has(w.address) ? 'checked' : ''}><span class="n">${esc(w.name)}</span><span class="b num">–</span></label>`).join('')}</div>
    <div class="sum"><span id="sumL"></span><span class="num" id="sumR"></span></div>
    <button class="btn buy wide" id="buy"></button>
    <p class="err" id="perr"></p>
    <div class="prog" id="prog"></div>`;
  $('#pCa').onclick = () => navigator.clipboard?.writeText(sel).then(() => toast('Address copied'));
  $('#amt').oninput = (e) => { amount = e.target.value.trim(); store.set('amount', amount); paintSum(); };
  $$('[data-a]', p).forEach(b => b.onclick = () => { amount = b.dataset.a; store.set('amount', amount); $('#amt').value = amount; paintSum(); });
  $$('.w', p).forEach(l => $('input', l).onchange = (e) => { e.target.checked ? picked.add(l.dataset.w) : picked.delete(l.dataset.w); paintSum(); });
  const setPicked = (fn) => { picked = new Set(st.wallets.filter(fn).map(w => w.address)); $$('.w', p).forEach(l => { $('input', l).checked = picked.has(l.dataset.w); }); paintSum(); };
  $('#wAll').onclick = () => setPicked(() => true);
  $('#wNone').onclick = () => setPicked(() => false);
  $('#wFund').onclick = () => setPicked(w => funded(w.address));
  $('#buy').onclick = () => buyOne();
  paintPanel(); paintSum();
  const job = st.jobs?.buy;
  if (job && job.mint === sel && job.side === 'buy') paintJob(job);
}
// A wallet can buy when it holds the spend plus a little SOL for fees and the token account.
const funded = (a) => Number(bal[a] || 0) / 1e9 >= amt() + 0.01;
function paintPanel() {
  if (!$('#pName')) return;
  const i = info[sel] || {};
  $('#pName').textContent = i.symbol ? `$${i.symbol}${i.name ? ' · ' + i.name : ''}` : short(sel);
  $('#sMc').textContent = fmtCap(i);
  $('#sCv').textContent = i.migrated == null ? '–' : i.migrated ? 'Graduated' : `${(i.curvePct || 0).toFixed(1)}%`;
  $('#sBar').style.width = (i.migrated ? 100 : Math.min(100, i.curvePct || 0)) + '%';
  const b = bags && bags.mint === sel ? bags : null;
  $('#sBag').textContent = !b ? '–' : b.raw === 0n ? 'None' : `${(Number(b.raw) / 10 ** b.decimals / 1e9 * 100).toFixed(2)}% · ${plural(b.holders, 'wallet')}`;
  const ico = $('.head .ico');
  if (i.icon && ico && !$('img', ico)) ico.outerHTML = icoHtml(sel);
  for (const l of $$('.w')) { const a = l.dataset.w; $('.b', l).textContent = bal[a] != null ? fmtSol(bal[a]) + ' SOL' : '–'; l.classList.toggle('low', bal[a] != null && !funded(a)); }
}
function paintSum() {
  if (!$('#buy')) return;
  const n = picked.size, a = amt();
  $('#wN').textContent = `${n} of ${st.wallets.length}`;
  const short2 = [...picked].filter(x => bal[x] != null && !funded(x)).length;
  $('#sumL').textContent = short2 ? `${plural(short2, 'ticked wallet')} can't cover it and will be skipped` : n ? 'All ticked wallets can cover it' : 'Tick at least one wallet';
  $('#sumR').textContent = a && n ? `${n} × ${a} = ${(n * a).toFixed(3)} SOL` : '';
  const b = $('#buy');
  b.disabled = busy || !n || !a;
  b.textContent = busy ? 'Buying…' : !a ? 'Enter SOL per wallet' : `Buy ${label(sel)} from ${plural(n, 'wallet')}`;
  for (const l of $$('.w')) l.classList.toggle('low', bal[l.dataset.w] != null && !funded(l.dataset.w));
}

// ---------------- buying ----------------
const DOT = { waiting: '', preparing: 'run', buying: 'run', bought: 'ok', failed: 'bad', skipped: '' };
const WORD = { waiting: 'waiting', preparing: 'building', buying: 'sent', bought: 'bought', failed: 'failed', skipped: 'skipped' };
// Rows are built once per buy, then only their dots and words change.
function paintJob(job) {
  const box = $('#prog'); if (!box || job.mint !== sel) return;
  const name = (a) => st.wallets.find(w => w.address === a)?.name || short(a);
  if (shownJob !== job.startedAt) {
    shownJob = job.startedAt;
    box.innerHTML = `<div class="row" style="margin-bottom:6px"><h2 style="margin:0" id="jT"></h2><span class="sp"></span><a class="link" id="jTruth" href="../truth/" style="font-size:12.5px">Sell or track it in Truth</a></div>
      ${job.rows.map(r => `<div class="prow" data-r="${r.address}"><span class="dot"></span><span>${esc(name(r.address))}</span><span class="num muted">${(Number(r.lamports) / 1e9).toFixed(3)} SOL</span><span class="num" data-f="s"></span><span class="e" data-f="e" hidden></span></div>`).join('')}`;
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
  const addresses = walletsPicked();
  await send({ type: 'buyRun', mint, addresses, mode: 'sol', amount: String(amt()) });
  for (;;) {
    st = await send({ type: 'getState' });
    const job = st.jobs?.buy;
    if (job) paintJob(job);
    if (!job || job.done) return job;
    await sleep(350);
  }
}
function fail(e) {
  const el = $('#perr'); if (el) el.textContent = e.message;
  if (/locked/i.test(e.message)) send({ type: 'getState' }).then(s => { st = s; if (!st.unlocked) renderGate(); });
}
async function buyOne() {
  if (busy || !picked.size || !amt()) return;
  busy = true; $('#perr').textContent = ''; paintSum(); renderCoins();
  try { const job = await runBuy(sel); const ok = job?.rows.filter(r => r.state === 'bought').length || 0; toast(`Bought ${label(sel)} from ${ok} of ${job?.rows.length || 0}`); }
  catch (e) { fail(e); }
  busy = false; paintSum(); renderCoins(); loadBal(); loadBags();
}
// Buys run one coin after another: each wallet spends the same amount on every coin in the list.
async function buyAll() {
  if (busy || coins.length < 2) return;
  if (!picked?.size || !amt()) { toast('Set the amount and tick wallets first'); return; }
  if (armedAll < Date.now()) { armedAll = Date.now() + 4000; renderCoins(); setTimeout(() => { if (!busy) renderCoins(); }, 4100); toast(`${coins.length} coins × ${picked.size} wallets × ${amt()} SOL = ${(coins.length * picked.size * amt()).toFixed(2)} SOL`); return; }
  armedAll = 0; busy = true; queue = { status: {} }; paintSum(); renderCoins();
  for (const m of [...coins]) {
    queue.status[m] = 'run'; paintCoins();
    sel = m; store.set('sel', sel); bags = null; renderPanel(); $$('.coin').forEach(c => c.classList.toggle('on', c.dataset.m === m));
    try { const job = await runBuy(m); const ok = job?.rows.filter(r => r.state === 'bought').length || 0; queue.status[m] = `${ok ? 'ok' : 'bad'} ${ok}/${job?.rows.length || 0}`; }
    catch (e) { queue.status[m] = 'bad'; fail(e); if (/locked/i.test(e.message)) break; }
    paintCoins();
    await loadBal();
  }
  busy = false; paintSum(); renderCoins(); loadBags();
}

// ---------------- data ----------------
async function loadInfo() {
  if (!coins.length) return;
  try { info = { ...info, ...(await send({ type: 'coinInfo', mints: coins })) }; } catch {}
  paintCoins(); paintPanel();
}
async function loadBal() {
  try { bal = await send({ type: 'balances', addresses: st.wallets.map(w => w.address) }); } catch {}
  paintPanel(); paintSum();
}
async function loadBags() {
  const m = sel; if (!m) return;
  try {
    const h = await send({ type: 'coinBags', mint: m, addresses: st.wallets.map(w => w.address) });
    const vals = Object.values(h.holdings || {}).map(x => BigInt(x || 0));
    if (m === sel) bags = { mint: m, raw: vals.reduce((t, x) => t + x, 0n), decimals: h.decimals ?? 6, holders: vals.filter(x => x > 0n).length };
  } catch { if (m === sel) bags = { mint: m, raw: 0n, decimals: 6, holders: 0 }; }
  paintPanel();
}

let ticking = false;
async function boot() {
  st = await send({ type: 'getState' });
  if (!st.hasVault || !st.unlocked) return renderGate();
  if (!st.wallets.length) { app.innerHTML = '<div class="gate"><span class="mark">D</span><h1>This wallet group is empty</h1><p>Dare uses the wallet group that is active in Truth. Switch to a group with wallets there, then reload.</p><a class="btn buy" href="../truth/">Open Truth</a></div>'; return; }
  renderShell();
  loadInfo(); loadBal(); loadBags();
  if (ticking) return; ticking = true;
  setInterval(() => { if (!document.hidden && st?.unlocked && $('#coins')) loadInfo(); }, 5000);
  setInterval(() => { if (!document.hidden && st?.unlocked && $('#coins') && !busy) loadBal(); }, 20000);
}
boot().catch(e => { app.innerHTML = `<div class="gate"><span class="mark">D</span><h1>Couldn't start</h1><p>${esc(e.message)}</p></div>`; });
