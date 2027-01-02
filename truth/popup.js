import { toRaw, fromRaw, ATA_RENT_LAMPORTS, rpc as rpcCall, isOnCurve, TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from './lib/solana.js?v=3.21.62';
import { isAddress, encode as b58enc, decode as b58dec } from './lib/base58.js?v=3.21.62';
import { qrSvg } from './lib/qr.js?v=3.21.62';
import { mintKeypairFromSecret } from './lib/keys.js?v=3.21.62';
import { creditsToday } from './lib/meter.js?v=3.21.62';
import { newRoomKey, validRoomKey, pingKol } from '../kol/room.js?v=3.21.62';
import { watchTrades, fmtTok, agoShort, appBadge } from './lib/trades.js?v=3.21.62';
// The website (orch.lol/truth) has no pump.fun tab: callouts post through the Truth relay and the coin is pasted in.
const IS_WEB = /web/.test(chrome.runtime.getManifest().version);
const WEB_COIN_KEY = 'truthweb.coin';
const webCoin = { get: () => { try { return localStorage.getItem(WEB_COIN_KEY) || ''; } catch { return ''; } }, set: (ca) => { try { ca ? localStorage.setItem(WEB_COIN_KEY, ca) : localStorage.removeItem(WEB_COIN_KEY); } catch {} } };
// Accepts a bare CA or any pump.fun / dexscreener / solscan link that contains one.
function parseCoinInput(text) {
  const t = String(text || '').trim();
  const m = t.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) || [];
  return m.find(x => isAddress(x)) || null;
}
const NO_WEB_COIN = 'Paste the coin address (CA) or its pump.fun link.';

// ---------------- helpers ----------------
// App icons that can't load are removed (an inline onerror would be blocked by the page's script policy).
document.addEventListener('error', (e) => { if (e.target.matches?.('.appb img')) e.target.remove(); }, true);
const root = document.getElementById('root');
const sheetHost = document.getElementById('sheet');
const send = (m) => new Promise((res, rej) => chrome.runtime.sendMessage(m, r => r?.ok ? res(r.result) : rej(new Error(r?.error || chrome.runtime.lastError?.message || 'No response from the extension'))));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (a) => a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '';
const $ = (sel) => (sheet && sheetHost.querySelector(sel)) || document.querySelector(sel);
const $$ = (sel) => [...root.querySelectorAll(sel)];
const S$ = (sel) => [...(sheet ? sheetHost : root).querySelectorAll(sel)];
const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); return el; };
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const fmtNum = (x, max = 4) => { const n = Number(x); if (!isFinite(n)) return '0'; return n.toLocaleString(undefined, { maximumFractionDigits: n >= 1000 ? 2 : max }); };
const fmtUsd = (x) => x == null || !isFinite(x) ? '' : '$' + Number(x).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(x) < 1 && x !== 0 ? 4 : 2 });
const fmtPrice = (x) => { if (x == null || !isFinite(x)) return ''; if (x >= 0.01) return fmtUsd(x); const s = Number(x).toPrecision(3); return '$' + (s.includes('e') ? Number(s).toFixed(12).replace(/0+$/, '') : s); };
const signed = (x, d = 2) => (x > 0 ? '+' : x < 0 ? '−' : '') + '$' + Math.abs(x).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const tone = (x) => x > 0 ? 'pos' : x < 0 ? 'neg' : '';
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
const enterTo = (sel, fn) => on(sel, 'keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); fn(); } });
const copy = async (text, label = 'Copied') => { try { await navigator.clipboard.writeText(text); toast(label); } catch { toast("Couldn't copy"); } };
const store = {
  get(k, d) { try { const v = localStorage.getItem('truth.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('truth.' + k, JSON.stringify(v)); } catch {} },
};

let toastTimer = null;
function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

const I = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  callouts: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12h5"/></svg>',
  bundle: '<svg viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17.5l9 5 9-5" opacity=".5"/></svg>',
  like: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  activity: '<svg viewBox="0 0 24 24"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  receive: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12l7 7 7-7"/></svg>',
  fund: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1 1.1-1.5 2.5-1.5s2.5.6 2.5 1.7c0 2.6-5 1.4-5 4.1 0 1.1 1.1 1.7 2.5 1.7s2.5-.5 2.5-1.5"/></svg>',
  swap: '<svg viewBox="0 0 24 24"><path d="M7 4v15M3 15l4 4 4-4"/><path d="M17 20V5M13 9l4-4 4 4"/></svg>',
  wallets: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><circle cx="16.5" cy="14.5" r="1"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13 7l4 4"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>',
  stack: '<svg viewBox="0 0 24 24"><rect x="3" y="8" width="13" height="12" rx="2"/><path d="M8 8V6a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-3"/></svg>',
  sweep: '<svg viewBox="0 0 24 24"><path d="M4 5l5 5M20 5l-5 5M4 19l5-5M20 19l-5-5"/><circle cx="12" cy="12" r="3"/></svg>',
  mark: '<svg viewBox="0 0 64 64"><path d="M18 40 L32 16 L46 40 Z" fill="none" stroke="currentColor" stroke-width="7" stroke-linejoin="round"/><circle cx="32" cy="47" r="4.5" fill="currentColor"/></svg>',
};

const hue = (a) => { let h = 0; for (const c of String(a)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const initials = (name) => { const p = String(name || '?').trim().split(/\s+/); return ((p[0]?.[0] || '?') + (p.length > 1 ? p[p.length - 1][0] : (p[0]?.[1] || ''))).toUpperCase(); };
const avatar = (w, size = '') => w ? `<span class="av ${size}" style="--h:${hue(w.address)}" aria-hidden="true">${esc(initials(w.name))}</span>` : `<span class="av ${size}" aria-hidden="true">?</span>`;
const avatarFor = (address, label, size = '') => `<span class="av ${size}" style="--h:${hue(address)}" aria-hidden="true">${esc(initials(label))}</span>`;
const avatarAll = (size = '') => `<span class="av all ${size}" aria-hidden="true">${I.stack}</span>`;

// ---------------- state ----------------
let st = null;
const TABS = [
  ['Wallet', [['home', 'Portfolio', 'home'], ['wallets', 'Wallets', 'wallets'], ['receive', 'Receive', 'receive'], ['fund', 'Fund with Husher', 'fund'], ['send', 'Send', 'send'], ['swap', 'Swap', 'swap'], ['sweep', 'Sweep', 'sweep']]],
  ['Bundle', [['bbuy', 'Bundle buy', 'receive'], ['bsell', 'Bundle sell', 'send'], ['blaunch', 'Launch plan', 'bundle'], ['bcoin', 'Coin dashboard', 'activity']]],
  ['pump.fun', [['callouts', 'Callouts', 'callouts'], ['reply', 'Quick reply', 'edit'], ['templates', 'Templates', 'copy'], ['follow', 'Follow', 'stack'], ['like', 'Like', 'like'], ['accounts', 'Accounts', 'wallets']]],
  ['Insights', [['activity', 'Activity', 'activity'], ['pnl', 'PnL', 'bundle']]],
  ['', [['settings', 'Settings', 'settings']]],
];
const TAB_IDS = TABS.flatMap(([, items]) => items.map(([id]) => id));
const TAB_TITLE = Object.fromEntries(TABS.flatMap(([, items]) => items.map(([id, l]) => [id, l])));
const TAB_SUB = { home: 'Balances and coins across your wallets', wallets: 'Add, rename, group and remove wallets', receive: 'Addresses to fund your wallets', fund: 'Pay with BTC, ETH, USDT and more, get SOL in any wallet', send: 'Send SOL or a coin to one wallet or many', swap: 'Buy or sell a coin from the active wallet', sweep: 'Pull SOL or a coin from many wallets into one', bbuy: 'Buy one coin from every wallet at once', bsell: 'Sell a share of the bag from every wallet', blaunch: 'Plan a launch: dev buy, wallets and what happens after', bcoin: 'Live chart, profit and selling for your coin', callouts: 'Post a different callout from each wallet', reply: 'Post one callout from the active wallet', templates: 'Saved callout text', follow: 'Have your wallets follow each other', like: 'Like a callout from every wallet', accounts: 'Edit the pump.fun username, bio and picture of each wallet', activity: 'Trades, sends and callouts', pnl: 'Profit and loss across your wallets', settings: 'RPC, trading defaults and look' };
const DOCKS = ['receive', 'send', 'swap', 'sweep'];
let navOpen = false;
let tab = store.get('tab', 'home');
if (!TAB_IDS.includes(tab)) tab = 'home';
let page = null;      // 'settings' | 'wallets' | 'reply'
let sheet = null;     // { kind, ...data }
let onb = null;       // 'done' right after the first wallet is added
const ui = { all: store.get('all', true) };
const holdings = {};  // address -> { sol, lamports, tokens, solUsd, error, loading }
let port = null, tlog = [], alog = [], pnl = null;
const meta = store.get('meta', {}); // mint -> { symbol, name, icon }
const callout = { info: null, text: '', error: '', status: '', autoSubmit: null };
const thesis = { stage: 'edit' };
const teach = { text: '', watching: false };
let drafts = null;
const bundle = { action: null }; // null = hub | 'buy' | 'sell' | 'launch'
const trade = { side: 'buy', mint: '', mode: 'sol', amount: '', sellPct: '', picked: null, bal: null, balErr: '', toks: null, toksMint: '', stage: 'form' };
const swap = { side: 'buy', mint: '', mode: 'sol', amount: '', sellPct: '', step: 'coin', bal: null, toks: null, toksMint: '', started: false };
const split = { asset: null, mode: 'total', amount: '', picked: null, extra: [], step: 'what', results: null, busy: false };
const wal = { mode: 'new', created: null, report: null, renaming: null, removing: null, moving: null, unfollowing: null, busy: false, select: false, sel: new Set(), confirm: false };
const act = { mode: 'activity', open: null, loaded: false };
const grp = { creating: false, renaming: false, editing: false };
let followEx = new Set(); // wallets left out of 'follow each other'
chrome.storage.local.get('followExclude').then(r => { followEx = new Set(r.followExclude || []); if (st && (tab === 'wallets' || tab === 'follow')) render(); });
const saveFollowEx = () => chrome.storage.local.set({ followExclude: [...followEx] });
let followFocus = new Set(); // focus mode: the wallets everyone follows
chrome.storage.local.get('followFocus').then(r => { followFocus = new Set(r.followFocus || []); if (st && (tab === 'wallets' || tab === 'follow')) render(); });
const saveFollowFocus = () => chrome.storage.local.set({ followFocus: [...followFocus] });
let followExtra = []; // outside accounts to follow, pasted by the user
chrome.storage.local.get('followExtra').then(r => { followExtra = r.followExtra || []; if (st && (typeof tab !== 'undefined') && (tab === 'follow' || page === 'wallets')) render(); });
const saveFollowExtra = () => chrome.storage.local.set({ followExtra });
const fxDraft = { text: '', bad: [] };
// Pulls Solana addresses out of pasted text: plain addresses, pump.fun profile links, Solscan links, comma or line separated.
function parseAddrList(text) {
  const own = new Set(st.wallets.map(w => w.address));
  const good = [], bad = [], mine = [];
  for (const raw of String(text || '').split(/[\s,;]+/).filter(Boolean)) {
    const m = raw.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g);
    const a = m ? m[m.length - 1] : null;
    if (!a || !isAddress(a)) { bad.push(raw.length > 24 ? raw.slice(0, 22) + '…' : raw); continue; }
    if (own.has(a)) { mine.push(a); continue; }
    if (!good.includes(a)) good.push(a);
  }
  return { good, bad, mine };
}
let likeEx = null; // wallets left out of liking (null = not loaded yet: everyone but the callout's owner)
chrome.storage.local.get('likeExclude').then(r => { likeEx = r.likeExclude ? new Set(r.likeExclude) : null; if (st && tab === 'like' && !page) render(); });
const saveLikeEx = () => chrome.storage.local.set({ likeExclude: [...likeEx] });
const likeUi = { link: '', links: store.get('likeLinks', ''), open: new Set() };
const activeGroup = () => st.groups?.find(g => g.id === st.activeGroup) || { id: 'main', name: 'Main group', count: st.wallets.length };
// Pick a group to move into, or type a new group name.
function moveTo(pfx, excludeActive = true) {
  const gs = (st.groups || []).filter(g => !excludeActive || g.id !== st.activeGroup);
  return `<select id="${pfx}To" aria-label="Move to group">${gs.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}<option value="__new" ${gs.length ? '' : 'selected'}>+ New group…</option></select>
    <input id="${pfx}New" placeholder="New group name" maxlength="30" autocomplete="off" aria-label="New group name" style="${gs.length ? 'display:none' : ''}">`;
}
function wireMoveTo(pfx) {
  const sel = $('#' + pfx + 'To'), inp = $('#' + pfx + 'New'); if (!sel) return;
  sel.onchange = () => { inp.style.display = sel.value === '__new' ? '' : 'none'; if (sel.value === '__new') inp.focus(); };
}
function readMoveTo(pfx) {
  const v = $('#' + pfx + 'To').value;
  if (v !== '__new') return { group: v };
  const n = $('#' + pfx + 'New').value.trim(); if (!n) throw new Error('Type a name for the new group');
  return { newGroupName: n };
}
const groupName = (id) => st.groups?.find(g => g.id === id)?.name || 'group';
function afterGroupChange() { resetData(); trade.picked = null; split.picked = null; split.extra = []; split.asset = null; bundle.action = null; trade.stage = 'form'; wal.select = false; wal.sel = new Set(); wal.moving = null; wal.mover = null; wal.renaming = null; wal.removing = null; act.loaded = false; }

const selectedWallet = () => st.wallets.find(w => w.address === st.selected) || st.wallets[0];
const walletOf = (a) => st.wallets.find(w => w.address === a);
const nameOf = (addr) => walletOf(addr)?.name || st.friends.find(f => f.address === addr)?.label || split.extra.find(e => e.address === addr)?.label || short(addr);
const isAll = () => ui.all && st.wallets.length > 1;
const applyTheme = () => {
  document.body.classList.toggle('photo', !!st?.settings?.showBackground);
  // 0 = photo barely visible, 100 = as clear as it gets while keeping text readable
  const vis = Math.min(100, Math.max(0, Number(st?.settings?.photoVis ?? 60)));
  const dim = .92 - vis * .006;
  document.body.style.setProperty('--dim', dim.toFixed(3));
  document.body.style.setProperty('--card-a', Math.max(.55, Math.min(.92, dim + .14)).toFixed(3));
};
const portReady = () => port && port !== 'loading' && !port.error;
const pnlReady = () => pnl && pnl !== 'loading' && !pnl.error;
let dataGen = 0, portBusy = false, pnlBusy = false;
function resetData() { dataGen++; portBusy = false; pnlBusy = false; port = null; pnl = null; trade.bal = null; trade.toks = null; for (const k of Object.keys(holdings)) delete holdings[k]; }

function noteMeta() {
  if (portReady()) for (const c of port.coins) meta[c.mint] = { symbol: c.symbol, name: c.name, icon: c.icon };
  const i = callout.info;
  if (i?.ca) meta[i.ca] = { symbol: meta[i.ca]?.symbol || i.ticker || null, name: meta[i.ca]?.name || i.name || null, icon: meta[i.ca]?.icon || null };
  store.set('meta', meta);
}
const coinLabel = (c) => c?.symbol ? '$' + c.symbol : c?.name || short(c?.mint);
const mintLabel = (m) => coinLabel({ mint: m, ...(meta[m] || {}) });
const coinIco = (c, size = '') => c.icon ? `<img class="ico img ${size}" src="${esc(c.icon)}" alt="" referrerpolicy="no-referrer">` : `<span class="ico ${size}">${esc((c.symbol || c.name || '?').slice(0, 2).toUpperCase())}</span>`;
const tokenLabel = (t) => t.symbol ? `$${t.symbol}` : t.name || meta[t.mint]?.symbol && '$' + meta[t.mint].symbol || short(t.mint);
const solIco = '<span class="ico sol" aria-hidden="true">◎</span>';

async function refresh() {
  st = await send({ type: 'getState' });
  if (st.unlocked && st.wallets.length && !st.wallets.some(w => w.address === st.selected)) st = await send({ type: 'select', address: st.wallets[0].address });
  render();
}

// ---------------- data ----------------
// Shows the last saved balances right away, then swaps in fresh ones when they arrive.
let portSol = null, portSolT = 0;   // SOL per wallet while the coins are still being read (first load of a set of wallets)
async function loadPort(force) {
  if (portBusy) return;
  portBusy = true; const gen = dataGen;
  const had = portReady() ? port : null;
  if (had) { had.refreshing = true; render(); }
  else {
    port = 'loading';
    try { const c = await send({ type: 'portfolioCached' }); if (gen !== dataGen) return; if (c) { port = { ...c, refreshing: true }; noteMeta(); } } catch {}
    render();
    if (port === 'loading') {
      portSol = null; clearInterval(portSolT);
      const t = portSolT = setInterval(async () => {
        const e = await send({ type: 'portfolioEarly' }).catch(() => null);
        if (t !== portSolT) return;
        if (gen !== dataGen || port !== 'loading') { clearInterval(t); portSol = null; return; }
        if (e) { portSol = e; paintEarly(); }
      }, 150);
    }
  }
  try {
    const [p, t, a] = await Promise.all([send({ type: 'portfolio', force: !!force }), send({ type: 'tradeLog' }).catch(() => []), send({ type: 'activityLog' }).catch(() => [])]);
    if (gen !== dataGen) return;
    port = p; tlog = t || []; alog = a || []; noteMeta();
  } catch (e) {
    if (gen !== dataGen) return;
    if (portReady()) { port.refreshing = false; toast("Couldn't refresh balances: " + e.message); }
    else port = { error: e.message };
  } finally { if (gen === dataGen) portBusy = false; }
  render();
}
async function loadLogs() {
  try { const [t, a] = await Promise.all([send({ type: 'tradeLog' }), send({ type: 'activityLog' }).catch(() => [])]); tlog = t || []; alog = a || []; } catch {}
  render();
}
async function loadPnl(force) {
  if (pnlBusy) return;
  pnlBusy = true; const gen = dataGen;
  if (!pnlReady()) {
    pnl = 'loading';
    try { const c = await send({ type: 'pnlCached' }); if (gen !== dataGen) return; if (c) pnl = c; } catch {}
    render();
  }
  try { const r = await send({ type: 'pnl', force: !!force }); if (gen !== dataGen) return; pnl = r; }
  catch (e) { if (gen !== dataGen) return; if (!pnlReady()) pnl = { error: e.message }; }
  finally { if (gen === dataGen) pnlBusy = false; }
  render();
}
async function loadHoldings(address, force) {
  if (!address) return;
  if (holdings[address] && !force && !holdings[address].error) return;
  holdings[address] = { loading: true }; render();
  try { holdings[address] = await send({ type: 'holdings', address }); }
  catch (e) { holdings[address] = { error: e.message }; }
  render();
}

// ---------------- rendering core ----------------
function withKeep(scope, fn) {
  const a = document.activeElement;
  const id = a && a.id && scope.contains(a) ? a.id : null;
  let sel = null;
  try { if (id && typeof a.selectionStart === 'number') sel = [a.selectionStart, a.selectionEnd]; } catch {}
  fn();
  if (id) {
    const b = document.getElementById(id);
    if (b && b !== document.activeElement) { b.focus({ preventScroll: true }); if (sel) try { b.setSelectionRange(sel[0], sel[1]); } catch {} }
  }
}

let rendering = false, renderAgain = false;
function render() {
  if (!st) return;
  if (rendering) { renderAgain = true; return; }
  rendering = true;
  try { do { renderAgain = false; renderMain(); if (sheet) renderSheet(); } while (renderAgain); }
  finally { rendering = false; }
}

let lastKey = '';
const NAV = [['home', 'Home', I.home], ['bundle', 'Bundle', I.bundle], ['callouts', 'Callouts', I.callouts], ['like', 'Like', I.like], ['activity', 'Activity', I.activity]];
const PAGE_TITLES = { settings: 'Settings', wallets: 'Wallets', reply: 'Quick reply', templates: 'Callout templates' };

function renderMain() {
  applyTheme();
  if (!st.hasVault) { closeSheet(); lastKey = ''; return renderSetup(); }
  if (!st.unlocked) { closeSheet(); lastKey = ''; return renderUnlock(); }
  if (!(st.allCount ?? st.wallets.length) || onb) { document.body.classList.remove('fullphoto'); lastKey = ''; return renderOnboard(); }
  if (!st.wallets.length) { document.body.classList.remove('fullphoto'); lastKey = ''; return renderEmptyGroup(); }
  const key = viewKey();
  const old = document.getElementById('view');
  const sc = old && lastKey === key ? old.scrollTop : 0;
  // The trade and holder lists on the coin desk scroll on their own: keep their place too.
  const inner = old && lastKey === key ? ['ctList', 'hdList'].map(id => [id, document.getElementById(id)?.scrollTop || 0]) : [];
  withKeep(root, () => {
    root.innerHTML = tabShell();
    wireShell();
    document.body.classList.toggle('fullphoto', !page && tab === 'activity' && act.mode === 'pnl' && !!st.settings.showBackground);
    (VIEWS[tab] || VIEWS.home)();
  });
  const v = document.getElementById('view'); if (v) v.scrollTop = sc;
  for (const [id, y] of inner) { const el = y && document.getElementById(id); if (el) el.scrollTop = y; }
  lastKey = key;
}

// Scroll position is kept while a screen re-renders, and reset when you move to a different screen or step.
function viewKey() {
  if (tab === 'wallets') return `wallets:${wal.select}:${wal.confirm}:${!!wal.mover}`;
  if (page) return page;
  if (DOCKS.includes(tab)) return tab + ':' + (SHEET_STEP[tab]?.() || '');
  if (tab === 'bbuy' || tab === 'bsell' || tab === 'blaunch') return `${tab}:${bundle.action}:${trade.stage}:${launch.stage}:${st.jobs?.buy ? 'job' : ''}`;
  if (tab === 'callouts') return `callouts:${thesis.stage}:${st.jobs?.thesis ? 'job' : ''}`;
  if (tab === 'like') return `like:${st.jobs?.like ? 'job' : ''}`; // web like runs keep the scroll position while they update
  if (tab === 'activity') return 'activity:' + act.mode;
  return tab;
}

function acctBtn() {
  const w = selectedWallet(), all = isAll();
  return `<button class="acct" id="acctBtn" aria-label="Switch wallet or group" aria-haspopup="dialog">${all ? avatarAll('sm') : avatar(w, 'sm')}<span class="acct-txt">${st.groups?.length > 1 ? `<span class="acct-grp trunc">${esc(activeGroup().name)}</span>` : ''}<span class="trunc">${!st.wallets.length ? 'No wallets' : all ? 'All wallets' : esc(w?.name || 'Wallet')}</span></span>${I.chev}</button>`;
}
const runningJob = (id) => { const j = st.jobs && ({ bbuy: st.jobs.buy, bsell: st.jobs.buy, blaunch: st.jobs.buy, callouts: st.jobs.thesis, follow: st.jobs.follow, like: st.jobs.like })[id]; return !!(j && !j.done) || (id === 'like' && !!st.jobs?.likes?.some(r => !r.done)); };
const navHtml = () => TABS.map(([label, items]) => `<div class="sgrp">${label ? `<div class="sgl">${esc(label)}</div>` : ''}${items.map(([id, l, ico]) => `<button class="sitem${tab === id ? ' active' : ''}" data-tab="${id}" ${tab === id ? 'aria-current="page"' : ''}>${I[ico] || ''}<span>${esc(l)}</span>${runningJob(id) ? '<span class="sdot" title="Running"></span>' : ''}</button>`).join('')}</div>`).join('');
const tabShell = () => `<div class="app${navOpen ? ' nav-open' : ''}">
  <aside class="side" aria-label="Main">
    <div class="brand"><span class="logo">${I.mark}</span><b>Truth</b><span class="ver">web</span></div>
    ${acctBtn()}
    <nav class="snav">${navHtml()}</nav>
  </aside>
  <div class="scrim-nav" id="navScrim"></div>
  <div class="mainc">
    <header class="top">
      <button class="btn icon ghost menu" id="menuBtn" aria-label="Open menu">${I.stack}</button>
      <div class="ttl"><h1 class="ptitle">${esc(TAB_TITLE[tab] || 'Truth')}</h1><p class="psub">${esc(TAB_SUB[tab] || '')}</p></div>
      <div class="spacer"></div>
      ${tab === 'wallets' ? `<button class="btn sm primary" id="addW">${I.plus} Add wallet</button>` : ''}
      <button class="btn icon ghost" id="copyBtn" title="Copy ${esc(selectedWallet()?.name || '')}'s address" aria-label="Copy address">${I.copy}</button>
      <button class="btn icon ghost" id="lockBtn" title="Lock" aria-label="Lock">${I.lock}</button>
    </header>
    <main id="view" class="view" data-v="${tab}"></main>
  </div>
</div>`;

function wireShell() {
  on('#acctBtn', 'click', () => openSheet('accounts'));
  on('#copyBtn', 'click', () => { const w = selectedWallet(); if (w) copy(w.address, `${w.name}'s address copied`); });
  on('#lockBtn', 'click', async () => { closeSheet(); await send({ type: 'lock' }); refresh(); });
  on('#menuBtn', 'click', () => { navOpen = !navOpen; document.querySelector('.app')?.classList.toggle('nav-open', navOpen); });
  on('#navScrim', 'click', () => { navOpen = false; document.querySelector('.app')?.classList.remove('nav-open'); });
  on('#addW', 'click', () => openAdd());
  $$('.sitem').forEach(b => b.onclick = () => go({ tab: b.dataset.tab }));
}
function go({ tab: t, page: p }) {
  const n = p !== undefined ? (p || 'home') : t;
  if (n !== undefined) { if (n !== 'wallets') wal.mover = null; tab = n; page = null; navOpen = false; store.set('tab', n); if (n === 'activity' || n === 'pnl') act.loaded = false; if (n === 'bcoin') { coin.data = null; coin.err = ''; } if (DOCK_INIT[n]) dockInit[n] = false; }
  closeSheet(); bk.mode = bk.keys = null;
  renderMain();
}

// ---------------- sheets ----------------
let sheetKey = '';
const SHEET_STEP = { sweep: () => sw.step, send: () => split.step, swap: () => swap.step, add: () => wal.mode + (wal.created ? 'c' : '') + (wal.report ? 'r' : '') };
function openSheet(kind, data = {}) {
  if (DOCKS.includes(kind)) { dockInit[kind] = true; sheet = null; sheetHost.innerHTML = ''; sheetHost.classList.remove('open'); if (tab !== kind) { tab = kind; navOpen = false; store.set('tab', kind); } renderMain(); return; }
  sheet = { kind, ...data };
  sheetHost.innerHTML = `<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div><div class="sheet-body" id="sbody"></div></div>`;
  sheetHost.classList.add('open');
  sheetHost.querySelector('.scrim').onclick = () => closeSheet();
  sheetKey = '';
  renderSheet();
}
function closeSheet() { grp.editing = false; if ((sheet?.kind === 'send' && split.busy) || (sheet?.kind === 'sweep' && sw.busy)) { toast('Sending… wait for it to finish'); return; } sheet = null; sheetHost.innerHTML = ''; sheetHost.classList.remove('open'); }
function renderSheet() {
  if (!sheet) { if (DOCKS.includes(tab) && st?.unlocked && st.wallets.length) renderMain(); return; }
  const b = document.getElementById('sbody'); if (!b) return;
  const key = sheet.kind + ':' + (SHEET_STEP[sheet.kind]?.() || '');
  const sc = key === sheetKey ? b.scrollTop : 0;
  withKeep(b, () => SHEETS[sheet.kind](b));
  b.scrollTop = sc; sheetKey = key;
}
const sheetHead = (title, back = false) => `<div class="shead">${back ? `<button class="btn icon ghost" id="sBack" aria-label="Back">${I.back}</button>` : '<span class="shead-pad"></span>'}<h2 class="trunc">${esc(title)}</h2><button class="btn icon ghost" id="sClose" aria-label="Close">${I.x}</button></div>`;
const wireHead = (onBack) => { on('#sClose', 'click', closeSheet); if (onBack) on('#sBack', 'click', onBack); };
const fromChip = (w) => `<div class="from">From ${avatar(w, 'sm')}<b>${esc(w.name)}</b></div>`;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet) { e.preventDefault(); closeSheet(); } });

// ---------------- setup / unlock / onboarding ----------------
const dots = (n) => `<div class="dots">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}<span>Step ${n} of 3</span></div>`;

function renderSetup() {
  root.innerHTML = `<div class="onb">${dots(1)}
    <div class="logo">${I.mark}</div>
    <h1>Create a password</h1>
    <p>It encrypts every key you add and never leaves this browser. There's no reset: if you forget it, you clear this site's data and import your keys again.</p>
    <label class="field"><span class="lbl">Password</span><input id="p1" type="password" autocomplete="new-password" placeholder="At least 12 characters"></label>
    <label class="field"><span class="lbl">Confirm password</span><input id="p2" type="password" autocomplete="new-password"></label>
    <p class="err" id="err"></p>
    <div class="grow-space"></div>
    <div class="actions"><button class="btn primary" id="go">Continue</button></div>
    <button class="link muted" id="fromFile" style="margin-top:12px">I have a Truth backup file</button></div>`;
  on('#fromFile', 'click', renderRestore);
  const go = async () => {
    const p1 = $('#p1').value, p2 = $('#p2').value;
    if (p1.length < 12) return $('#err').textContent = 'Use at least 12 characters. A few random words works well.';
    if (p1 !== p2) return $('#err').textContent = "Passwords don't match";
    try { await send({ type: 'setup', password: p1 }); await refresh(); } catch (e) { $('#err').textContent = e.message; }
  };
  on('#go', 'click', go); enterTo('#p2', go); enterTo('#p1', () => $('#p2').focus());
  $('#p1').focus();
}

function renderRestore() {
  root.innerHTML = `<div class="onb">
    <div class="logo">${I.mark}</div>
    <h1>Restore your wallets</h1>
    <p>Pick the backup file and enter the password Truth had when you made it. That becomes your password here too.</p>
    <label class="field"><span class="lbl">Backup file</span><input id="rf" type="file" accept=".json,application/json"></label>
    <label class="field"><span class="lbl">Password</span><input id="rp" type="password" autocomplete="current-password"></label>
    <p class="err" id="err"></p>
    <div class="grow-space"></div>
    <div class="actions"><button class="btn primary" id="go">Restore wallets</button></div>
    <button class="link muted" id="back" style="margin-top:12px">Back</button></div>`;
  on('#back', 'click', renderSetup);
  const go = async () => {
    try { const r = await restoreFrom($('#rf').files[0], { filePassword: $('#rp').value }); toast(`Restored ${plural(r.restored, 'wallet')}`); onb = 'done'; await refresh(); }
    catch (e) { $('#err').textContent = e.message; }
  };
  on('#go', 'click', go); enterTo('#rp', go);
}
async function restoreFrom(file, pw) {
  if (!file) throw new Error('Pick your backup file');
  if (file.size > 5e6) throw new Error("That isn't a Truth backup file");
  let f; try { f = JSON.parse(await file.text()); } catch { throw new Error("That isn't a Truth backup file"); }
  return send({ type: 'restoreBackup', file: f, ...pw });
}

// Settings: back up keys, restore them, change the password. Keys on screen are gone as soon as you leave the page.
const bk = { mode: null, keys: null };
function backupHtml() {
  const pw = (id, l, ac = 'current-password') => `<label class="field"><span class="lbl">${l}</span><input id="${id}" type="password" autocomplete="${ac}"></label>`;
  const end = (label) => `<p class="err" id="bkErr"></p><div class="actions"><button class="btn ghost" id="bkCancel">Cancel</button><button class="btn primary" id="bkGo">${label}</button></div>`;
  const body = bk.keys ? `<p class="hint">Anyone with one of these keys can empty that wallet. Don't share your screen or paste them into chats or websites.</p>
      <textarea class="mono" rows="8" readonly spellcheck="false" id="bkKeys">${esc(bk.keys.map(k => `${k.name.replace(/,/g, ' ')},${k.secret}`).join('\n'))}</textarea>
      <div class="actions"><button class="btn ghost" id="bkCancel">Hide</button><button class="btn" id="bkCopy">Copy ${plural(bk.keys.length, 'key')}</button></div>`
    : bk.mode === 'file' ? `<p class="hint">Saves one file with every wallet in every group, still encrypted with your password. You need the file and the password to restore it. Keep a copy off this computer.</p>${pw('bkPw', 'Truth password')}${end('Save backup file')}`
    : bk.mode === 'show' ? `<p class="hint">Shows the private key of every wallet in every group, in the format Phantom imports.</p>${pw('bkPw', 'Truth password')}${end('Show private keys')}`
    : bk.mode === 'restore' ? `<label class="field"><span class="lbl">Backup file</span><input id="bkFile" type="file" accept=".json,application/json"></label>${pw('bkFilePw', "The backup file's password")}${pw('bkPw', 'Truth password now')}<p class="hint">Adds the wallets you don't have yet. Nothing is removed.</p>${end('Restore wallets')}`
    : bk.mode === 'pass' ? `<p class="hint">Use at least 12 characters that you use nowhere else. There's no reset if you forget it. Backup files made earlier still open with the old password.</p>${pw('bkPw', 'Password now')}${pw('bkNew', 'New password', 'new-password')}${pw('bkNew2', 'New password again', 'new-password')}${end('Change password')}`
    : `<p class="hint" style="margin-top:0">Your keys exist only in this browser. If its data is cleared, a backup is the only way back.</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px"><button class="btn sm primary" data-bk="file">Save backup file</button><button class="btn sm" data-bk="show">Show private keys</button><button class="btn sm" data-bk="restore">Restore from file</button><button class="btn sm" data-bk="pass">Change password</button></div>`;
  return `<h3 class="sec">Wallet backup</h3><div class="card tight" id="bkBox">${body}</div>`;
}
function wireBackup() {
  const draw = () => { const b = $('#bkBox'); if (!b) return; const t = document.createElement('div'); t.innerHTML = backupHtml(); b.replaceWith(t.querySelector('#bkBox')); wireBackup(); $('#bkPw, #bkFile')?.focus(); };
  const close = () => { bk.mode = bk.keys = null; draw(); };
  $$('[data-bk]').forEach(b => b.onclick = () => { bk.mode = b.dataset.bk; draw(); });
  on('#bkCancel', 'click', close);
  on('#bkCopy', 'click', () => copy($('#bkKeys').value, 'Private keys copied'));
  const run = async () => {
    const b = $('#bkGo'), password = $('#bkPw').value; if (b.disabled) return; $('#bkErr').textContent = '';
    if (bk.mode === 'pass' && $('#bkNew').value !== $('#bkNew2').value) return $('#bkErr').textContent = "New passwords don't match";
    b.disabled = true;
    try {
      if (bk.mode === 'file') {
        const f = await send({ type: 'makeBackup', password }), a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(f)], { type: 'application/json' })); a.download = `truth-backup-${f.made.slice(0, 10)}.json`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast(`Backup of ${plural(f.count, 'wallet')} saved`); close();
      } else if (bk.mode === 'show') { bk.keys = await send({ type: 'showKeys', password }); bk.mode = null; draw(); }
      else if (bk.mode === 'restore') { const r = await restoreFrom($('#bkFile').files[0], { filePassword: $('#bkFilePw').value, password }); st = r; bk.mode = null; resetData(); toast(r.restored ? `Restored ${plural(r.restored, 'wallet')}` : 'You already have every wallet in that file'); render(); }
      else { st = await send({ type: 'changePassword', password, next: $('#bkNew').value }); toast('Password changed'); close(); }
    } catch (e) { b.disabled = false; $('#bkErr').textContent = e.message; }
  };
  on('#bkGo', 'click', run); enterTo('#bkNew2', run); if (bk.mode !== 'pass') enterTo('#bkPw', run);
}

function renderUnlock() {
  root.innerHTML = `<div class="onb">
    <div class="logo">${I.mark}</div>
    <h1>Welcome back</h1>
    <p>${st.wallets.length ? `${plural(st.wallets.length, 'wallet')} in your vault.` : 'Your vault is empty. Unlock to add wallets.'}</p>
    <label class="field"><span class="lbl">Password</span><input id="pw" type="password" autocomplete="current-password"></label>
    <p class="err" id="err"></p>
    <div class="grow-space"></div>
    <div class="actions"><button class="btn primary" id="go">Unlock</button></div></div>`;
  const go = async () => {
    const b = $('#go'); b.disabled = true;
    try { await send({ type: 'unlock', password: $('#pw').value }); await refresh(); }
    catch (e) { $('#err').textContent = e.message; b.disabled = false; $('#pw').select(); }
  };
  on('#go', 'click', go); enterTo('#pw', go);
  $('#pw').focus();
}

function renderOnboard() {
  if (onb === 'done' && st.wallets.length) {
    const w = selectedWallet();
    root.innerHTML = `<div class="onb">${dots(3)}
      <div class="onb-ico ok">${I.check}</div>
      <h1>You're set</h1>
      <p><b>${esc(w.name)}</b> is ready. Send SOL to this address to start trading.</p>
      <div class="addr mono" style="margin-top:16px">${esc(w.address)}</div>
      <div class="grow-space"></div>
      <div class="actions col"><button class="btn primary" id="oGo">Open wallet</button><button class="btn" id="oCopy">${I.copy} Copy address</button></div></div>`;
    on('#oGo', 'click', () => { onb = null; tab = 'home'; closeSheet(); render(); });
    on('#oCopy', 'click', () => copy(w.address, 'Address copied'));
    return;
  }
  root.innerHTML = `<div class="onb">${dots(2)}
    <div class="logo">${I.mark}</div>
    <h1>Add your first wallet</h1>
    <p>Create a fresh wallet, or import keys you already have. You can add more later.</p>
    <div class="grow-space"></div>
    <div class="actions col">
      <button class="btn primary" id="oNew">${I.plus} Create a new wallet</button>
      <button class="btn" id="oOne">Import a private key</button>
      <button class="btn ghost" id="oMany">Import many at once</button>
    </div></div>`;
  on('#oNew', 'click', () => openAdd('new'));
  on('#oOne', 'click', () => openAdd('one'));
  on('#oMany', 'click', () => openAdd('many'));
}

// ---------------- job helpers ----------------
let pollTimer = null;
// While a job runs the popup re-checks its state. Rebuilding the screen mid-scroll makes scrolling jump,
// so: skip the rebuild when nothing changed, and hold it until the user has stopped scrolling.
let lastScrollAt = 0, pointerHeld = false, deferredRender = null;
const noteScroll = () => { lastScrollAt = Date.now(); };
for (const ev of ['scroll', 'wheel', 'touchmove', 'keydown']) document.addEventListener(ev, noteScroll, { capture: true, passive: true });
document.addEventListener('pointerdown', () => { pointerHeld = true; noteScroll(); }, { capture: true, passive: true });
document.addEventListener('pointerup', () => { pointerHeld = false; noteScroll(); }, { capture: true, passive: true });
const userScrolling = () => pointerHeld || Date.now() - lastScrollAt < 700;
function renderWhenIdle() {
  if (deferredRender) return;
  const tick = () => { if (userScrolling()) { deferredRender = setTimeout(tick, 200); return; } deferredRender = null; render(); };
  tick();
}
async function pollRefresh() {
  let next;
  try { next = await send({ type: 'getState' }); } catch { pollWhileRunning(); return; }
  const same = JSON.stringify(next) === JSON.stringify(st);
  // A launch just finished and its coin dashboard started: open it.
  const was = st?.jobs?.buy, now = next?.jobs?.buy;
  const openDash = now?.side === 'launch' && now.done && now.dash && was && !was.done && was.startedAt === now.startedAt;
  st = next;
  if (openDash) { coin.data = null; go({ tab: 'bcoin' }); toast(now.first?.ok ? 'Launched, and you filled first' : 'Launched. Opening the coin dashboard'); return; }
  // A trade just finished while the coin dashboard is open: pull fresh bags and balances right away.
  if (tab === 'bcoin' && was && !was.done && now?.done) { setTimeout(loadCoin, 350); setTimeout(loadCoin, 1300); }
  if (same) { pollWhileRunning(); return; }
  if (userScrolling()) { renderWhenIdle(); pollWhileRunning(); return; }
  render();
}
function pollWhileRunning() {
  const running = Object.values(st.jobs || {}).flat().some(j => j && !j.done);
  if (running && !pollTimer) pollTimer = setTimeout(async () => { pollTimer = null; await pollRefresh(); }, st.jobs?.buy && !st.jobs.buy.done ? 400 : 2000);
}
function statusDot(state) {
  const map = { waiting: ['', '·'], preparing: ['run', ''], posting: ['run', ''], buying: ['run', ''], selling: ['run', ''], posted: ['ok', '✓'], bought: ['ok', '✓'], sold: ['ok', '✓'], failed: ['bad', '!'], skipped: ['skip', '–'] };
  const [cls, ch] = map[state] || ['', '·'];
  return `<span class="status ${cls}" title="${esc(state)}">${ch}</span>`;
}
function jobBanner() {
  const out = [];
  const b = st.jobs?.buy, t = st.jobs?.thesis;
  if (b) {
    const ok = b.rows.filter(r => r.state === 'bought' || r.state === 'sold').length;
    const sell = b.side === 'sell';
    if (b.side === 'launch') out.push(`<button class="banner" data-go="blaunch">${statusDot(!b.done ? 'buying' : b.rows[0]?.state === 'bought' ? 'bought' : 'failed')}<span class="grow"><span class="t">${b.done ? (b.rows[0]?.state === 'bought' ? `Launched $${esc(b.symbol)}` : 'Launch didn\'t go through') : `Launching $${esc(b.symbol)}`}</span><span class="d">${b.done ? 'Tap to review' : 'Keeps running if you close this'}</span></span><span class="chev">${I.right}</span></button>`);
    else out.push(`<button class="banner" data-go="bundle">${statusDot(!b.done ? 'buying' : ok === b.rows.length ? 'bought' : 'failed')}<span class="grow"><span class="t">${b.done ? `${sell ? 'Sold' : 'Bought'} from ${ok} of ${b.rows.length}` : `${sell ? 'Selling' : 'Buying'} ${esc(mintLabel(b.mint))}`}</span><span class="d">${b.done ? 'Tap to review' : plural(b.rows.length, 'wallet') + ' · keeps running if you close this'}</span></span><span class="chev">${I.right}</span></button>`);
  }
  if (t && !t.done) {
    const n = t.rows.filter(r => r.state === 'posted').length;
    out.push(`<button class="banner" data-go="callouts">${statusDot('posting')}<span class="grow"><span class="t">Posting callouts · ${n}/${t.rows.length}</span><span class="d">Keep the pump.fun tab open</span></span><span class="chev">${I.right}</span></button>`);
  }
  const tpj = st.jobs?.tp;
  if (tpj && !tpj.done && !(b && b.side === 'launch' && !b.done)) out.push(`<button class="banner" data-go="${tpTab()}">${statusDot(tpj.state === 'selling' ? 'selling' : 'buying')}<span class="grow"><span class="t">Take profit · $${esc(tpj.symbol)} ${tpj.pnlPct != null ? `${tpj.pnlPct > 0 ? '+' : ''}${tpj.pnlPct.toFixed(1)}%` : ''} / +${fmtNum(tpj.targetPct, 1)}%</span><span class="d">${tpj.state === 'selling' ? 'Selling everything' : 'Sells everything at the target'}</span></span><span class="chev">${I.right}</span></button>`);
  if (out.length) pollWhileRunning();
  return out.join('');
}
const wireBanner = () => $$('[data-go]').forEach(b => b.onclick = () => go({ tab: b.dataset.go }));

const LAUNCH_STAGE = { uploading: 'Uploading image', building: 'Building the bundle', kol: 'Waiting for your KOL to sign', testing: 'Test run on the live chain', sending: 'Waiting for the bundle to land', after: 'Buying from the rest', sharing: 'Sending the dev bag to your wallets', done: '' };
function launchJobHtml(job, p) {
  const landed = job.rows[0]?.state === 'bought';
  const okN = job.rows.filter(r => r.state === 'bought').length;
  const role = (r) => r.role === 'dev' ? 'Dev · creates the coin' : r.role === 'block0' ? (r.kol ? 'KOL · block 0' : 'Block 0') : r.role === 'share' ? (r.ext ? 'Sent to pasted address' : 'Sent from the dev bag') : 'Buys right after';
  const amtTxt = (r) => r.role === 'share' ? (r.tokenRaw ? `${fmtNum(fromRaw(BigInt(r.tokenRaw), r.decimals ?? 6), 0)} tokens · ${(r.bps / 100).toFixed(1)}% of bag` : `${(r.bps / 100).toFixed(1)}% of the dev bag`) : fromRaw(BigInt(r.lamports), 9) + ' SOL';
  return `
    <div class="row"><h2 style="margin:0">${!job.done ? 'Launching' : landed ? `Launched · ${okN} of ${job.rows.length} steps done` : 'Launch didn\'t go through'}</h2>${job.done ? '' : '<span class="badge on live"><span class="dot"></span>' + esc(LAUNCH_STAGE[job.stage] || 'running') + '</span>'}</div>
    <div class="coinline"><b>${esc(job.name)}</b><span class="muted">$${esc(job.symbol)}</span><span class="mono muted trunc">${esc(short(job.mint))}</span>${landed ? `<button class="btn icon ghost" id="copyCa" title="Copy CA" aria-label="Copy CA">${I.copy}</button><a class="btn icon ghost" title="Open on pump.fun" target="_blank" rel="noopener" href="https://pump.fun/coin/${esc(job.mint)}">${I.ext}</a>` : ''}</div>
    ${job.done && job.error && !landed ? `<div class="note bad">${esc(job.error)}</div>` : ''}
    ${job.tp && st.jobs?.tp?.mint === job.mint ? tpCardHtml(st.jobs.tp) : ''}${job.tpError ? `<div class="note warn">Take profit didn't start: ${esc(job.tpError)}</div>` : ''}
    ${landed && job.first ? (job.first.ok ? '<div class="note ok"><b>You filled first.</b> Your launch bundle holds the first buys of this coin, all in one block, checked on-chain.</div>' : '<div class="note warn">Your launch bundle isn\'t the first thing on this coin on-chain. Check it on Solscan.</div>') : ''}${job.stopLoss ? `<div class="note ok">Stop loss set: sells everything if you\'re down ${esc(job.stopLoss)}%. Keep Truth open and unlocked.</div>` : ''}
    <div class="list" style="margin-top:12px">${job.rows.map(r => `<div class="item">${statusDot(r.state)}<div class="grow">
      <div class="name">${esc(nameOf(r.address))}</div>
      <div class="sub num">${amtTxt(r)} · ${role(r)}</div>
      ${r.error && (landed || r.role !== 'after') && !(job.done && !landed && r.error === job.error) ? `<div class="sub" style="color:var(--loss)">${esc(r.error)}</div>` : ''}</div>
      ${r.signature && r.state === 'bought' ? `<a class="btn icon ghost" title="View on Solscan" target="_blank" rel="noopener" href="https://solscan.io/tx/${esc(r.signature)}">${I.ext}</a>` : ''}</div>`).join('')}</div>
    ${job.done && landed ? `<div class="actions"><button class="btn primary" data-go="bcoin">Open coin dashboard</button></div>${job.dashError ? `<p class="hint">Dashboard didn't start by itself (${esc(job.dashError)}). Open it and paste the CA.</p>` : ''}` : ''}
    ${job.done && landed ? `<div class="actions"><button class="btn" data-disc="1">Copy disclosure for X</button></div><p class="hint">CA, dev wallet and every wallet that got part of the bag or bought.</p>` : ''}${job.shareError ? `<div class="note warn">Sending the dev bag out hit a problem: ${esc(job.shareError)}. Anything not sent is still in the dev wallet. Use Send to move it.</div>` : ''}
    ${job.done ? `<div class="actions"><button class="btn primary" id="${p}done">Done</button></div>` : `<p class="hint">${IS_WEB ? 'Keep this tab open until it finishes.' : 'You can close this popup. It keeps running.'}</p>`}`;
}
function jobHtml(job, p = '') {
  if (job.side === 'launch') return launchJobHtml(job, p);
  const sell = job.side === 'sell';
  const okN = job.rows.filter(r => r.state === 'bought' || r.state === 'sold').length;
  const failN = job.rows.filter(r => r.state === 'failed').length;
  return `
    <div class="row"><h2 style="margin:0">${job.done ? (sell ? 'Sold' : 'Bought') + ` from ${okN} of ${job.rows.length}` : sell ? `Selling ${job.pct}%` : 'Buying'}</h2>${job.done ? '' : '<span class="badge on live"><span class="dot"></span>running</span>'}</div>
    <div class="coinline">${coinIco({ mint: job.mint, ...(meta[job.mint] || {}) })}<b>${esc(mintLabel(job.mint))}</b><span class="mono muted trunc">${esc(short(job.mint))}</span></div>
    <div class="list" style="margin-top:12px">${job.rows.map(r => `<div class="item">${statusDot(r.state)}<div class="grow">
      <div class="name">${esc(nameOf(r.address))}</div>
      <div class="sub num">${sell ? `${fmtNum(fromRaw(BigInt(r.tokenRaw), r.decimals))} tokens${r.solChange != null ? ` → +${r.solChange.toFixed(4)} SOL` : ''}` : fromRaw(BigInt(r.lamports), 9) + ' SOL'}${r.route ? ` · ${esc(r.route)}` : ''}</div>
      ${r.error ? `<div class="sub" style="color:var(--loss)">${esc(r.error)}</div>` : ''}</div>
      ${r.signature ? `<a class="btn icon ghost" title="View on Solscan" target="_blank" rel="noopener" href="https://solscan.io/tx/${esc(r.signature)}">${I.ext}</a>` : ''}</div>`).join('')}</div>
    ${job.done && failN ? `<div class="note warn">${plural(failN, 'wallet')} failed. The others went through. Check Solscan before trying those again.</div>` : ''}
    ${job.done ? `<div class="actions"><button class="btn primary" id="${p}done">Done</button></div>` : `<p class="hint">${IS_WEB ? 'Keep this tab open until it finishes.' : 'You can close this popup. It keeps running.'}</p>`}`;
}

// ---------------- Home ----------------
const actsHtml = () => `<div class="acts">${[['send', 'Send', I.send], ['swap', 'Swap', I.swap], ['bundle', 'Bundle', I.bundle], ['receive', 'Receive', I.receive], ...(st.wallets.length > 1 ? [['sweep', 'Sweep', I.sweep]] : [])].map(([id, l, ico]) => `<button class="act" data-act="${id}"><span class="act-ico">${ico}</span><span>${l}</span></button>`).join('')}</div>`;
function wireActs() {
  $$('[data-act]').forEach(b => b.onclick = () => {
    const a = b.dataset.act;
    if (a === 'send') openSend();
    else if (a === 'swap') openSwap();
    else if (a === 'bundle') go({ tab: 'bbuy' });
    else if (a === 'sweep') openSweep();
    else openSheet('receive');
  });
}

// First load: SOL is known after one request per 100 wallets, coins take two per wallet. Show the SOL meanwhile.
const earlyHtml = () => {
  const all = isAll(), w = selectedWallet(), list = all ? st.wallets.map(x => x.address) : [w?.address];
  const sol = list.reduce((t, a) => t + Number(portSol.bal[a] || 0), 0) / 1e9;
  return `<div class="hero-label">${all ? `All ${plural(st.wallets.length, 'wallet')}` : esc(w?.name || '')}</div>
    <div class="hero-usd hero-early num">${fmtNum(sol, 4)} SOL</div>
    <div class="hero-sub"><span>Coins not counted yet · read ${portSol.done} of ${plural(portSol.total, 'wallet')}</span></div>`;
};
function paintEarly() { const el = document.getElementById('earlyHero'); if (el) el.innerHTML = earlyHtml(); }

function viewHome() {
  const v = $('#view');
  if (port === null) loadPort();
  if (pnl === null) loadPnl();
  const all = isAll(), w = selectedWallet();
  const top = jobBanner();
  if (!portReady()) {
    v.innerHTML = top + (port?.error
      ? `<div class="note bad"><b>Couldn't load balances.</b> ${esc(port.error)}<br><span class="dim">${/api\.mainnet-beta\.solana\.com|publicnode\.com/.test(st.settings?.rpc || '') ? 'The free public RPC rate-limits often. Add a Helius or other RPC URL in Settings.' : 'Your RPC is limiting requests right now. Wait a few seconds and try again.'}</span><div class="actions end"><button class="btn sm" id="rl">Try again</button></div></div>`
      : portSol ? `<section class="hero" id="earlyHero">${earlyHtml()}</section>` : '<div class="hero" id="earlyHero"><div class="sk" style="width:90px;margin:4px auto"></div><div class="sk big" style="margin:12px auto 6px"></div><div class="sk" style="width:120px;margin:0 auto"></div></div>'
        + (st.wallets.length > 5 ? `<p class="hint center" style="margin-top:8px">Loading balances for ${st.wallets.length} wallets. On a free RPC plan this can take up to ~20 seconds.</p>` : ''))
      + actsHtml() + '<div class="sec-row"></div><div class="sk row"></div><div class="sk row"></div><div class="sk row"></div>';
    wireActs(); wireBanner(); on('#rl', 'click', () => loadPort(true));
    return;
  }
  let usd, sol, solUsd, p = null;
  if (all) {
    usd = port.totals.exitUsd ?? port.totals.usd; sol = port.totals.sol; solUsd = port.wallets.reduce((x, r) => x + (r.solUsd || 0), 0);
    if (pnlReady()) p = pnl.totals.pnl - (port.totals.pnlImpactUsd || 0);
  } else {
    const x = port.wallets.find(r => r.address === w.address) || { sol: 0, solUsd: 0, tokenUsd: 0 };
    usd = (x.solUsd || 0) + (x.tokenUsd || 0); sol = x.sol; solUsd = x.solUsd;
    const pw = pnlReady() ? pnl.wallets.find(r => r.address === w.address) : null;
    if (pw && !pw.error) p = pw.realized + pw.unrealized;
  }
  const coins = (all ? port.coins.map(c => ({ ...c, amt: c.totalUi, usd: c.exitUsd ?? c.totalUsd, p: c.hasPnl ? (c.exitPnlUsd ?? c.pnlUsd) : null }))
    : port.coins.filter(c => c.holders.some(h => h.address === w.address)).map(c => { const h = c.holders.find(x => x.address === w.address); return { ...c, amt: h.ui, usd: h.usd, p: h.pnlUsd }; }))
    .sort((a, b) => (b.usd || 0) - (a.usd || 0));
  const bad = all ? port.wallets.filter(x => x.error) : port.wallets.filter(x => x.error && x.address === w.address);
  const coinRow = (c) => `<button class="trow" data-coin="${esc(c.mint)}">${coinIco(c)}<span class="grow"><span class="name">${esc(coinLabel(c))}</span><span class="sub num">${fmtNum(c.amt)}${all && c.holders.length > 1 ? ` · ${c.holders.length} wallets` : ''}</span></span>
    <span class="right"><span class="v num">${c.usd ? fmtUsd(c.usd) : '—'}</span><span class="sub num ${c.p != null ? tone(c.p) : ''}">${c.p != null ? signed(c.p) : c.price != null ? fmtPrice(c.price) : ''}</span></span></button>`;

  v.innerHTML = `${top}
    <section class="hero">
      <div class="hero-label">${all ? `All ${plural(st.wallets.length, 'wallet')}` : esc(w.name)}</div>
      <div class="hero-usd num">${fmtUsd(usd) || '$0.00'}</div>
      <div class="hero-sub"><span class="num">${fmtNum(sol, 4)} SOL</span>${p != null ? `<span class="pill ${tone(p)} num" title="${all ? 'As if every wallet sold everything at once, price impact included' : 'Profit and loss from pump.fun'}">${signed(p)} PnL</span>` : ''}</div>
      ${all && port.totals.impactUsd > 0.005 ? `<div class="hint center" style="margin:4px 0 0">Valued as one combined sell · ${fmtUsd(port.totals.impactUsd)} below market cap</div>` : ''}
    </section>
    ${actsHtml()}
    ${!sol && !coins.length ? `<div class="cta"><div class="grow"><div class="t">Fund ${all ? 'your wallets' : 'this wallet'}</div><div class="d">Send SOL to ${all ? 'a wallet' : 'it'} to start trading.</div></div><button class="btn sm primary" id="fund">Receive</button></div>` : ''}
    ${bad.length ? `<div class="note warn">Couldn't read ${bad.map(x => esc(nameOf(x.address))).join(', ')}. Balances may be low. <button class="link" id="rl">Retry</button></div>` : ''}
    <div class="row sec-row"><h3 class="sec">Tokens</h3><button class="btn icon ghost" id="rf" title="Refresh" aria-label="Refresh">${I.refresh}</button></div>
    <div class="list">
      <button class="trow" data-coin="SOL">${solIco}<span class="grow"><span class="name">Solana</span><span class="sub num">${fmtNum(sol, 4)} SOL</span></span><span class="right"><span class="v num">${solUsd != null ? fmtUsd(solUsd) : '—'}</span><span class="sub num">${port.solPrice ? fmtUsd(port.solPrice) : ''}</span></span></button>
      ${coins.map(coinRow).join('')}
    </div>
    ${coins.length ? '' : '<p class="hint center">No coins yet. Tap Swap to buy one.</p>'}
    <p class="hint center">Balances from your RPC, PnL from pump.fun · ${port.refreshing ? 'refreshing…' : `updated ${ago(port.at)}`}</p>`;

  wireActs(); wireBanner();
  on('#fund', 'click', () => openSheet('receive'));
  on('#rf', 'click', () => { loadPnl(true); loadPort(true); });
  on('#rl', 'click', () => loadPort(true));
  $$('[data-coin]').forEach(el => el.onclick = () => openSheet('token', { mint: el.dataset.coin }));
}

// ---------------- sheet: accounts ----------------
function sheetAccounts(b) {
  if (port === null) loadPort();
  const all = isAll();
  const bal = (a) => portReady() ? port.wallets.find(x => x.address === a) : null;
  b.innerHTML = sheetHead('Your wallets') + `
    <div class="label" style="margin-bottom:6px">Groups</div>
    <div class="gchips">${(st.groups || []).map(g => `<button class="gchip ${g.id === st.activeGroup ? 'active' : ''}" data-grp="${g.id}">${esc(g.name)}<span class="num">${g.count}</span></button>`).join('')}<button class="gchip add" id="sNewGrp">${I.plus} New group</button></div>
    ${(st.allCount ?? st.wallets.length) ? '<button class="btn sm" id="sMove" style="width:100%;margin-top:10px">Add wallets to a group</button>' : ''}
    ${grp.creating ? `<div style="display:flex;gap:8px;margin-top:10px"><input id="sGrpName" placeholder="Group name, e.g. Weekend crew" maxlength="30" autocomplete="off" aria-label="New group name"><button class="btn sm primary" id="sGrpCreate">Create</button></div><p class="err" id="sGrpErr"></p>` : ''}
    <div class="row" style="margin:16px 0 6px"><span class="label">Wallets in ${esc(activeGroup().name)}</span>${st.wallets.length ? `<button class="link" id="sEdit">${grp.editing ? 'Done' : 'Rename / move'}</button>` : ''}</div>
    ${grp.editing ? `<div class="list">${st.wallets.map(w => `
      <div class="item col" data-ed="${w.address}"><div class="row"><span class="inline">${avatar(w, 'sm')}<span class="mono muted">${short(w.address)}</span></span></div>
        <div style="display:flex;gap:8px"><input data-edname value="${esc(w.name)}" maxlength="40" aria-label="Name for ${esc(w.name)}"><select data-edgrp aria-label="Group for ${esc(w.name)}">${(st.groups || []).map(g => `<option value="${g.id}" ${g.id === st.activeGroup ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div></div>`).join('')}</div>
      <p class="hint">Change names or pick another group, then save. Make new groups with "New group" above.</p>
      <p class="err" id="sEdErr"></p>
      <div class="actions"><button class="btn" id="sEdCancel">Cancel</button><button class="btn primary" id="sEdSave">Save changes</button></div>` : `
    <div class="list">
      ${!st.wallets.length ? '<div class="empty">No wallets in this group yet.</div>' : ''}
      ${st.wallets.length > 1 ? `<button class="row-btn ${all ? 'selected' : ''}" data-acct="__all">${avatarAll()}<span class="grow"><span class="name">All wallets</span><span class="sub">${plural(st.wallets.length, 'wallet')} combined</span></span><span class="right"><span class="v num">${portReady() ? fmtUsd(port.totals.usd) : ''}</span></span>${all ? `<span class="tick">${I.check}</span>` : ''}</button>` : ''}
      ${st.wallets.map(w => { const x = bal(w.address), cur = !all && w.address === st.selected; return `
        <button class="row-btn ${cur ? 'selected' : ''}" data-acct="${w.address}">${avatar(w)}<span class="grow"><span class="name">${esc(w.name)}</span><span class="sub mono">${short(w.address)}</span></span><span class="right"><span class="v num">${x ? fmtNum(x.sol, 3) + ' SOL' : ''}</span><span class="sub num">${x && (x.solUsd || x.tokenUsd) ? fmtUsd((x.solUsd || 0) + x.tokenUsd) : ''}</span></span>${cur ? `<span class="tick">${I.check}</span>` : ''}</button>`; }).join('')}
    </div>
    <div class="actions"><button class="btn" id="sManage">${I.wallets} Manage</button><button class="btn primary" id="sAdd">${I.plus} Add wallet</button></div>`}`;
  wireHead();
  on('#sEdit', 'click', () => { grp.editing = !grp.editing; renderSheet(); });
  on('#sEdCancel', 'click', () => { grp.editing = false; renderSheet(); });
  on('#sEdSave', 'click', async () => {
    const btn = $('#sEdSave'); btn.disabled = true;
    const rows = S$('[data-ed]').map(el => ({ address: el.dataset.ed, name: el.querySelector('[data-edname]').value.trim(), group: el.querySelector('[data-edgrp]').value }));
    try {
      let renamed = 0, moved = 0;
      for (const r of rows) {
        const w = walletOf(r.address); if (!w) continue;
        if (!r.name) throw new Error(`Name can't be empty (${short(r.address)})`);
        if (r.name !== w.name) { st = await send({ type: 'renameWallet', address: r.address, name: r.name }); renamed++; }
      }
      const byGroup = {};
      for (const r of rows) if (r.group !== st.activeGroup) (byGroup[r.group] ||= []).push(r.address);
      for (const [g, addrs] of Object.entries(byGroup)) { st = await send({ type: 'walletsMove', addresses: addrs, group: g, from: st.activeGroup }); moved += addrs.length; }
      grp.editing = false;
      if (moved) afterGroupChange();
      toast(renamed || moved ? [renamed && `Renamed ${plural(renamed, 'wallet')}`, moved && `moved ${plural(moved, 'wallet')}`].filter(Boolean).join(', ') : 'No changes');
      render(); renderSheet();
    } catch (e) { btn.disabled = false; $('#sEdErr').textContent = e.message; }
  });
  S$('[data-acct]').forEach(el => el.onclick = async () => {
    const a = el.dataset.acct;
    if (a === '__all') { ui.all = true; store.set('all', true); closeSheet(); render(); return; }
    ui.all = false; store.set('all', false);
    if (a !== st.selected) { await send({ type: 'select', address: a }); split.picked = null; split.asset = null; }
    closeSheet(); await refresh();
  });
  on('#sManage', 'click', () => go({ page: 'wallets' }));
  on('#sAdd', 'click', () => openAdd());
  S$('[data-grp]').forEach(el => el.onclick = async () => {
    if (el.dataset.grp === st.activeGroup) return;
    st = await send({ type: 'groupSwitch', id: el.dataset.grp }); afterGroupChange(); grp.creating = false; render();
  });
  on('#sMove', 'click', () => openMover());
  on('#sNewGrp', 'click', () => { grp.creating = !grp.creating; renderSheet(); setTimeout(() => $('#sGrpName')?.focus(), 0); });
  const mk = async () => {
    try { st = await send({ type: 'groupCreate', name: $('#sGrpName').value }); afterGroupChange(); grp.creating = false; closeSheet(); toast(`Made ${activeGroup().name}`); render(); }
    catch (e) { $('#sGrpErr').textContent = e.message; }
  };
  on('#sGrpCreate', 'click', mk); enterTo('#sGrpName', mk);
}

// ---------------- fund with Husher ----------------
// Opens husher.io with the swap filled in: pay with BTC, ETH, USDT and more, and SOL lands in the picked Truth wallet.
const HUSH_PAY = [
  ['USDT', 'TRX', 'USDT · Tron (TRC20)'], ['USDT', 'ETH', 'USDT · Ethereum'], ['USDT', 'BSC', 'USDT · BNB Chain'],
  ['USDC', 'ETH', 'USDC · Ethereum'], ['USDC', 'BASE', 'USDC · Base'],
  ['BTC', 'BTC', 'Bitcoin'], ['ETH', 'ETH', 'ETH · Ethereum'], ['ETH', 'BASE', 'ETH · Base'], ['ETH', 'ARBITRUM', 'ETH · Arbitrum'],
  ['LTC', 'LTC', 'Litecoin'], ['XMR', 'XMR', 'Monero'], ['BNB', 'BSC', 'BNB'], ['DOGE', 'DOGE', 'Dogecoin'], ['XRP', 'XRP', 'XRP'],
];
const hushUrl = (pay, amount, address) => {
  const [c, n] = pay.split('|');
  const q = new URLSearchParams({ sendCurrency: c, sendNetwork: n, receiveCurrency: 'SOL', receiveNetwork: 'SOL', receiveAddress: address });
  if (Number(amount) > 0) q.set('sendAmount', String(Number(amount)));
  return 'https://www.husher.io/?' + q;
};
const HUSH_API = 'https://truth-husher.vercel.app/api/husher';
const HUSH_MIN_SOL = 0.033; // Husher's smallest payout per wallet
const HUSH_EX = ['husher', 'binance', 'kucoin', 'bitget', 'htx', 'mexc', 'gate', 'whitebit', 'bybit'];
const HUSH_DONE = ['completed', 'expired', 'failed', 'refund', 'complete', 'refunded'];
const HUSH_LABEL = { pending: 'Waiting for your deposit', 'awaiting deposit': 'Waiting for your deposit', confirmed: 'Deposit seen, confirming', 'funds confirmed': 'Deposit received', exchanging: 'Swapping to SOL', withdraw: 'Sending SOL', scheduled: 'Scheduled', processing: 'Sending SOL', completed: 'Done', complete: 'Done', expired: 'Expired, nothing was sent', failed: 'Failed', refund: 'Refunded', refunded: 'Refunded' };
const HUSH_TONE = { completed: 'pos', complete: 'pos', failed: 'neg', pending: 'wait', 'awaiting deposit': 'wait', confirmed: 'wait', 'funds confirmed': 'wait', exchanging: 'wait', withdraw: 'wait', scheduled: 'wait', processing: 'wait' };
const hk = (s) => String(s || '').toLowerCase();
const hush = {
  amt: '', split: store.get('hushSplit', 'even'), timing: store.get('hushTiming', 'now'), d1: store.get('hushD1', '5'), d2: store.get('hushD2', '10'),
  mix: store.get('hushMix', false), seed: Math.floor(Math.random() * 1e9), picked: null,
  quote: null, qErr: '', qKey: '', qT: 0, busy: false, err: '', open: null, poll: 0, sending: {},
};
const hushPicked = () => {
  if (!hush.picked) { const saved = store.get('hushPicked', null); hush.picked = new Set((saved || [selectedWallet().address]).filter(a => st.wallets.some(w => w.address === a))); }
  for (const a of [...hush.picked]) if (!st.wallets.some(w => w.address === a)) hush.picked.delete(a);
  return hush.picked;
};
const hushSavePicked = () => store.set('hushPicked', [...hush.picked]);
const hushOrders = () => store.get('hushOrders', []);
const hushSave = (o) => { const l = hushOrders().filter(x => x.id !== o.id); l.unshift(o); store.set('hushOrders', l.slice(0, 15)); };
async function hushCall(op, params = {}, body, method) {
  const u = HUSH_API + '?' + new URLSearchParams({ op, ...params });
  const r = await fetch(u, body || method ? { method: method || 'POST', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined } : {});
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok || j.success === false) throw new Error(j.message || j.data?.message || j.errors?.[0]?.msg || `Husher error ${r.status}`);
  let d = j.data || j; if (d && d.data && typeof d.data === 'object' && !Array.isArray(d.data)) d = d.data;
  return d;
}
// Seeded random so the plan doesn't jump around every time the page redraws.
const hushRand = (i, salt) => { let x = Math.sin((hush.seed + i * 9973 + salt * 31337) % 2147483647) * 10000; return x - Math.floor(x); };
// The plan: one row per ticked wallet with its share, delay (minutes) and exchange.
function hushPlan() {
  const ws = st.wallets.filter(w => hushPicked().has(w.address)), n = ws.length;
  if (!n) return [];
  let weights = ws.map((_, i) => hush.split === 'random' ? 0.6 + hushRand(i, 1) * 0.8 : 1);
  const tot = weights.reduce((a, b) => a + b, 0);
  let pct = weights.map(w => Math.floor(w / tot * 10000) / 100);
  pct[n - 1] = Math.round((100 - pct.slice(0, -1).reduce((a, b) => a + b, 0)) * 100) / 100;
  const a = Math.max(0, Math.round(Number(hush.d1) || 0)), b = Math.max(0, Math.round(Number(hush.d2) || 0));
  const delay = (i) => hush.timing === 'same' ? a : hush.timing === 'step' ? a + i * b : hush.timing === 'random' ? Math.round(Math.min(a, b) + hushRand(i, 2) * Math.abs(b - a)) : 0;
  return ws.map((w, i) => ({ address: w.address, name: w.name, percent: pct[i], timeDelay: Math.min(1440, delay(i)), provider: hush.mix ? HUSH_EX[Math.floor(hushRand(i, 3) * HUSH_EX.length)] : 'husher' }));
}
const hushVals = () => ({ pay: $('#hPay')?.value || store.get('hushPay', 'USDT|TRX'), amt: Number(String(hush.amt).replace(',', '.')) });
const fmtDelay = (m) => !m ? 'Right away' : m < 60 ? `+${m} min` : `+${Math.floor(m / 60)}h${m % 60 ? ' ' + (m % 60) + 'm' : ''}`;
function hushQuote() {
  clearTimeout(hush.qT);
  const { pay, amt } = hushVals(), plan = hushPlan();
  const key = pay + ':' + amt + ':' + plan.map(r => r.percent + r.provider).join(',');
  if (!(amt > 0) || !plan.length) { hush.quote = null; hush.qErr = ''; hush.qKey = ''; hushPaintPreview(); return; }
  if (key === hush.qKey && (hush.quote || hush.qErr)) return hushPaintPreview();
  hush.qKey = key; hush.quote = null; hush.qErr = ''; hushPaintPreview(true);
  hush.qT = setTimeout(async () => {
    const [c, n] = pay.split('|');
    try { const q = await hushCall('multirate', {}, { send: c, sendNetwork: n, amount: amt, recipients: plan.map(r => ({ percent: r.percent, provider: r.provider })) }); if (hush.qKey !== key) return; hush.quote = q; }
    catch (e) { if (hush.qKey !== key) return; hush.qErr = e.message; }
    hushPaintPreview();
  }, 450);
}
function hushPaintPreview(loading) {
  const el = $('#hPrev'); if (!el) return;
  const plan = hushPlan(), q = hush.quote, unit = hushVals().pay.split('|')[0], amt = hushVals().amt;
  const rows = plan.map((r, i) => ({ ...r, rq: q?.recipients?.[i] }));
  const low = rows.filter(r => r.rq && (r.rq.success === false || Number(r.rq.receiveAmount) < HUSH_MIN_SOL));
  const totalSol = q ? Number(q.totalReceiveAmount || rows.reduce((a, r) => a + Number(r.rq?.receiveAmount || 0), 0)) : 0;
  el.innerHTML = !plan.length ? '<div class="empty" style="padding:var(--s3)">Tick at least one wallet above.</div>' : `
    <div class="hush-sum">${loading ? '<span class="dim">Getting a quote…</span>' : hush.qErr ? `<span style="color:var(--loss)">${esc(hush.qErr)}</span>` : q ? `<span>${plural(plan.length, 'wallet')} get about <b class="num">${fmtNum(totalSol, 4)} SOL</b> in total</span>` : `<span class="dim">${amt > 0 ? '' : 'Enter an amount to see how much SOL each wallet gets.'}</span>`}
      ${plan.length > 1 ? `<button class="btn sm ghost" id="hReroll" ${hush.split === 'random' || hush.timing === 'random' || hush.mix ? '' : 'hidden'}>Shuffle</button>` : ''}</div>
    <div class="hush-table">${rows.map(r => `<div class="hush-tr${r.rq && (r.rq.success === false || Number(r.rq.receiveAmount) < HUSH_MIN_SOL) ? ' bad' : ''}">
      <span class="grow trunc">${esc(r.name)}</span>
      <span class="dim num">${amt > 0 ? fmtNum(amt * r.percent / 100, 6) + ' ' + esc(unit) : r.percent + '%'}</span>
      <b class="num">${r.rq?.receiveAmount ? '~' + fmtNum(r.rq.receiveAmount, 4) + ' SOL' : '—'}</b>
      <span class="hush-when">${fmtDelay(r.timeDelay)}${hush.mix ? ` · ${esc(r.provider)}` : ''}</span></div>`).join('')}</div>
    ${low.length ? `<div class="note warn">${plural(low.length, 'wallet')} would get under ${HUSH_MIN_SOL} SOL, Husher's minimum per wallet. Raise the amount or tick fewer wallets.</div>` : ''}`;
  on('#hReroll', 'click', () => { hush.seed = Math.floor(Math.random() * 1e9); hushPaintForm(); });
  const go = $('#hCreate');
  if (go) { go.disabled = hush.busy || !(amt > 0) || !plan.length || !!hush.qErr || !!low.length || !q; go.textContent = hush.busy ? 'Creating order…' : `Get deposit address${plan.length > 1 ? ` for ${plan.length} wallets` : ''}`; }
}
async function hushCreate() {
  const { pay, amt } = hushVals(), plan = hushPlan(); const [c, n] = pay.split('|');
  if (!(amt > 0) || !plan.length) return;
  hush.busy = true; hush.err = ''; hushPaintPreview();
  try {
    const d = await hushCall('multicreate', {}, { send: c, sendNetwork: n, amount: amt, recipients: plan.map(r => ({ address: r.address, percent: r.percent, provider: r.provider, timeDelay: r.timeDelay })) });
    const id = d.multiExchangeOrderId || d.id || d.orderId;
    let o = { kind: 'multi', id, short: d.orderId || '', sendToken: c, sendNetwork: n, sendAmount: String(amt), status: 'pending', at: Date.now(), names: Object.fromEntries(plan.map(r => [r.address, r.name])), estSol: hush.quote?.totalReceiveAmount || '', recipients: [] };
    try { o = hushMerge(o, await hushCall('multistatus', { id })); } catch {}
    hushSave(o); hush.open = o.id; toast('Deposit address ready');
  } catch (e) { hush.err = e.message; }
  hush.busy = false; hushPaintBody(); hushPaintPreview(); hushPoll();
}
const webUrl = (u) => /^https:\/\//i.test(u || '') ? u : '';   // only real web links from Husher
const hushMerge = (o, d) => ({ ...o, status: d.status || o.status, sendAddress: d.sendAddress || o.sendAddress, sendTag: d.sendTag || o.sendTag || '', track: webUrl(d.trackPageUrl || d.trackPageLink || o.track), short: d.orderId || o.short,
  recipients: (d.recipients || o.recipients || []).map(r => ({ id: r.id, address: r.recipientAddress || r.address, sol: r.receiveAmount, status: r.status, at: r.scheduledExecuteAt, delay: r.timeDelay, hash: webUrl(r.hashOutUrl) })) });
async function hushRefresh() {
  const live = hushOrders().filter(o => !HUSH_DONE.includes(hk(o.status)) && Date.now() - o.at < 30 * 3600e3);
  let changed = false;
  for (const o of live) {
    try {
      const n = o.kind === 'multi' ? hushMerge(o, await hushCall('multistatus', { id: o.id })) : (d => ({ ...o, status: d.status || o.status, track: webUrl(d.trackPageLink || o.track) }))(await hushCall('status', { id: o.id }));
      if (JSON.stringify(n) !== JSON.stringify(o)) { changed = true; if (hk(n.status) !== hk(o.status) && HUSH_DONE.slice(0, 1).concat('complete').includes(hk(n.status))) toast('Husher: all SOL delivered'); }
      hushSave(n);
    } catch {}
  }
  if (changed) hushPaintBody();
  return live.length;
}
function hushPoll() {
  clearTimeout(hush.poll);
  hush.poll = setTimeout(async () => {
    if (tab !== 'fund') return;
    if (!document.hidden) { const n = await hushRefresh(); if (!n) return; }
    hushPoll();
  }, 10000);
}
const hushLeft = (iso) => { const s = Math.floor((new Date(iso) - Date.now()) / 1000); if (!(s > 0)) return ''; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}h ${m}m` : `${m}m`; };
const hushPill = (s) => `<span class="pill ${HUSH_TONE[hk(s)] || ''}">${esc(HUSH_LABEL[hk(s)] || s || '')}</span>`;
function hushOrderHtml(o) {
  const done = HUSH_DONE.includes(hk(o.status)), open = hush.open === o.id;
  const who = o.kind === 'multi' ? plural(o.recipients?.length || Object.keys(o.names || {}).length, 'wallet') : esc(o.toName);
  if (!open) return `<button class="hush-row" data-hopen="${esc(o.id)}"><span class="grow"><b class="num">${esc(fmtNum(o.sendAmount, 8))} ${esc(o.sendToken)}</b> <span class="dim">→ ${who}</span><span class="d mono">#${esc(o.short || o.id)} · ${new Date(o.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></span>${hushPill(o.status)}${I.right}</button>`;
  const waiting = ['pending', 'awaiting deposit'].includes(hk(o.status));
  const funded = !waiting && !done;
  return `<div class="hush-order">
    <div class="row">${hushPill(o.status)}<span class="grow"></span><span class="dim mono">#${esc(o.short || o.id)}</span><button class="btn icon ghost sm" data-hclose aria-label="Close">${I.x}</button></div>
    ${o.sendAddress && waiting ? `<p style="margin:var(--s2) 0 0">Send <b class="num">${esc(fmtNum(o.sendAmount, 8))} ${esc(o.sendToken)}</b> on <b>${esc(o.sendNetwork)}</b> to this address.${o.estSol ? ` About <b class="num">${esc(fmtNum(o.estSol, 4))} SOL</b> gets split across ${who}.` : ''}</p>
    <div class="hush-dep"><div class="qr">${qrSvg(o.sendAddress)}</div><div class="grow">
      <div class="mono addr" style="word-break:break-all">${esc(o.sendAddress)}</div>
      ${o.sendTag ? `<div class="note warn">Include memo/tag <b class="mono">${esc(o.sendTag)}</b> or the deposit is lost.</div>` : ''}
      <div class="actions" style="margin-top:var(--s2)"><button class="btn sm primary" data-hcopy="${esc(o.sendAddress)}">${I.copy} Copy address</button><button class="btn sm" data-hcopy="${esc(String(o.sendAmount))}">${I.copy} Copy amount</button>${o.sendTag ? `<button class="btn sm" data-hcopy="${esc(o.sendTag)}">${I.copy} Copy tag</button>` : ''}</div>
      <p class="hint" style="margin:var(--s2) 0 0">Delays start once Husher sees your deposit. Truth checks every 10 seconds, so you can leave this page.</p>
    </div></div>` : o.sendAddress ? '' : `<p class="hint">Waiting for Husher to hand out the deposit address…</p>`}
    ${o.recipients?.length ? `<div class="hush-table" style="margin-top:var(--s3)">${o.recipients.map(r => `<div class="hush-tr">
      <span class="grow trunc">${esc(o.names?.[r.address] || nameOf(r.address) || short(r.address))}</span>
      <b class="num">${r.sol ? '~' + fmtNum(r.sol, 4) + ' SOL' : ''}</b>
      <span class="hush-when">${hk(r.status) === 'scheduled' && r.at && hushLeft(r.at) ? 'in ' + hushLeft(r.at) : fmtDelay(r.delay)}</span>
      ${waiting ? '<span class="pill">Waits for deposit</span>' : hushPill(r.status)}
      ${funded && hk(r.status) === 'scheduled' ? `<button class="btn sm" data-hnow="${esc(r.id)}" ${hush.sending[r.id] ? 'disabled' : ''}>${hush.sending[r.id] ? '…' : 'Send now'}</button>` : ''}
      ${r.hash ? `<a class="link muted" href="${esc(r.hash)}" target="_blank" rel="noopener">${I.ext}</a>` : ''}</div>`).join('')}</div>` : ''}
    ${o.track ? `<p class="hint" style="margin:var(--s2) 0 0"><a class="link muted" href="${esc(o.track)}" target="_blank" rel="noopener">Track on Husher ${I.ext}</a></p>` : ''}
  </div>`;
}
function hushHtml() {
  const pay = store.get('hushPay', 'USDT|TRX'), unit = pay.split('|')[0], P = hushPicked();
  const seg = (id, cur, opts) => `<div class="seg" id="${id}" style="margin-top:0">${opts.map(([k, l]) => `<button data-v="${k}" class="${cur === k ? 'active' : ''}">${l}</button>`).join('')}</div>`;
  const num = (id, v, unitTxt) => `<div class="with hush-num"><input id="${id}" inputmode="numeric" value="${esc(v)}" autocomplete="off"><span class="unit">${unitTxt}</span></div>`;
  const t = hush.timing;
  return `<div class="hush" id="hushBox">
    <div class="hush-step"><span class="hush-n">1</span><b>What you're paying with</b></div>
    <div class="hush-grid two">
      <label class="field"><span class="lbl">Coin</span><select id="hPay">${HUSH_PAY.map(([c, n, l]) => `<option value="${c}|${n}"${pay === c + '|' + n ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="field"><span class="lbl">Total amount</span><div class="with"><input id="hAmt" class="amount" inputmode="decimal" placeholder="0" autocomplete="off" value="${esc(hush.amt)}"><span class="unit">${esc(unit)}</span></div></label>
    </div>

    <div class="hush-step"><span class="hush-n">2</span><b>Wallets that get SOL</b><span class="grow"></span><span class="dim">${P.size} of ${st.wallets.length}</span>
      <button class="btn sm ghost" id="hAll">All</button><button class="btn sm ghost" id="hNone">None</button></div>
    <div class="hush-wallets">${st.wallets.map(w => `<label class="hush-w${P.has(w.address) ? ' on' : ''}"><input type="checkbox" data-hw="${w.address}" ${P.has(w.address) ? 'checked' : ''}>${avatar(w, 'sm')}<span class="trunc">${esc(w.name)}</span></label>`).join('')}</div>
    <div class="hush-opt"><span class="lbl">Split</span>${seg('hSplit', hush.split, [['even', 'Even'], ['random', 'Random amounts']])}</div>

    <div class="hush-step"><span class="hush-n">3</span><b>When each wallet gets it</b></div>
    ${seg('hTiming', t, [['now', 'All at once'], ['same', 'After a delay'], ['step', 'One by one'], ['random', 'Random times']])}
    ${t === 'now' ? '' : `<div class="hush-delay">${t === 'same' ? `Wait ${num('hD1', hush.d1, 'min')} then send to every wallet`
      : t === 'step' ? `First after ${num('hD1', hush.d1, 'min')} then one every ${num('hD2', hush.d2, 'min')}`
      : `Each wallet at a random time between ${num('hD1', hush.d1, 'min')} and ${num('hD2', hush.d2, 'min')}`}</div>`}
    <label class="check" style="margin-top:var(--s3)"><input type="checkbox" id="hMix" ${hush.mix ? 'checked' : ''}> Route each wallet through a different exchange (harder to link the wallets)</label>

    <div class="hush-step"><span class="hush-n">4</span><b>Check and go</b></div>
    <div id="hPrev"></div>
    ${hush.err ? `<div class="note bad">${esc(hush.err)}</div>` : ''}
    <div class="actions"><button class="btn primary" id="hCreate" disabled>Get deposit address</button>${P.size === 1 ? `<button class="btn" id="hGo">Open on husher.io ${I.ext}</button>` : ''}</div>
    <div id="hBody"></div>
  </div>`;
}
function hushPaintBody() {
  const b = $('#hBody'); if (!b) return;
  const orders = hushOrders(), cur = orders.find(o => o.id === hush.open);
  b.innerHTML = `${cur ? hushOrderHtml(cur) : ''}
    ${orders.filter(o => o !== cur).length ? `<h3 class="sec" style="margin-top:var(--s4)">Husher orders</h3><div class="hush-list">${orders.filter(o => o !== cur).slice(0, 10).map(hushOrderHtml).join('')}</div>` : ''}`;
  b.querySelectorAll('[data-hcopy]').forEach(x => x.onclick = () => copy(x.dataset.hcopy, 'Copied'));
  b.querySelectorAll('[data-hopen]').forEach(x => x.onclick = () => { hush.open = x.dataset.hopen; hushPaintBody(); hushRefresh(); });
  b.querySelectorAll('[data-hnow]').forEach(x => x.onclick = async () => {
    const id = x.dataset.hnow; hush.sending[id] = true; hushPaintBody();
    try { await hushCall('sendnow', { id }, null, 'POST'); toast('Sending now'); } catch (e) { toast(e.message); }
    delete hush.sending[id]; await hushRefresh(); hushPaintBody();
  });
  on('[data-hclose]', 'click', () => { hush.open = null; hushPaintBody(); });
}
function hushPaintForm() {
  const box = $('#hushBox'); if (!box) return;
  withKeep(box.parentNode, () => { box.outerHTML = hushHtml(); wireHush(true); });
}
function wireHush(again) {
  const segOn = (id, key, store_) => $$(`#${id} [data-v]`).forEach(x => x.onclick = () => { hush[key] = x.dataset.v; store.set(store_, hush[key]); hushPaintForm(); });
  on('#hPay', 'change', () => { store.set('hushPay', $('#hPay').value); hushPaintForm(); });
  on('#hAmt', 'input', (e) => { e.target.value = e.target.value.replace(/[^0-9.,]/g, ''); hush.amt = e.target.value; hushQuote(); });
  $$('[data-hw]').forEach(x => x.onchange = () => { x.checked ? hushPicked().add(x.dataset.hw) : hushPicked().delete(x.dataset.hw); hushSavePicked(); hushPaintForm(); });
  on('#hAll', 'click', () => { hush.picked = new Set(st.wallets.map(w => w.address)); hushSavePicked(); hushPaintForm(); });
  on('#hNone', 'click', () => { hush.picked = new Set(); hushSavePicked(); hushPaintForm(); });
  segOn('hSplit', 'split', 'hushSplit'); segOn('hTiming', 'timing', 'hushTiming');
  for (const [id, k] of [['hD1', 'd1'], ['hD2', 'd2']]) on('#' + id, 'input', (e) => { e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 4); hush[k] = e.target.value; store.set(id === 'hD1' ? 'hushD1' : 'hushD2', e.target.value); hushPaintPreview(); hushQuote(); });
  on('#hMix', 'change', (e) => { hush.mix = e.target.checked; store.set('hushMix', hush.mix); hushPaintForm(); });
  on('#hCreate', 'click', hushCreate);
  on('#hGo', 'click', () => { const { pay, amt } = hushVals(); window.open(hushUrl(pay, amt, [...hushPicked()][0]), '_blank', 'noopener'); });
  hushPaintPreview(); hushQuote(); hushPaintBody();
  if (!again && hushOrders().some(o => !HUSH_DONE.includes(hk(o.status)))) { hushRefresh(); hushPoll(); }
}

// ---------------- sheet: receive ----------------
function sheetReceive(b) {
  const w = selectedWallet();
  b.innerHTML = sheetHead('Receive') + `
    <div class="recv">
      <div class="recv-who">${avatar(w, 'sm')}<b>${esc(w.name)}</b></div>
      <div class="qr">${qrSvg(w.address)}</div>
      <div class="mono addr">${esc(w.address)}</div>
      <p class="hint center" style="margin:0">Send SOL or any Solana token to this address.${st.wallets.length > 1 ? ' To receive into another wallet, switch wallets at the top first.' : ''}</p>
    </div>
    <div class="actions"><button class="btn primary" id="sCopy">${I.copy} Copy address</button><a class="btn" href="https://solscan.io/account/${w.address}" target="_blank" rel="noopener">Solscan ${I.ext}</a></div>
    <button class="hush-row" id="toFund" style="margin-top:var(--s3)">${I.fund}<span class="grow"><b>Fund with Husher</b><span class="d">Pay with another coin, get SOL here</span></span>${I.right}</button>`;
  wireHead();
  on('#sCopy', 'click', () => copy(w.address, 'Address copied'));
  on('#toFund', 'click', () => { closeSheet(); go({ tab: 'fund' }); });
}

// ---------------- sheet: token detail ----------------
function sheetToken(b) {
  const all = isAll(), w = selectedWallet();
  if (sheet.mint === 'SOL') {
    const x = portReady() ? (all ? { sol: port.totals.sol, usd: port.wallets.reduce((a, r) => a + (r.solUsd || 0), 0) } : (r => r ? { sol: r.sol, usd: r.solUsd } : null)(port.wallets.find(r => r.address === w.address))) : null;
    b.innerHTML = sheetHead('Solana') + `
      <div class="tok-hero"><span class="ico sol lg">◎</span><div class="big num">${x?.usd != null ? fmtUsd(x.usd) : '—'}</div><div class="sub num">${x ? fmtNum(x.sol, 4) : '0'} SOL${port?.solPrice ? ' · ' + fmtUsd(port.solPrice) : ''}</div></div>
      ${all ? `<h3 class="sec">By wallet</h3><div class="list">${port.wallets.map(r => `<div class="item">${avatar(walletOf(r.address), 'sm')}<div class="grow"><div class="name">${esc(nameOf(r.address))}</div></div><div class="right"><div class="v num">${fmtNum(r.sol, 4)} SOL</div><div class="sub num">${r.solUsd != null ? fmtUsd(r.solUsd) : ''}</div></div></div>`).join('')}</div>` : ''}
      <div class="actions"><button class="btn primary" id="sSend">${I.send} Send</button><button class="btn" id="sRecv">${I.receive} Receive</button></div>`;
    wireHead();
    on('#sSend', 'click', () => openSend('SOL'));
    on('#sRecv', 'click', () => openSheet('receive'));
    return;
  }
  const c = portReady() ? port.coins.find(x => x.mint === sheet.mint) : null;
  if (!c) { b.innerHTML = sheetHead(mintLabel(sheet.mint)) + '<div class="empty"><b>Not in your wallets</b>None of your wallets hold this coin right now.</div>'; wireHead(); return; }
  const mine = c.holders.find(h => h.address === st.selected);
  const amt = all ? c.totalUi : mine?.ui || 0, usd = all ? (c.exitUsd ?? c.totalUsd) : mine?.usd, p = all ? (c.hasPnl ? (c.exitPnlUsd ?? c.pnlUsd) : null) : mine?.pnlUsd;
  const missing = st.wallets.filter(x => !c.holders.some(h => h.address === x.address));
  b.innerHTML = sheetHead(coinLabel(c)) + `
    <div class="tok-hero">${coinIco(c, 'lg')}<div class="big num">${usd ? fmtUsd(usd) : '—'}</div><div class="sub num">${fmtNum(amt)} ${esc(c.symbol || 'tokens')}${c.price != null ? ' · ' + fmtPrice(c.price) : ''}</div>${p != null ? `<span class="pill ${tone(p)} num">${signed(p)} PnL</span>` : ''}</div>
    ${all ? `<h3 class="sec">Held by ${c.holders.length} of ${st.wallets.length} wallets</h3>
      <div class="list">${c.holders.map(h => `<div class="item">${avatar(walletOf(h.address), 'sm')}<div class="grow"><div class="name">${esc(nameOf(h.address))}</div><div class="sub num">${fmtNum(h.ui)}</div></div><div class="right"><div class="v num">${h.usd != null ? fmtUsd(h.usd) : ''}</div><div class="sub num ${h.pnlUsd != null ? tone(h.pnlUsd) : ''}">${h.pnlUsd != null ? signed(h.pnlUsd) : ''}</div></div></div>`).join('')}</div>
      ${missing.length ? `<p class="hint">Not held by: ${missing.map(x => esc(x.name)).join(', ')}</p>` : ''}` : ''}
    <div class="actions">
      ${all ? '<button class="btn primary" id="sBB">Bundle buy</button><button class="btn" id="sBS">Bundle sell</button>'
        : `<button class="btn primary" id="sBuy">Buy</button><button class="btn" id="sSell" ${mine ? '' : 'disabled'}>Sell</button>`}
      <button class="btn" id="sSend" ${mine ? '' : 'disabled'} title="${mine ? '' : `${esc(w.name)} doesn't hold this`}">Send</button>
      ${st.wallets.length > 1 ? `<button class="btn" id="sSweep">${I.sweep} Sweep</button>` : ''}
    </div>
    <div class="links"><a href="https://pump.fun/coin/${c.mint}" target="_blank" rel="noopener">pump.fun ${I.ext}</a><a href="https://solscan.io/token/${c.mint}" target="_blank" rel="noopener">Solscan ${I.ext}</a><button class="link" id="sCa">${I.copy} Copy CA</button></div>`;
  wireHead();
  const toBundle = (side) => { trade.side = side; trade.mint = c.mint; trade.stage = 'form'; trade.toks = null; trade.picked = null; bundle.action = side; go({ tab: side === 'sell' ? 'bsell' : 'bbuy' }); };
  on('#sBB', 'click', () => toBundle('buy'));
  on('#sBS', 'click', () => toBundle('sell'));
  on('#sBuy', 'click', () => openSwap('buy', c.mint));
  on('#sSell', 'click', () => openSwap('sell', c.mint));
  on('#sSend', 'click', () => openSend(c.mint));
  on('#sCa', 'click', () => copy(c.mint, 'Coin address copied'));
  on('#sSweep', 'click', () => openSweep(c.mint));
}

// ---------------- sheet: send (one or many recipients) ----------------
function splitAsset(h) {
  if (split.asset === 'SOL') return { kind: 'SOL', label: 'SOL', decimals: 9, raw: BigInt(h.lamports) };
  const t = h.tokens.find(x => x.mint === split.asset);
  return t ? { kind: 'TOKEN', label: tokenLabel(t), decimals: t.decimals, raw: BigInt(t.raw), mint: t.mint, program: t.program, account: t.account } : null;
}
function splitCalc(h) {
  const asset = splitAsset(h);
  const recips = split.picked;
  const n = BigInt(recips.length);
  const out = { asset, n: recips.length, per: 0n, total: 0n, error: '', warn: '' };
  if (!asset) { out.error = 'Pick what to send'; return out; }
  if (!recips.length) { out.error = 'Pick at least one wallet to send to'; return out; }
  if (!split.amount) return out;
  let amt;
  try { amt = toRaw(split.amount, asset.decimals); } catch (e) { out.error = e.message; return out; }
  if (split.mode === 'total') { out.per = amt / n; out.total = out.per * n; } else { out.per = amt; out.total = amt * n; }
  if (out.per === 0n) { out.error = 'Too small to split that many ways'; return out; }
  const txs = BigInt(Math.ceil(recips.length / (asset.kind === 'SOL' ? 15 : 6)));
  const feeLamports = txs * 5000n + txs * 250000n * BigInt(st.settings.priorityMicroLamports || 0) / 1_000_000n;
  const rent = asset.kind === 'SOL' ? 0n : ATA_RENT_LAMPORTS * n;
  out.feeSol = fromRaw(feeLamports, 9); out.rentSol = fromRaw(rent, 9);
  const solNeeded = feeLamports + rent + (asset.kind === 'SOL' ? out.total : 0n);
  if (out.total > asset.raw) out.error = `Not enough ${asset.label} (you have ${fmtNum(fromRaw(asset.raw, asset.decimals))})`;
  else if (solNeeded > BigInt(h.lamports)) out.error = `Not enough SOL for fees${rent ? ' and token accounts' : ''}`;
  else if (asset.kind === 'SOL' && BigInt(h.lamports) - solNeeded < 5_000_000n) out.warn = 'This leaves the wallet with under 0.005 SOL for fees.';
  return out;
}
function recipients(w) {
  const own = st.wallets.filter(x => x.address !== w.address).map(x => ({ address: x.address, label: x.name, kind: 'mine' }));
  const friends = st.friends.filter(f => f.address !== w.address && !own.some(o => o.address === f.address)).map(f => ({ address: f.address, label: f.label, kind: 'friend' }));
  const extra = split.extra.filter(e => e.address !== w.address && !own.some(o => o.address === e.address) && !friends.some(f => f.address === e.address)).map(e => ({ ...e, kind: 'pasted' }));
  return [...own, ...friends, ...extra];
}
function openSend(asset = null) {
  if (split.busy) { openSheet('send'); return; }
  Object.assign(split, { asset, step: asset ? 'to' : 'what', amount: '', results: null });
  if (split.picked === null) split.picked = [];
  delete holdings[st.selected];
  openSheet('send');
}

function sheetSend(b) {
  const w = selectedWallet();
  const h = holdings[w.address];
  if (!h || h.loading) { if (!h) loadHoldings(w.address); b.innerHTML = sheetHead('Send') + fromChip(w) + '<div class="sk row"></div><div class="sk row"></div><div class="sk row"></div>'; wireHead(); return; }
  if (h.error) { b.innerHTML = sheetHead('Send') + `<div class="note bad"><b>Couldn't load balances.</b> ${esc(h.error)}<div class="actions end"><button class="btn sm" id="sRl">Try again</button></div></div>`; wireHead(); on('#sRl', 'click', () => loadHoldings(w.address, true)); return; }
  if (split.asset && split.step !== 'result' && !splitAsset(h)) { split.asset = null; split.step = 'what'; }
  const everyone = recipients(w);
  split.picked = split.picked.filter(a => everyone.some(e => e.address === a));

  if (split.step === 'what') {
    const rows = [{ key: 'SOL', label: 'Solana', ui: h.sol, usd: h.solUsd, icon: solIco }, ...h.tokens.map(t => ({ key: t.mint, label: tokenLabel(t), ui: t.ui, usd: t.usd, icon: coinIco({ ...t, symbol: t.symbol || meta[t.mint]?.symbol, name: t.name || meta[t.mint]?.name, icon: meta[t.mint]?.icon }) }))];
    b.innerHTML = sheetHead('Send') + fromChip(w) + `<h3 class="sec" style="margin-top:0">What do you want to send?</h3>
      <div class="list">${rows.map(r => `<button class="row-btn" data-asset="${esc(r.key)}">${r.icon}<span class="grow"><span class="name">${esc(r.label)}</span><span class="sub num">${fmtNum(r.ui)} available</span></span><span class="right"><span class="v num">${r.usd ? fmtUsd(r.usd) : ''}</span></span><span class="chev">${I.right}</span></button>`).join('')}</div>`;
    wireHead();
    S$('[data-asset]').forEach(el => el.onclick = () => { split.asset = el.dataset.asset; split.amount = ''; split.step = 'to'; renderSheet(); });
    return;
  }

  if (split.step === 'to') {
    b.innerHTML = sheetHead('Send to', true) + fromChip(w) + `
      <div class="row"><span class="muted small">${plural(split.picked.length, 'wallet')} picked</span><span class="inline"><button class="link muted" id="sAll">All</button><span class="muted">·</span><button class="link muted" id="sNone">None</button></span></div>
      <div class="list" style="margin-top:8px">${everyone.length ? everyone.map(e => { const on = split.picked.includes(e.address); return `
        <label class="item ${on ? 'selected' : ''}"><input type="checkbox" data-rcpt="${e.address}" ${on ? 'checked' : ''}>${avatarFor(e.address, e.label, 'sm')}<span class="grow"><span class="name">${esc(e.label)}</span><span class="sub mono">${short(e.address)}</span></span><span class="badge ${e.kind === 'mine' ? 'on' : ''}">${e.kind}</span></label>`; }).join('')
        : '<div class="empty"><b>Nobody saved yet</b>Paste an address below, or save friends in Settings.</div>'}</div>
      <label class="field"><span class="lbl">Or paste an address</span><div class="with"><input id="sPaste" class="mono" placeholder="Solana address" spellcheck="false" autocomplete="off"><button class="btn sm" id="sPasteAdd">Add</button></div></label>
      <p class="err" id="sPErr"></p>
      <p class="hint">Save friends' addresses in Settings so they show up here every time.</p>
      <div class="actions"><button class="btn primary" id="sNext" ${split.picked.length ? '' : 'disabled'}>Next${split.picked.length ? ` · ${plural(split.picked.length, 'wallet')}` : ''}</button></div>`;
    wireHead(() => { split.step = 'what'; renderSheet(); });
    S$('[data-rcpt]').forEach(cb => cb.onchange = () => { const a = cb.dataset.rcpt; split.picked = cb.checked ? [...new Set([...split.picked, a])] : split.picked.filter(x => x !== a); renderSheet(); });
    on('#sAll', 'click', () => { split.picked = everyone.map(e => e.address); renderSheet(); });
    on('#sNone', 'click', () => { split.picked = []; renderSheet(); });
    const paste = () => {
      const a = $('#sPaste').value.trim();
      if (!isAddress(a)) return $('#sPErr').textContent = "That isn't a valid Solana address";
      if (a === w.address) return $('#sPErr').textContent = "That's the wallet you're sending from";
      if (!everyone.some(e => e.address === a)) split.extra.push({ address: a, label: short(a) });
      split.picked = [...new Set([...split.picked, a])];
      renderSheet();
    };
    on('#sPasteAdd', 'click', paste); enterTo('#sPaste', paste);
    on('#sNext', 'click', () => { split.step = 'amount'; renderSheet(); });
    return;
  }

  const c = splitCalc(h);
  if (split.step === 'amount') {
    b.innerHTML = sheetHead(`Send ${c.asset.label}`, true) + fromChip(w) + `
      <div class="seg" style="margin-top:0"><button data-smode="total" class="${split.mode === 'total' ? 'active' : ''}">Total to split</button><button data-smode="each" class="${split.mode === 'each' ? 'active' : ''}">Each wallet gets</button></div>
      <div class="field"><div class="with"><input id="sAmt" class="amount" inputmode="decimal" placeholder="0" value="${esc(split.amount)}" autocomplete="off" aria-label="Amount"><span class="unit">${esc(c.asset.label)}</span></div></div>
      <div class="row" style="margin-top:8px"><span class="muted small num">Available: ${fmtNum(fromRaw(c.asset.raw, c.asset.decimals))} ${esc(c.asset.label)}</span><button class="link" id="sMax">Max</button></div>
      ${c.per > 0n && !c.error ? `<div class="summary"><div class="kv"><span class="k">Each wallet gets</span><span class="v num">${fmtNum(fromRaw(c.per, c.asset.decimals), 6)} ${esc(c.asset.label)}</span></div><div class="kv"><span class="k">Total</span><span class="v num">${fmtNum(fromRaw(c.total, c.asset.decimals), 6)} ${esc(c.asset.label)} · ${plural(c.n, 'wallet')}</span></div></div>` : ''}
      ${c.warn ? `<div class="note warn">${esc(c.warn)}</div>` : ''}
      <p class="err">${esc(split.amount ? c.error : '')}</p>
      <div class="actions"><button class="btn primary" id="sReview" ${c.error || !(c.per > 0n) ? 'disabled' : ''}>Review</button></div>`;
    wireHead(() => { split.step = 'to'; renderSheet(); });
    S$('[data-smode]').forEach(x => x.onclick = () => { split.mode = x.dataset.smode; renderSheet(); });
    on('#sAmt', 'input', (e) => { split.amount = e.target.value.trim(); renderSheet(); });
    on('#sMax', 'click', () => {
      let raw = c.asset.raw;
      if (c.asset.kind === 'SOL') raw = raw > 10_000_000n ? raw - 10_000_000n : 0n;
      if (split.mode === 'each' && split.picked.length) raw = raw / BigInt(split.picked.length);
      split.amount = fromRaw(raw, c.asset.decimals); renderSheet();
    });
    enterTo('#sAmt', () => $('#sReview')?.click());
    on('#sReview', 'click', () => { split.step = 'review'; renderSheet(); });
    return;
  }

  if (split.step === 'review') {
    if (c.error || !(c.per > 0n)) { split.step = 'amount'; return renderSheet(); }
    b.innerHTML = sheetHead('Review', true) + `
      <div class="summary">
        <div class="kv"><span class="k">From</span><span class="v">${esc(w.name)}</span></div>
        <div class="kv"><span class="k">Each wallet gets</span><span class="v num">${fmtNum(fromRaw(c.per, c.asset.decimals), 6)} ${esc(c.asset.label)}</span></div>
        <div class="kv"><span class="k">Wallets</span><span class="v">${c.n}</span></div>
        <div class="kv"><span class="k">Total</span><span class="v num">${fmtNum(fromRaw(c.total, c.asset.decimals), 6)} ${esc(c.asset.label)}</span></div>
        <div class="kv"><span class="k">Network fees</span><span class="v num">~${c.feeSol} SOL</span></div>
        ${c.asset.kind === 'TOKEN' ? `<div class="kv"><span class="k">Token accounts</span><span class="v num">up to ${c.rentSol} SOL</span></div>` : ''}
      </div>
      <div class="list">${split.picked.map(a => `<div class="item">${avatarFor(a, nameOf(a), 'sm')}<div class="grow"><div class="name">${esc(nameOf(a))}</div><div class="sub mono">${short(a)}</div></div></div>`).join('')}</div>
      ${c.asset.kind === 'TOKEN' ? '<p class="hint">Wallets that never held this coin get a token account opened (~0.002 SOL each, paid by you).</p>' : ''}
      <p class="err" id="sErr"></p>
      <div class="actions"><button class="btn primary" id="sSend" ${split.busy ? 'disabled' : ''}>${split.busy ? 'Sending…' : `Send to ${plural(c.n, 'wallet')}`}</button></div>`;
    wireHead(() => { if (!split.busy) { split.step = 'amount'; renderSheet(); } });
    on('#sSend', 'click', async () => {
      if (split.busy) return;
      split.busy = true; renderSheet();
      try {
        const asset = c.asset.kind === 'SOL' ? { kind: 'SOL' } : { kind: 'TOKEN', mint: c.asset.mint, program: c.asset.program, account: c.asset.account, decimals: c.asset.decimals };
        split.results = { ...(await send({ type: 'distribute', from: w.address, asset, recipients: split.picked, perRecipient: c.per.toString(), label: c.asset.label })), label: c.asset.label, per: fromRaw(c.per, c.asset.decimals) };
      } catch (e) { split.results = { results: [{ ok: false, error: e.message, recipients: split.picked }], notSent: split.picked, label: c.asset.label, unsure: true }; }
      split.busy = false; split.step = 'result';
      loadHoldings(w.address, true); port = null;
      renderSheet();
    });
    return;
  }

  // result
  const r = split.results;
  const okCount = r.results.filter(x => x.ok).reduce((a, x) => a + x.recipients.length, 0);
  b.innerHTML = sheetHead(r.notSent?.length ? 'Partly sent' : 'Sent') + `
    <div class="tok-hero">${statusDot(r.notSent?.length ? 'failed' : 'posted')}<div class="dim" style="margin-top:6px">${plural(okCount, 'wallet')} received ${esc(fmtNum(r.per || 0, 6))} ${esc(r.label)}.</div></div>
    <div class="list" style="margin-top:8px">${r.results.map((x, i) => `<div class="item">${statusDot(x.ok ? 'posted' : 'failed')}<div class="grow">
      <div class="name">Batch ${i + 1} · ${plural(x.recipients.length, 'wallet')}</div>
      ${x.ok ? `<div class="sub">${x.recipients.map(a => esc(nameOf(a))).join(', ')}</div>` : `<div class="sub" style="color:var(--loss)">${esc(x.error)}</div>`}</div>
      ${x.ok ? `<a class="btn icon ghost" title="View on Solscan" target="_blank" rel="noopener" href="https://solscan.io/tx/${esc(x.signature)}">${I.ext}</a>` : ''}</div>`).join('')}</div>
    ${r.unsure ? `<div class="note warn">Truth couldn't confirm what happened. Some of it may have gone through. Check ${esc(nameOf(w.address))} on Solscan before sending again.</div>`
      : r.notSent?.length ? `<div class="note warn">Not sent to: ${r.notSent.map(a => esc(nameOf(a))).join(', ')}. Check Solscan first so nobody gets paid twice.</div>` : ''}
    <div class="actions">${r.unsure ? `<a class="btn" href="https://solscan.io/account/${w.address}" target="_blank" rel="noopener">Solscan ${I.ext}</a>` : ''}${!r.unsure && r.notSent?.length ? `<button class="btn" id="sRest">Send to the rest</button>` : ''}<button class="btn primary" id="sDone">Done</button></div>`;
  wireHead();
  on('#sRest', 'click', () => { split.picked = r.notSent; split.mode = 'each'; split.amount = String(r.per); split.step = 'amount'; split.results = null; renderSheet(); });
  on('#sDone', 'click', () => { split.amount = ''; split.results = null; closeSheet(); resetData(); render(); });
}

// ---------------- sheet: sweep (consolidate SOL or any coin from many wallets into one) ----------------
const sw = { step: 'pick', to: null, toPaste: '', picked: null, close: true, plan: null, planErr: '', busy: false, results: null, asset: 'SOL', pct: 100 };
const lam = (x) => BigInt(x || 0);
const solOf = (x) => fmtNum(fromRaw(lam(x), 9), 6);
function openSweep(asset) {
  if (sw.busy) { openSheet('sweep'); return; }
  Object.assign(sw, { step: 'pick', toPaste: '', picked: null, plan: null, planErr: '', results: null, asset: asset || sw.asset || 'SOL' });
  if (!sw.to || !(walletOf(sw.to) || isAddress(sw.to))) sw.to = (!isAll() && st.selected) || st.wallets[0]?.address;
  openSheet('sweep');
  loadSweepPlan();
}
async function loadSweepPlan() {
  sw.plan = null; sw.planErr = ''; renderSheet();
  try {
    sw.plan = await send({ type: 'sweepPlan', addresses: st.wallets.map(w => w.address) });
    for (const [m, v] of Object.entries(sw.plan.meta || {})) if (v.symbol || v.name) meta[m] = { ...(meta[m] || {}), ...Object.fromEntries(Object.entries(v).filter(([, x]) => x)) };
    if (sw.asset !== 'SOL' && !sw.plan.wallets.some(w => w.toks.some(t => t.mint === sw.asset))) sw.asset = 'SOL';
  } catch (e) { sw.planErr = e.message; }
  renderSheet();
}
// Coins held across the group, biggest holder count first.
function sweepAssets() {
  const by = new Map();
  for (const w of sw.plan.wallets) for (const t of w.toks) {
    const a = by.get(t.mint) || { mint: t.mint, decimals: t.decimals, raw: 0n, wallets: new Set() };
    a.raw += lam(t.raw); a.wallets.add(w.address); by.set(t.mint, a);
  }
  return [...by.values()].sort((x, y) => y.wallets.size - x.wallets.size);
}
const pctOf = (raw) => sw.pct === 100 ? lam(raw) : lam(raw) * BigInt(sw.pct) / 100n;
function sweepCalc() {
  const coin = sw.asset !== 'SOL';
  const dec = coin ? (sweepAssets().find(a => a.mint === sw.asset)?.decimals ?? 0) : 9;
  const label = coin ? mintLabel(sw.asset) : 'SOL';
  const rows = sw.plan.wallets.filter(r => r.address !== sw.to).map(r => {
    const have = coin ? r.toks.filter(t => t.mint === sw.asset).reduce((x, t) => x + lam(t.raw), 0n) : lam(r.lamports);
    return { ...r, have };
  });
  if (sw.picked === null) sw.picked = new Set(rows.filter(r => r.have > 0n || (!coin && r.empty.length)).map(r => r.address));
  const picked = rows.filter(r => sw.picked.has(r.address));
  let amount = picked.reduce((x, r) => x + pctOf(r.have), 0n);
  const canClose = coin ? sw.pct === 100 : true;
  const closes = sw.close && canClose ? picked.reduce((n, r) => n + (coin ? (r.have > 0n ? r.toks.filter(t => t.mint === sw.asset).length : 0) : Math.min(r.empty.length, 12)), 0) : 0;
  const rent = coin ? 2_039_280n * BigInt(closes) : sw.close ? picked.reduce((x, r) => x + r.empty.slice(0, 12).reduce((y, e) => y + lam(e.lamports), 0n), 0n) : 0n;
  const prio = BigInt(Math.max(0, Number(st.settings.priorityMicroLamports) || 0));
  const fee = BigInt(picked.length) * 10000n + (prio * BigInt((coin ? 12000 : 2000) * picked.length + 6000 * closes + 35000)) / 1_000_000n + (coin ? 2_039_280n : 0n);
  if (!coin && sw.pct !== 100) { // wallets that aren't emptied keep enough SOL to stay open
    amount = picked.reduce((x, r) => { let a = pctOf(r.have); if (r.have - a < 890_880n) a = r.have > 890_880n ? r.have - 890_880n : 0n; return x + a; }, 0n);
  }
  return { coin, dec, label, rows, picked, amount, closes, rent, canClose, fee, solIn: coin ? rent : (amount + rent > fee ? amount + rent - fee : 0n) };
}
const amtOf = (raw, dec) => fmtNum(fromRaw(lam(raw), dec), dec > 6 ? 6 : dec);
function sheetSweep(b) {
  const toName = sw.to ? (walletOf(sw.to)?.name || short(sw.to)) : '';
  if (sw.step === 'result' && sw.results) {
    const r = sw.results;
    const label = r.mint === 'SOL' ? 'SOL' : mintLabel(r.mint);
    const bad = r.results.filter(x => !x.ok);
    const head = r.mint === 'SOL' ? `${solOf(lam(r.amount) + lam(r.rent))} SOL` : `${amtOf(r.amount, r.decimals)} ${esc(label)}`;
    b.innerHTML = sheetHead(bad.length ? 'Partly swept' : 'Swept') + `
      <div class="tok-hero">${statusDot(bad.length ? 'failed' : 'posted')}<div class="hero-usd num" style="font-size:26px;margin-top:6px">${head}</div>
        <div class="dim">moved into ${esc(toName)} from ${plural(r.wallets, 'wallet')}${r.pct !== 100 ? ` (${r.pct}% of each)` : ''}${r.closed ? ` · ${plural(r.closed, 'token account')} closed (+${solOf(r.rent)} SOL rent)` : ''}</div></div>
      <div class="list" style="margin-top:8px">${r.results.map((x, i) => `<div class="item">${statusDot(x.ok ? 'posted' : 'failed')}<div class="grow">
        <div class="name">Batch ${i + 1} · ${plural(x.addresses.length, 'wallet')}${x.ok ? ` · ${r.mint === 'SOL' ? solOf(x.amount) + ' SOL' : amtOf(x.amount, r.decimals) + ' ' + esc(label)}` : ''}</div>
        <div class="sub">${x.ok ? x.addresses.map(a => esc(nameOf(a))).join(', ') : `<span style="color:var(--loss)">${esc(x.error || 'Failed')}</span>`}${x.note ? `<br><span class="muted">${esc(x.note)}</span>` : ''}</div></div>
        ${x.signature ? `<a class="btn icon ghost" title="View on Solscan" target="_blank" rel="noopener" href="https://solscan.io/tx/${esc(x.signature)}">${I.ext}</a>` : ''}</div>`).join('')}</div>
      ${bad.length ? '<div class="note warn">Some batches didn\'t confirm. Check them on Solscan before sweeping again. A new sweep only moves what is still in each wallet, so nothing is sent twice.</div>' : ''}
      <div class="actions"><button class="btn primary" id="swDone">Done</button></div>`;
    wireHead();
    on('#swDone', 'click', () => { sw.results = null; sw.step = 'pick'; closeSheet(); resetData(); render(); });
    return;
  }
  if (!sw.plan) {
    b.innerHTML = sheetHead('Sweep') + (sw.planErr
      ? `<div class="note bad"><b>Couldn't check balances.</b> ${esc(sw.planErr)}<div class="actions end"><button class="btn sm" id="swRl">Try again</button></div></div>`
      : `<p class="hint">Checking balances in ${plural(st.wallets.length, 'wallet')}…</p><div class="sk row"></div><div class="sk row"></div><div class="sk row"></div>`);
    wireHead(); on('#swRl', 'click', loadSweepPlan); return;
  }
  const c = sweepCalc();
  const destOwn = !!walletOf(sw.to);
  const amtTxt = c.coin ? `${amtOf(c.amount, c.dec)} ${esc(c.label)}` : `${solOf(c.amount)} SOL`;

  if (sw.step === 'review') {
    if (!c.picked.length) { sw.step = 'pick'; return renderSheet(); }
    b.innerHTML = sheetHead('Review sweep', true) + `
      <div class="summary">
        <div class="kv"><span class="k">To</span><span class="v">${esc(toName)}</span></div>
        <div class="kv"><span class="k">Address</span><span class="v mono xs" style="word-break:break-all">${esc(sw.to)}</span></div>
        <div class="kv"><span class="k">From</span><span class="v">${plural(c.picked.length, 'wallet')}</span></div>
        <div class="kv"><span class="k">Sending</span><span class="v num">${sw.pct}% of each · <b>${amtTxt}</b></span></div>
        ${c.closes ? `<div class="kv"><span class="k">Rent back</span><span class="v num">+${solOf(c.rent)} SOL · ${plural(c.closes, 'token account')} closed</span></div>` : ''}
        <div class="kv"><span class="k">Network fees</span><span class="v num">~${solOf(c.fee)} SOL${c.coin ? ' (incl. opening the coin account if needed)' : ''}</span></div>
      </div>
      <div class="note warn">This moves ${sw.pct === 100 ? 'everything' : sw.pct + '%'}${c.coin ? ` of ${esc(c.label)}` : ' of the SOL'} from ${plural(c.picked.length, 'wallet')} into ${esc(toName)} and can't be undone. ${destOwn ? '' : '<b>The destination is not one of your Truth wallets.</b> Double-check the address.'}${c.coin ? ' Fees are paid in SOL by ' + (destOwn ? 'the destination wallet (or the source with the most SOL).' : 'the source wallet with the most SOL.') : ''}</div>
      <p class="err" id="swErr"></p>
      <div class="actions"><button class="btn primary" id="swGo" ${sw.busy ? 'disabled' : ''}>${sw.busy ? 'Sweeping…' : `Sweep ${plural(c.picked.length, 'wallet')}`}</button></div>`;
    wireHead(() => { if (!sw.busy) { sw.step = 'pick'; renderSheet(); } });
    on('#swGo', 'click', async () => {
      if (sw.busy) return;
      sw.busy = true; renderSheet();
      try { sw.results = await send({ type: 'sweepRun', to: sw.to, addresses: c.picked.map(r => r.address), closeEmpty: sw.close, mint: sw.asset, pct: sw.pct }); sw.step = 'result'; }
      catch (e) { sw.busy = false; renderSheet(); const el = $('#swErr'); if (el) el.textContent = e.message; return; }
      sw.busy = false; renderSheet();
    });
    return;
  }

  // pick
  const assets = sweepAssets();
  const totalSol = sw.plan.wallets.filter(w => w.address !== sw.to).reduce((x, w) => x + lam(w.lamports), 0n);
  const emptyTotal = c.rows.reduce((n, r) => n + r.empty.length, 0);
  b.innerHTML = sheetHead('Sweep') + `
    <p class="hint" style="margin-top:0">Move SOL or a coin from many wallets into one, a few wallets per transaction.</p>
    <label class="field" style="margin-top:0"><span class="lbl">What to sweep</span><select id="swAsset">
      <option value="SOL" ${sw.asset === 'SOL' ? 'selected' : ''}>SOL · ${solOf(totalSol)} across wallets</option>
      ${assets.map(a => `<option value="${esc(a.mint)}" ${sw.asset === a.mint ? 'selected' : ''}>${esc(mintLabel(a.mint))} · ${amtOf(a.raw, a.decimals)} in ${plural(a.wallets.size, 'wallet')}</option>`).join('')}
    </select></label>
    <div class="field"><span class="lbl">How much of each wallet's ${esc(c.label)}</span>
      <div class="seg" style="margin-top:6px">${[25, 50, 75, 100].map(p => `<button data-pct="${p}" class="${sw.pct === p ? 'active' : ''}">${p}%</button>`).join('')}</div>
      <div class="with" style="margin-top:8px"><input id="swPct" class="amount" inputmode="numeric" value="${sw.pct}" aria-label="Percentage" autocomplete="off"><span class="unit">%</span></div></div>
    <label class="field"><span class="lbl">Send to</span><select id="swTo">
      ${st.wallets.map(w => { const p = sw.plan.wallets.find(x => x.address === w.address); return `<option value="${w.address}" ${w.address === sw.to ? 'selected' : ''}>${esc(w.name)} · ${short(w.address)}${p ? ` · ${solOf(p.lamports)} SOL` : ''}</option>`; }).join('')}
      ${!destOwn && sw.to ? `<option value="${esc(sw.to)}" selected>Pasted · ${short(sw.to)}</option>` : ''}
    </select></label>
    <div style="display:flex;gap:8px;margin-top:6px"><input id="swPaste" class="mono" placeholder="Or paste another address" spellcheck="false" autocomplete="off" value="${esc(sw.toPaste)}"><button class="btn sm" id="swPasteUse">Use</button></div>
    <p class="err" id="swPErr"></p>
    <div class="row" style="margin-top:12px"><span class="muted small">${c.picked.length} of ${plural(c.rows.length, 'wallet')}</span><span class="inline"><button class="link muted" id="swAll">All</button><span class="muted">·</span><button class="link muted" id="swHolders">Holders</button><span class="muted">·</span><button class="link muted" id="swNone">None</button></span></div>
    <div class="list" style="margin-top:8px">${c.rows.map(r => { const on = sw.picked.has(r.address); return `
      <label class="item ${on ? 'selected' : ''}"><input type="checkbox" data-sw="${r.address}" ${on ? 'checked' : ''}>${avatarFor(r.address, nameOf(r.address), 'sm')}
        <span class="grow"><span class="name">${esc(nameOf(r.address))}</span><span class="sub mono">${short(r.address)}${!c.coin && r.empty.length ? ` · ${plural(r.empty.length, 'empty account')}` : ''}</span></span>
        <span class="right"><span class="v num">${c.coin ? amtOf(r.have, c.dec) : solOf(r.have)}</span><span class="sub">${on && sw.pct !== 100 && r.have > 0n ? `sends ${c.coin ? amtOf(pctOf(r.have), c.dec) : solOf(pctOf(r.have))}` : esc(c.label)}</span></span></label>`; }).join('')}</div>
    ${c.coin
      ? (c.canClose ? `<label class="check" style="margin-top:10px"><input type="checkbox" id="swClose" ${sw.close ? 'checked' : ''}> Close the emptied ${esc(c.label)} accounts (+~${solOf(2_039_280n * BigInt(c.picked.filter(r => r.have > 0n).length))} SOL rent back)</label>` : '')
      : (emptyTotal ? `<label class="check" style="margin-top:10px"><input type="checkbox" id="swClose" ${sw.close ? 'checked' : ''}> Also close empty token accounts (+${solOf(c.rows.filter(r => sw.picked.has(r.address)).reduce((x, r) => x + r.empty.slice(0, 12).reduce((y, e) => y + lam(e.lamports), 0n), 0n))} SOL rent back)</label>` : '')}
    <div class="summary" style="margin-top:10px"><div class="kv"><span class="k">${esc(toName)} receives</span><span class="v num"><b>~${c.coin ? amtTxt : solOf(c.solIn) + ' SOL'}</b></span></div>
      ${c.coin && c.closes ? `<div class="kv"><span class="k">Plus rent back</span><span class="v num">~${solOf(c.rent)} SOL</span></div>` : ''}</div>
    <div class="actions"><button class="btn primary" id="swNext" ${c.picked.length && c.amount > 0n ? '' : 'disabled'}>Review</button></div>`;
  wireHead();
  on('#swAsset', 'change', (e) => { sw.asset = e.target.value; sw.picked = null; renderSheet(); });
  S$('[data-pct]').forEach(x => x.onclick = () => { sw.pct = Number(x.dataset.pct); renderSheet(); });
  on('#swPct', 'change', (e) => { const n = Math.round(Number(e.target.value)); sw.pct = n >= 1 && n <= 100 ? n : sw.pct; renderSheet(); });
  enterTo('#swPct', () => $('#swPct').dispatchEvent(new Event('change')));
  on('#swTo', 'change', (e) => { sw.to = e.target.value; if (sw.picked) sw.picked.delete(sw.to); renderSheet(); });
  const usePaste = () => {
    const a = $('#swPaste').value.trim();
    if (!isAddress(a)) return $('#swPErr').textContent = "That isn't a valid Solana address";
    sw.to = a; sw.toPaste = ''; if (sw.picked) sw.picked.delete(a); renderSheet();
  };
  on('#swPasteUse', 'click', usePaste); enterTo('#swPaste', usePaste);
  on('#swPaste', 'input', (e) => { sw.toPaste = e.target.value; });
  S$('[data-sw]').forEach(cb => cb.onchange = () => { cb.checked ? sw.picked.add(cb.dataset.sw) : sw.picked.delete(cb.dataset.sw); renderSheet(); });
  on('#swAll', 'click', () => { sw.picked = new Set(c.rows.map(r => r.address)); renderSheet(); });
  on('#swHolders', 'click', () => { sw.picked = new Set(c.rows.filter(r => r.have > 0n).map(r => r.address)); renderSheet(); });
  on('#swNone', 'click', () => { sw.picked = new Set(); renderSheet(); });
  on('#swClose', 'change', (e) => { sw.close = e.target.checked; renderSheet(); });
  on('#swNext', 'click', () => { sw.step = 'review'; renderSheet(); });
}

// ---------------- buy/sell math (shared by Swap and Bundle) ----------------
const RESERVE = 12_000_000n;
function planBuy(have, mode, amount) {
  let spend = 0n, err = '';
  try {
    if (mode === 'pct') { const pct = Number(amount); spend = have > RESERVE && pct > 0 ? (have - RESERVE) * BigInt(Math.round(Math.min(pct, 100) * 100)) / 10000n : 0n; }
    else spend = amount ? toRaw(amount, 9) : 0n;
  } catch (e) { err = e.message; }
  if (!err && amount && spend + RESERVE > have) err = 'not enough SOL';
  if (!err && amount && spend < 1_000_000n) err = 'under 0.001 SOL';
  return { have, spend, err };
}
const routeLabel = () => ({ auto: 'Jupiter, then PumpPortal', jupiter: 'Jupiter', pumpportal: 'PumpPortal' }[st.settings.buyRoute] || st.settings.buyRoute);

// ---------------- coin detection (pump.fun tab) ----------------
async function activeTab() { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return t; }
async function pumpTab() { const t = await activeTab(); if (!t) throw new Error('This runs on a pump.fun tab, so it needs the Truth extension. The website handles buys, sells, sends and holdings.'); return t; }
const fillTemplate = (tpl, i) => tpl.replace(/\{name\}/g, i.name || '').replace(/\{ticker\}/g, i.ticker || '').replace(/\{ca\}/g, i.ca || '').replace(/\{link\}/g, i.link || '');
async function detectCoin() {
  callout.error = ''; callout.info = null;
  if (IS_WEB) {
    const ca = webCoin.get();
    if (!ca) { callout.error = NO_WEB_COIN; return; }
    const m = meta[ca] || {};
    callout.info = { ca, name: m.name || '', ticker: m.symbol || '', link: `https://pump.fun/coin/${ca}` };
    if (!callout.text) callout.text = fillTemplate(st.settings.template, callout.info);
    return;
  }
  const t = await activeTab();
  if (!t?.url || !/^https:\/\/([a-z0-9-]+\.)*pump\.fun\//.test(t.url)) { callout.error = 'Posting from pump.fun pages needs the Truth extension. On the website you can still buy, sell, send and track every wallet.'; return; }
  try {
    const r = await chrome.tabs.sendMessage(t.id, { type: 'coinInfo' });
    if (!r?.result?.ca) { callout.error = "This pump.fun page isn't a coin. Open a coin (pump.fun/coin/…) first."; return; }
    callout.info = r.result;
    if (!callout.text) callout.text = fillTemplate(st.settings.template, r.result);
    noteMeta();
  } catch { callout.error = 'Reload the pump.fun tab once so Truth can attach to it.'; }
}
const coinHeader = (i) => `<div class="card tight"><div class="row">${coinIco({ mint: i.ca, ...(meta[i.ca] || {}), name: i.name || meta[i.ca]?.name })}
  <div class="grow"><div class="name trunc">${esc(i.name || mintLabel(i.ca))}</div><div class="mono muted trunc">${esc(short(i.ca))}</div></div>
  ${i.ticker ? `<span class="badge on">$${esc(i.ticker)}</span>` : ''}</div></div>`;

// ---------------- sheet: swap (active wallet) ----------------
function openSwap(side = 'buy', mint = '') {
  if (swap.busy) { openSheet('swap'); return; }
  Object.assign(swap, { side, mint: mint || '', mode: 'sol', amount: '', sellPct: '', step: mint ? 'amount' : 'coin', bal: null, toks: null, toksMint: '', started: false });
  if (!swap.mint && callout.info?.ca) swap.mint = callout.info.ca;
  openSheet('swap');
  if (!callout.info && !callout.error) detectCoin().then(() => { if (!swap.mint && callout.info?.ca && swap.step === 'coin') swap.mint = callout.info.ca; renderSheet(); });
}
async function loadSwapBal() {
  swap.bal = 'loading';
  try { swap.bal = await send({ type: 'balances', addresses: [st.selected] }); } catch (e) { swap.bal = { error: e.message }; }
  renderSheet();
}
async function loadSwapToks() {
  const m = swap.mint; swap.toks = 'loading'; swap.toksMint = m;
  let r; try { r = await send({ type: 'tokenBalances', mint: m, addresses: [st.selected] }); } catch (e) { r = { error: e.message }; }
  if (swap.toksMint !== m || swap.mint !== m) return;
  swap.toks = r; renderSheet();
}
function sheetSwap(b) {
  const w = selectedWallet();
  const job = st.jobs?.buy;
  if (swap.busy && swap.step !== 'job') { b.innerHTML = sheetHead('Starting…') + '<div class="sk row"></div><p class="hint center">Starting the trade…</p>'; on('#sClose', 'click', closeSheet); return; }
  if (swap.step === 'job') {
    if (!job) { closeSheet(); return; }
    b.innerHTML = sheetHead(job.side === 'sell' ? 'Sell' : 'Buy') + jobHtml(job, 's');
    wireHead();
    on('#sdone', 'click', async () => { st = await send({ type: 'clearJob', kind: 'buy' }); closeSheet(); resetData(); render(); });
    pollWhileRunning();
    return;
  }
  if (job && !job.done) { b.innerHTML = sheetHead('Swap') + '<div class="note warn">A trade is still running. Wait for it to finish (see the Bundle tab), then swap.</div>'; wireHead(); return; }
  const mintOk = isAddress(swap.mint);
  const sell = swap.side === 'sell';

  if (swap.step === 'coin') {
    const held = portReady() ? port.coins.filter(c => c.holders.some(h => h.address === w.address)) : [];
    const m = meta[swap.mint] || {};
    b.innerHTML = sheetHead('Swap') + fromChip(w) + `
      <div class="seg accent" style="margin-top:0"><button data-sside="buy" class="${!sell ? 'active' : ''}">Buy</button><button data-sside="sell" class="${sell ? 'active' : ''}">Sell</button></div>
      <label class="field"><span class="lbl">Coin address (CA)</span><input id="sMint" class="mono ${swap.mint && !mintOk ? 'invalid' : ''}" placeholder="Paste a CA" value="${esc(swap.mint)}" spellcheck="false" autocomplete="off"></label>
      ${mintOk ? `<div class="coinline">${coinIco({ mint: swap.mint, ...m })}<b>${esc(mintLabel(swap.mint))}</b>${m.name && m.symbol ? `<span class="muted trunc">${esc(m.name)}</span>` : ''}</div>` : swap.mint ? '<p class="err">That isn\'t a valid Solana address</p>' : ''}
      ${callout.info?.ca && callout.info.ca !== swap.mint ? `<button class="row-btn" id="sUseOpen" style="margin-top:12px"><span class="grow"><span class="name">Use the coin open on pump.fun</span><span class="sub">${esc(callout.info.name || short(callout.info.ca))}</span></span><span class="chev">${I.right}</span></button>` : ''}
      ${sell && held.length ? `<h3 class="sec">${esc(w.name)}'s coins</h3><div class="list">${held.map(c => `<button class="row-btn ${c.mint === swap.mint ? 'selected' : ''}" data-smint="${c.mint}">${coinIco(c)}<span class="grow"><span class="name">${esc(coinLabel(c))}</span><span class="sub num">${fmtNum(c.holders.find(h => h.address === w.address).ui)}</span></span></button>`).join('')}</div>` : ''}
      <div class="actions"><button class="btn primary" id="sNext" ${mintOk ? '' : 'disabled'}>Next</button></div>`;
    wireHead();
    S$('[data-sside]').forEach(x => x.onclick = () => { swap.side = x.dataset.sside; renderSheet(); });
    on('#sMint', 'input', (e) => { swap.mint = e.target.value.trim(); swap.toks = null; renderSheet(); });
    on('#sUseOpen', 'click', () => { swap.mint = callout.info.ca; swap.toks = null; renderSheet(); });
    S$('[data-smint]').forEach(x => x.onclick = () => { swap.mint = x.dataset.smint; swap.toks = null; renderSheet(); });
    on('#sNext', 'click', () => { swap.step = 'amount'; swap.amount = ''; swap.sellPct = ''; renderSheet(); });
    return;
  }
  if (!mintOk) { swap.step = 'coin'; return renderSheet(); }

  let ok = false, summary = '';
  if (!sell) {
    if (swap.bal === null) loadSwapBal();
    const have = swap.bal && swap.bal !== 'loading' && !swap.bal.error ? BigInt(swap.bal[w.address] || 0) : null;
    const plan = have == null ? null : planBuy(have, swap.mode, swap.amount);
    ok = !!(plan && swap.amount && !plan.err && plan.spend > 0n);
    summary = ok ? `${fromRaw(plan.spend, 9)} SOL` : '';
    if (swap.step === 'amount') {
      const quick = swap.mode === 'pct' ? ['25', '50', '75', '100'] : ['0.05', '0.1', '0.25', '0.5'];
      b.innerHTML = sheetHead(`Buy ${mintLabel(swap.mint)}`, true) + fromChip(w) + `
        <div class="seg" style="margin-top:0"><button data-smode="sol" class="${swap.mode === 'sol' ? 'active' : ''}">SOL</button><button data-smode="pct" class="${swap.mode === 'pct' ? 'active' : ''}">% of balance</button></div>
        <div class="field"><div class="with"><input id="sAmt" class="amount" inputmode="decimal" placeholder="0" value="${esc(swap.amount)}" autocomplete="off" aria-label="Amount"><span class="unit">${swap.mode === 'pct' ? '%' : 'SOL'}</span></div></div>
        <div class="chips">${quick.map(x => `<button data-sq="${x}" class="${swap.amount === x ? 'active' : ''}">${x}${swap.mode === 'pct' ? '%' : ''}</button>`).join('')}</div>
        <p class="hint">Balance: ${have == null ? (swap.bal?.error ? "couldn't load" : '…') : fmtNum(fromRaw(have, 9), 4) + ' SOL'} · keeps ~0.012 SOL for fees</p>
        ${plan && swap.amount && plan.err ? `<p class="err">${esc(plan.err)}</p>` : ''}
        ${ok && swap.mode === 'pct' ? `<p class="dim small">Spends ${summary}</p>` : ''}
        <div class="actions"><button class="btn primary" id="sReview" ${ok ? '' : 'disabled'}>Review</button></div>`;
    }
  } else {
    if (swap.toks === null || swap.toksMint !== swap.mint) loadSwapToks();
    const t = swap.toks && swap.toks !== 'loading' && !swap.toks.error ? swap.toks[w.address] : null;
    const raw = t ? BigInt(t.raw) : 0n;
    const pct = Number(swap.sellPct), pctOk = pct > 0 && pct <= 100;
    const sellRaw = pctOk ? raw * BigInt(Math.round(pct * 100)) / 10000n : 0n;
    ok = sellRaw > 0n;
    summary = ok ? `${fmtNum(fromRaw(sellRaw, t.decimals))} tokens (${pct}%)` : '';
    if (swap.step === 'amount') {
      b.innerHTML = sheetHead(`Sell ${mintLabel(swap.mint)}`, true) + fromChip(w) + `
        <div class="field" style="margin-top:0"><span class="lbl">How much of the bag?</span><div class="with"><input id="sPct" class="amount" inputmode="decimal" placeholder="0" value="${esc(swap.sellPct)}" autocomplete="off" aria-label="Percent to sell"><span class="unit">%</span></div></div>
        <div class="chips">${['25', '50', '75', '100'].map(x => `<button data-sq="${x}" class="${swap.sellPct === x ? 'active' : ''}">${x}%</button>`).join('')}</div>
        <p class="hint">${swap.toks === 'loading' || swap.toks === null ? 'Checking balance…' : swap.toks?.error ? "Couldn't load the balance" : raw ? `You hold ${fmtNum(fromRaw(raw, t.decimals))}` : `${esc(w.name)} holds none of this coin`}</p>
        ${ok ? `<p class="dim small">Sells ${summary}</p>` : ''}
        <div class="actions"><button class="btn primary" id="sReview" ${ok ? '' : 'disabled'}>Review</button></div>`;
    }
  }
  if (swap.step === 'amount') {
    wireHead(() => { swap.step = 'coin'; renderSheet(); });
    S$('[data-smode]').forEach(x => x.onclick = () => { swap.mode = x.dataset.smode; swap.amount = ''; renderSheet(); });
    on('#sAmt', 'input', (e) => { swap.amount = e.target.value.trim(); renderSheet(); });
    on('#sPct', 'input', (e) => { swap.sellPct = e.target.value.trim(); renderSheet(); });
    S$('[data-sq]').forEach(x => x.onclick = () => { if (sell) swap.sellPct = x.dataset.sq; else swap.amount = x.dataset.sq; renderSheet(); });
    enterTo('#sAmt', () => $('#sReview')?.click()); enterTo('#sPct', () => $('#sReview')?.click());
    on('#sReview', 'click', () => { swap.step = 'review'; renderSheet(); });
    return;
  }
  // review
  if (!ok) { swap.step = 'amount'; return renderSheet(); }
  b.innerHTML = sheetHead(`Review ${sell ? 'sell' : 'buy'}`, true) + `
    <div class="tok-hero">${coinIco({ mint: swap.mint, ...(meta[swap.mint] || {}) }, 'lg')}<div class="big num">${esc(summary)}</div><div class="sub">${sell ? 'sell' : 'buy'} ${esc(mintLabel(swap.mint))}</div></div>
    <div class="summary">
      <div class="kv"><span class="k">Wallet</span><span class="v">${esc(w.name)}</span></div>
      <div class="kv"><span class="k">Coin</span><span class="v mono">${esc(short(swap.mint))}</span></div>
      <div class="kv"><span class="k">Slippage</span><span class="v">${esc(st.settings.slippagePct)}%</span></div>
      <div class="kv"><span class="k">Route</span><span class="v">${esc(routeLabel())}</span></div>
    </div>
    <p class="err" id="sErr"></p>
    <div class="actions"><button class="btn primary" id="sGo">${sell ? 'Sell' : 'Buy'} now</button></div>`;
  wireHead(() => { swap.step = 'amount'; renderSheet(); });
  on('#sGo', 'click', async () => {
    if (swap.busy) return;
    swap.busy = true; renderSheet();
    try {
      if (sell) await send({ type: 'sellRun', mint: swap.mint, addresses: [w.address], pct: Number(swap.sellPct) });
      else await send({ type: 'buyRun', mint: swap.mint, addresses: [w.address], mode: swap.mode, amount: swap.amount });
      swap.started = true; swap.step = 'job'; swap.busy = false;
      await refresh();
    } catch (e) { swap.busy = false; renderSheet(); const el = $('#sErr'); if (el) el.textContent = e.message; }
  });
}

// ---------------- sheet: add wallet ----------------
function openAdd(mode) { wal.mode = mode || wal.mode || 'new'; wal.report = null; wal.created = null; wal.busy = false; openSheet('add'); }
function sheetAdd(b) {
  const first = !(st.allCount ?? st.wallets.length) || onb === 'done';
  if (wal.created?.many) {
    const list = wal.created.many;
    const keysText = list.map(c => `${c.name}, ${c.secret}`).join('\n');
    b.innerHTML = sheetHead(`Back up ${list.length} keys`) + `
      <div class="note warn" style="margin-top:0"><b>Save these private keys now.</b> They're the only way to recover these wallets, and they won't be shown again. Copy all puts them in the same "name, key" format Import many reads.</div>
      <div class="list" style="margin-top:12px">${list.map(c => `<div class="item">${avatar(c, 'sm')}<div class="grow"><div class="name">${esc(c.name)}</div><div class="sub mono">${short(c.address)}</div></div></div>`).join('')}</div>
      <pre class="msg" id="newkey" style="max-height:120px">${esc(keysText)}</pre>
      <div class="actions"><button class="btn" id="copykey">${I.copy} Copy all keys</button><button class="btn" id="copyaddr">Copy addresses</button></div>
      <div class="actions" style="margin-top:8px"><button class="btn primary" id="savedit">I saved them</button></div>`;
    on('#sClose', 'click', closeSheet);
    on('#copykey', 'click', () => copy(keysText, `${list.length} private keys copied`));
    on('#copyaddr', 'click', () => copy(list.map(c => `${c.name}, ${c.address}`).join('\n'), 'Addresses copied'));
    on('#savedit', 'click', () => { wal.created = null; closeSheet(); render(); });
    return;
  }
  if (wal.created) {
    b.innerHTML = sheetHead('Back up your key') + `
      <div class="note warn" style="margin-top:0"><b>Save this private key now.</b> It's the only way to recover this wallet, and it won't be shown again.</div>
      <pre class="msg" id="newkey">${esc(wal.created.secret)}</pre>
      <p class="hint">Address <span class="mono">${short(wal.created.address)}</span>. Send SOL here to fund it.</p>
      <div class="actions"><button class="btn" id="copykey">${I.copy} Copy key</button><button class="btn" id="copyaddr">Copy address</button></div>
      <div class="actions" style="margin-top:8px"><button class="btn primary" id="savedit">I saved it</button></div>`;
    on('#sClose', 'click', closeSheet);
    on('#copykey', 'click', () => copy(wal.created.secret, 'Private key copied'));
    on('#copyaddr', 'click', () => copy(wal.created.address, 'Address copied'));
    on('#savedit', 'click', () => { wal.created = null; closeSheet(); render(); });
    return;
  }
  if (wal.report) {
    b.innerHTML = sheetHead('Import finished') + `
      <div class="note ${wal.report.skipped.length ? 'warn' : 'ok'}" style="margin-top:0">Added ${plural(wal.report.added.length, 'wallet')}.${wal.report.skipped.length ? '<br>Skipped ' + wal.report.skipped.map(x => `line ${x.line} (${esc(x.reason)})`).join(', ') + '.' : ''}</div>
      <div class="actions"><button class="btn primary" id="sRepDone">Done</button></div>`;
    wireHead();
    on('#sRepDone', 'click', () => { wal.report = null; closeSheet(); render(); });
    return;
  }
  b.innerHTML = sheetHead('Add wallet') + `
    <div class="seg" style="margin-top:0"><button data-add="new" class="${wal.mode === 'new' ? 'active' : ''}">Create new</button><button data-add="one" class="${wal.mode === 'one' ? 'active' : ''}">Import key</button><button data-add="many" class="${wal.mode === 'many' ? 'active' : ''}">Import many</button></div>
    ${wal.mode === 'one' ? `
      <label class="field"><span class="lbl">Name</span><input id="wname" placeholder="e.g. Jake" maxlength="40" autocomplete="off"></label>
      <label class="field"><span class="lbl">Private key</span><input id="wkey" type="password" placeholder="Base58 key from Phantom, or a [..] array" autocomplete="off" spellcheck="false"></label>`
    : wal.mode === 'many' ? `
      <label class="field"><span class="lbl">One wallet per line: <span class="mono">name, private key</span> (name optional)</span>
        <textarea id="wbulk" rows="5" class="mono" placeholder="Jake, 4xQ…&#10;Sam, 3fP…&#10;5kZ…" autocomplete="off" spellcheck="false"></textarea></label>`
    : `
      <div class="grid2">
        <label class="field"><span class="lbl">Name</span><input id="wname" placeholder="e.g. Burner" maxlength="30" autocomplete="off"></label>
        <label class="field"><span class="lbl">How many</span><input id="wcount" inputmode="numeric" value="1" maxlength="3" autocomplete="off"></label>
      </div>
      <p class="hint">Makes fresh Solana wallets inside Truth, up to 500 at a time. More than one get numbered (Burner 1, Burner 2…). You'll see the private keys once to back up.</p>`}
    <label class="field"><span class="lbl">Truth password</span><input id="wpw" type="password" autocomplete="current-password"></label>
    <p class="err" id="werr"></p>
    <div class="actions"><button class="btn primary" id="add" ${wal.busy ? 'disabled' : ''}>${wal.busy ? 'Working…' : wal.mode === 'one' ? 'Import wallet' : wal.mode === 'many' ? 'Import all' : 'Create wallets'}</button></div>
    <p class="hint">Only add wallets whose owners agreed. Keys are encrypted with your password and never leave this browser.</p>`;
  wireHead();
  S$('[data-add]').forEach(x => x.onclick = () => { wal.mode = x.dataset.add; renderSheet(); });
  const add = async () => {
    const pw = $('#wpw').value;
    if (!pw) { $('#werr').textContent = 'Enter your Truth password'; $('#wpw').focus(); return; }
    const vals = { name: $('#wname')?.value.trim() || '', key: $('#wkey')?.value.trim() || '', bulk: $('#wbulk')?.value || '', count: $('#wcount')?.value.trim() || '1' };
    const count = Number(vals.count);
    if (wal.mode === 'new' && !(Number.isInteger(count) && count >= 1 && count <= 500)) { $('#werr').textContent = 'How many must be a number from 1 to 500'; $('#wcount').focus(); return; }
    wal.busy = true; $('#add').disabled = true; $('#add').textContent = 'Working…';
    try {
      if (wal.mode === 'one') {
        if (!vals.key) throw new Error('Paste the private key');
        st = await send({ type: 'addWallet', name: vals.name, secret: vals.key, password: pw });
        wal.busy = false; if (first) onb = 'done';
        closeSheet(); toast('Wallet imported');
      } else if (wal.mode === 'many') {
        const entries = vals.bulk.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
          if (l.startsWith('[')) return { name: '', secret: l };
          const i = l.lastIndexOf(',');
          return i > 0 ? { name: l.slice(0, i).trim(), secret: l.slice(i + 1).trim() } : { name: '', secret: l };
        });
        if (!entries.length) throw new Error('Paste at least one key');
        const r = await send({ type: 'addWallets', entries, password: pw });
        wal.report = r.report; st = r; wal.busy = false;
        if (first && r.report.added.length) onb = 'done';
      } else if (count > 1) {
        const r = await send({ type: 'createWallets', count, prefix: vals.name, password: pw });
        wal.created = { many: r.createdMany }; st = r; wal.busy = false;
        if (first) onb = 'done';
      } else {
        const r = await send({ type: 'createWallet', name: vals.name, password: pw });
        wal.created = r.created; st = r; wal.busy = false;
        if (first) onb = 'done';
      }
      trade.picked = null; split.picked = null; resetData();
      render();
    } catch (e) {
      wal.busy = false; renderSheet();
      $('#werr').textContent = e.message;
      if ($('#wname')) $('#wname').value = vals.name;
      if ($('#wkey')) $('#wkey').value = vals.key;
      if ($('#wbulk')) $('#wbulk').value = vals.bulk;
      if ($('#wcount')) $('#wcount').value = vals.count;
    }
  };
  on('#add', 'click', add); enterTo('#wpw', add); enterTo('#wname', () => ($('#wkey') || $('#wpw')).focus()); enterTo('#wkey', () => $('#wpw').focus());
  setTimeout(() => ($('#wname') || $('#wbulk') || $('#wpw'))?.focus({ preventScroll: true }), 0);
}

const SHEETS = { sweep: sheetSweep, accounts: sheetAccounts, receive: sheetReceive, token: sheetToken, send: sheetSend, swap: sheetSwap, add: sheetAdd, tpl: (b) => sheetTpl(b) };

// ---------------- Bundle ----------------
async function loadBalances() {
  trade.bal = 'loading'; trade.balErr = '';
  try { trade.bal = await send({ type: 'balances', addresses: st.wallets.map(w => w.address) }); }
  catch (e) { trade.bal = null; trade.balErr = e.message; }
  render();
}
async function loadToks() {
  const m = trade.mint; trade.toks = 'loading'; trade.toksMint = m;
  let r; try { r = await send({ type: 'tokenBalances', mint: m, addresses: st.wallets.map(w => w.address) }); } catch (e) { r = { error: e.message }; }
  if (trade.toksMint !== m || trade.mint !== m) return;
  trade.toks = r; render();
}
const coinField = (mintOk) => `
  <label class="field"><span class="lbl">Coin address (CA)</span><input id="mint" class="mono ${trade.mint && !mintOk ? 'invalid' : ''}" placeholder="Paste a CA, or open a coin on pump.fun" value="${esc(trade.mint)}" spellcheck="false" autocomplete="off"></label>
  ${mintOk ? `<div class="coinline">${coinIco({ mint: trade.mint, ...(meta[trade.mint] || {}) })}<b>${esc(mintLabel(trade.mint))}</b>${meta[trade.mint]?.name && meta[trade.mint]?.symbol ? `<span class="muted trunc">${esc(meta[trade.mint].name)}</span>` : ''}</div>` : trade.mint ? '<p class="err">That isn\'t a valid Solana address</p>' : ''}`;
const walletToolbar = (n, refreshId) => `<div class="row sec-row"><h3 class="sec">Wallets · ${n}</h3><span class="inline"><button class="link muted" id="all">All</button><span class="muted">·</span><button class="link muted" id="none">None</button><button class="btn icon ghost" id="${refreshId}" title="Refresh" aria-label="Refresh">${I.refresh}</button></span></div>`;
const bundleHead = (title) => `<button class="link muted" id="bHub">${I.back} Bundle</button><h2 style="margin-top:8px">${title}</h2>`;
function wireBundleCommon(refreshId, refreshFn) {
  on('#bHub', 'click', () => { bundle.action = null; trade.stage = 'form'; render(); });
  on('#mint', 'input', (e) => { trade.mint = e.target.value.trim(); trade.toks = null; render(); });
  $$('input[data-addr]').forEach(cb => cb.onchange = () => { const a = cb.dataset.addr; trade.picked = cb.checked ? [...new Set([...trade.picked, a])] : trade.picked.filter(x => x !== a); render(); });
  on('#all', 'click', () => { trade.picked = st.wallets.map(w => w.address); render(); });
  on('#none', 'click', () => { trade.picked = []; render(); });
  on('#' + refreshId, 'click', refreshFn);
}

function viewBundle() {
  const v = $('#view');
  const job = st.jobs?.buy;
  if (job) {
    v.innerHTML = jobHtml(job, '');
    on('#done', 'click', async () => { st = await send({ type: 'clearJob', kind: 'buy' }); trade.stage = 'form'; bundle.action = null; resetData(); render(); });
    on('#copyCa', 'click', () => copy(job.mint, 'CA copied'));
    wireTp();
    pollWhileRunning();
    return;
  }
  if (!callout.info && !callout.error) detectCoin().then(() => { if (!trade.mint && callout.info?.ca) trade.mint = callout.info.ca; if ((tab === 'bbuy' || tab === 'bsell') && !page) render(); });
  if (!trade.mint && callout.info?.ca) trade.mint = callout.info.ca;
  if (trade.picked === null) trade.picked = st.wallets.map(w => w.address);
  trade.picked = trade.picked.filter(a => st.wallets.some(w => w.address === a));
  if (trade.busy) { v.innerHTML = '<h2>Starting…</h2><div class="sk row"></div><div class="sk row"></div><p class="hint">Starting the trade. This can take a few seconds on the public RPC.</p>'; return; }
  if (bundle.action === 'buy') return viewBundleBuy(v);
  if (bundle.action === 'sell') return viewBundleSell(v);
  if (bundle.action === 'launch') return viewBundleLaunch(v);

  const mintOk = isAddress(trade.mint);
  v.innerHTML = `
    <h2 style="margin-bottom:4px">Bundle</h2>
    <p class="hint" style="margin-top:0">Act from all ${plural(st.wallets.length, 'wallet')} at once. Pick the coin once.</p>
    ${coinField(mintOk)}
    <div class="bcards">
      <button class="bcard" data-b="buy"><span class="bico">${I.receive}</span><span class="grow"><span class="bt">Bundle buy</span><span class="bd">Buy this coin from every wallet</span></span><span class="chev">${I.right}</span></button>
      <button class="bcard" data-b="sell"><span class="bico">${I.send}</span><span class="grow"><span class="bt">Bundle sell</span><span class="bd">Sell a % of the bag from every wallet</span></span><span class="chev">${I.right}</span></button>
      <button class="bcard" data-b="launch"><span class="bico">${I.bundle}</span><span class="grow"><span class="bt">Launch plan</span><span class="bd">Dev (and your KOL) buy in block 0, then the bag goes out to your wallets</span></span><span class="chev">${I.right}</span></button>
      <button class="bcard" data-b="callout"><span class="bico">${I.callouts}</span><span class="grow"><span class="bt">Bundle callout</span><span class="bd">Post a different callout from each wallet</span></span><span class="chev">${I.right}</span></button>
    </div>
    <p class="hint">Route: ${esc(routeLabel())} · slippage ${esc(st.settings.slippagePct)}% · change in Settings</p>`;
  on('#mint', 'input', (e) => { trade.mint = e.target.value.trim(); trade.toks = null; render(); });
  $$('[data-b]').forEach(x => x.onclick = () => {
    const a = x.dataset.b;
    if (a === 'callout') return go({ tab: 'callouts' });
    bundle.action = a; trade.side = a; trade.stage = 'form'; render();
  });
}

function viewBundleBuy(v) {
  if (trade.bal === null && !trade.balErr) loadBalances();
  const mintOk = isAddress(trade.mint);
  const ready = trade.bal && trade.bal !== 'loading';
  const plan = trade.picked.map(a => ready ? { address: a, ...planBuy(BigInt(trade.bal[a] || 0), trade.mode, trade.amount) } : { address: a, have: 0n, spend: 0n, err: '…' });
  const okRows = plan.filter(r => !r.err && r.spend > 0n);
  const total = okRows.reduce((a, r) => a + r.spend, 0n);

  if (trade.stage === 'review' && okRows.length && mintOk) {
    v.innerHTML = `
      ${bundleHead('Review bundle buy')}
      <div class="summary">
        <div class="kv"><span class="k">Coin</span><span class="v">${esc(mintLabel(trade.mint))}</span></div>
        <div class="kv"><span class="k">Wallets</span><span class="v">${okRows.length}</span></div>
        <div class="kv"><span class="k">Total</span><span class="v num">${fromRaw(total, 9)} SOL</span></div>
        <div class="kv"><span class="k">Slippage</span><span class="v">${esc(st.settings.slippagePct)}%</span></div>
        <div class="kv"><span class="k">Route</span><span class="v">${esc(routeLabel())}</span></div>
      </div>
      <div class="list">${okRows.map(r => `<div class="item">${avatar(walletOf(r.address), 'sm')}<div class="grow"><div class="name">${esc(nameOf(r.address))}</div></div><div class="right"><div class="v num">${fromRaw(r.spend, 9)} SOL</div></div></div>`).join('')}</div>
      ${plan.length > okRows.length ? `<div class="note warn">${plural(plan.length - okRows.length, 'wallet')} will be skipped: not enough SOL.</div>` : ''}
      <p class="err" id="err"></p>
      <div class="actions"><button class="btn" id="back2">Back</button><button class="btn primary" id="go">Buy from ${plural(okRows.length, 'wallet')}</button></div>`;
    on('#bHub', 'click', () => { trade.stage = 'form'; render(); });
    on('#back2', 'click', () => { trade.stage = 'form'; render(); });
    on('#go', 'click', async () => {
      if (trade.busy) return;
      trade.busy = true; render();
      try { await send({ type: 'buyRun', mint: trade.mint, addresses: okRows.map(r => r.address), mode: trade.mode, amount: trade.amount }); trade.busy = false; trade.stage = 'form'; await refresh(); }
      catch (e) { trade.busy = false; render(); const el = $('#err'); if (el) el.textContent = e.message; }
    });
    return;
  }
  trade.stage = 'form';
  v.innerHTML = `
    ${bundleHead('Bundle buy')}
    ${coinField(mintOk)}
    <label class="field"><span class="lbl">Amount</span>
      <div class="seg" style="margin:0 0 8px"><button data-mode="sol" class="${trade.mode === 'sol' ? 'active' : ''}">SOL per wallet</button><button data-mode="pct" class="${trade.mode === 'pct' ? 'active' : ''}">% of each balance</button></div>
      <div class="with"><input id="amt" inputmode="decimal" placeholder="${trade.mode === 'pct' ? 'e.g. 50' : 'e.g. 0.1'}" value="${esc(trade.amount)}" autocomplete="off"><span class="unit">${trade.mode === 'pct' ? '%' : 'SOL'}</span></div>
    </label>
    ${walletToolbar(trade.picked.length, 'rb')}
    ${trade.balErr ? `<div class="note bad">Couldn't load balances: ${esc(trade.balErr)}. Check the RPC URL in Settings, then refresh.</div>` : ''}
    <div class="list">${st.wallets.map(w => {
      const r = plan.find(x => x.address === w.address), on = trade.picked.includes(w.address);
      return `<label class="item ${on ? 'selected' : ''}"><input type="checkbox" data-addr="${w.address}" ${on ? 'checked' : ''}>${avatar(w, 'sm')}
        <div class="grow"><div class="name">${esc(w.name)}</div><div class="sub num">${ready ? fmtNum(fromRaw(BigInt(trade.bal[w.address] || 0), 9), 3) + ' SOL' : '<span class="sk inline"></span>'}</div></div>
        <div class="right">${r && trade.amount && ready ? (r.err ? `<span class="badge warn">${esc(r.err)}</span>` : `<div class="v num">${fromRaw(r.spend, 9)}</div><div class="sub">SOL</div>`) : ''}</div></label>`;
    }).join('')}</div>
    ${okRows.length && trade.amount ? `<div class="summary"><div class="kv"><span class="k">Total</span><span class="v num">${fromRaw(total, 9)} SOL across ${plural(okRows.length, 'wallet')}</span></div></div>` : ''}
    <p class="hint">Each wallet keeps ~0.012 SOL for fees.</p>
    <div class="actions"><button class="btn primary" id="review" ${okRows.length && mintOk && trade.amount ? '' : 'disabled'}>Review</button></div>`;
  wireBundleCommon('rb', loadBalances);
  $$('.seg button[data-mode]').forEach(b => b.onclick = (e) => { e.preventDefault(); trade.mode = b.dataset.mode; trade.amount = ''; render(); });
  on('#amt', 'input', (e) => { trade.amount = e.target.value.trim(); render(); });
  on('#review', 'click', () => { trade.stage = 'review'; render(); });
}

function viewBundleSell(v) {
  const mintOk = isAddress(trade.mint);
  if (mintOk && (trade.toks === null || trade.toksMint !== trade.mint)) loadToks();
  const toksReady = trade.toks && trade.toks !== 'loading' && !trade.toks.error;
  const pct = Number(trade.sellPct), pctOk = pct > 0 && pct <= 100;
  const rows = trade.picked.map(a => { const t = toksReady ? trade.toks[a] : null; const raw = t ? BigInt(t.raw) : 0n; return { address: a, t, raw, sellRaw: pctOk ? raw * BigInt(Math.round(pct * 100)) / 10000n : 0n }; });
  const okRows = rows.filter(r => r.sellRaw > 0n);

  if (trade.stage === 'review' && okRows.length && pctOk) {
    v.innerHTML = `
      ${bundleHead('Review bundle sell')}
      <div class="summary">
        <div class="kv"><span class="k">Coin</span><span class="v">${esc(mintLabel(trade.mint))}</span></div>
        <div class="kv"><span class="k">Selling</span><span class="v">${pct}% from ${plural(okRows.length, 'wallet')}</span></div>
        <div class="kv"><span class="k">Slippage</span><span class="v">${esc(st.settings.slippagePct)}%</span></div>
        <div class="kv"><span class="k">Route</span><span class="v">${esc(routeLabel())}</span></div>
      </div>
      <div class="list">${okRows.map(r => `<div class="item">${avatar(walletOf(r.address), 'sm')}<div class="grow"><div class="name">${esc(nameOf(r.address))}</div></div><div class="right"><div class="v num">${fmtNum(fromRaw(r.sellRaw, r.t.decimals))}</div><div class="sub">tokens</div></div></div>`).join('')}</div>
      <p class="err" id="err"></p>
      <div class="actions"><button class="btn" id="back2">Back</button><button class="btn primary" id="go">Sell from ${plural(okRows.length, 'wallet')}</button></div>`;
    on('#bHub', 'click', () => { trade.stage = 'form'; render(); });
    on('#back2', 'click', () => { trade.stage = 'form'; render(); });
    on('#go', 'click', async () => {
      if (trade.busy) return;
      trade.busy = true; render();
      try { await send({ type: 'sellRun', mint: trade.mint, addresses: okRows.map(r => r.address), pct }); trade.busy = false; trade.stage = 'form'; await refresh(); }
      catch (e) { trade.busy = false; render(); const el = $('#err'); if (el) el.textContent = e.message; }
    });
    return;
  }
  trade.stage = 'form';
  v.innerHTML = `
    ${bundleHead('Bundle sell')}
    ${coinField(mintOk)}
    <label class="field"><span class="lbl">Sell this much of each wallet's bag</span>
      <div class="with"><input id="pct" inputmode="decimal" placeholder="e.g. 50" value="${esc(trade.sellPct)}" autocomplete="off"><span class="unit">%</span></div>
      <div class="chips">${[25, 50, 75, 100].map(n => `<button data-pct="${n}" class="${pct === n ? 'active' : ''}">${n}%</button>`).join('')}</div>
    </label>
    ${walletToolbar(trade.picked.length, 'rt')}
    ${trade.toks?.error ? `<div class="note bad">Couldn't load holdings: ${esc(trade.toks.error)}. Check the RPC URL in Settings, then refresh.</div>` : ''}
    <div class="list">${st.wallets.map(w => {
      const t = toksReady ? trade.toks[w.address] : null, r = rows.find(x => x.address === w.address), on = trade.picked.includes(w.address);
      const holding = !mintOk ? 'enter a coin address' : trade.toks === 'loading' ? '<span class="sk inline"></span>' : t ? (BigInt(t.raw) ? fmtNum(fromRaw(BigInt(t.raw), t.decimals)) + ' tokens' : 'holds none') : '';
      return `<label class="item ${on ? 'selected' : ''}"><input type="checkbox" data-addr="${w.address}" ${on ? 'checked' : ''}>${avatar(w, 'sm')}
        <div class="grow"><div class="name">${esc(w.name)}</div><div class="sub num">${holding}</div></div>
        <div class="right">${r && r.sellRaw > 0n ? `<div class="v num">${fmtNum(fromRaw(r.sellRaw, r.t.decimals))}</div><div class="sub">to sell</div>` : ''}</div></label>`;
    }).join('')}</div>
    <p class="hint">Wallets holding none of this coin are skipped.</p>
    <div class="actions"><button class="btn primary" id="review" ${okRows.length && pctOk && mintOk ? '' : 'disabled'}>Review</button></div>`;
  wireBundleCommon('rt', loadToks);
  on('#pct', 'input', (e) => { trade.sellPct = e.target.value.trim(); render(); });
  $$('[data-pct]').forEach(b => b.onclick = (e) => { e.preventDefault(); trade.sellPct = b.dataset.pct; render(); });
  on('#review', 'click', () => { trade.stage = 'review'; render(); });
}

// ---------------- take profit card ----------------
const tpIsWeb = () => typeof IS_WEB !== 'undefined' && IS_WEB;
const tpTab = () => (typeof TAB_IDS !== 'undefined' && TAB_IDS.includes('blaunch')) ? 'blaunch' : 'bundle';
const TP_LABEL = { watching: 'Watching', selling: 'Selling', done: 'Sold', stopped: 'Stopped', error: 'Needs you' };
function tpCardHtml(tp) {
  if (!tp) return '';
  const live = !tp.done, now = tp.pnlPct, cost = Number(tp.costLamports) / 1e9;
  const pct = (x) => (x > 0 ? '+' : '') + Number(x).toFixed(1) + '%';
  return `<div class="card" style="margin:12px 0">
    <div class="row"><b>Take profit · $${esc(tp.symbol)}</b><span class="badge ${tp.state === 'done' ? 'good' : tp.state === 'error' ? 'bad' : live ? 'on live' : ''}">${live ? '<span class="dot"></span>' : ''}${esc(TP_LABEL[tp.state] || tp.state)}</span></div>
    <div class="summary" style="margin-top:8px">
      <div class="kv"><span class="k">Sells everything at</span><span class="v">+${fmtNum(tp.targetPct, 1)}%</span></div>
      <div class="kv"><span class="k">Put in (buys + tip)</span><span class="v num">${fmtNum(cost, 4)} SOL</span></div>
      <div class="kv"><span class="k">Whole bag would sell for</span><span class="v num">${tp.fillSol != null ? fmtNum(tp.fillSol, 4) + ' SOL' : '—'}</span></div>
      <div class="kv"><span class="k">Profit now</span><span class="v num ${now != null ? tone(now) : ''}">${now != null ? pct(now) : '—'}${tp.peakPct != null ? ` · peak ${pct(tp.peakPct)}` : ''}</span></div>
    </div>
    ${tp.msg ? `<p class="hint" style="margin:6px 0 0">${esc(tp.msg)}</p>` : ''}
    ${live && tp.state === 'watching' ? `
      <div class="with" style="margin-top:10px"><input id="tpNew" inputmode="decimal" placeholder="Change target %" autocomplete="off"><button class="btn sm" id="tpSet">Set</button></div>
      <div class="actions"><button class="btn" id="tpStop">Stop watching</button><button class="btn primary" id="tpNow">Sell all now</button></div>` : ''}
    ${!live ? `<div class="actions end">${tp.state === 'stopped' ? '<button class="btn sm" id="tpResume">Resume</button>' : ''}<button class="btn sm" id="tpClear">Dismiss</button></div>` : ''}
    ${live ? `<p class="hint" style="margin:6px 0 0">${tpIsWeb() ? 'Keep this page open and unlocked while it watches.' : 'Truth stays unlocked while this watches. Locking it pauses the sell.'}</p>` : ''}
  </div>`;
}
function wireTp() {
  const tp = st.jobs?.tp; if (!tp) return;
  const act = async (m) => { try { st = await send(m); render(); } catch (e) { toast(e.message); } };
  on('#tpStop', 'click', () => act({ type: 'tpStop' }));
  on('#tpClear', 'click', () => act({ type: 'tpClear' }));
  on('#tpResume', 'click', () => act({ type: 'tpTarget', targetPct: tp.targetPct }));
  on('#tpSet', 'click', () => { const v = $('#tpNew')?.value.trim(); if (!(Number(v) > 0)) return toast('Enter a percent above 0'); act({ type: 'tpTarget', targetPct: v }); });
  on('#tpNow', 'click', () => { if (confirm(`Sell all $${tp.symbol} from ${plural(tp.wallets.length, 'wallet')} now?`)) act({ type: 'tpSellNow' }); });
  pollWhileRunning();
}

// ---------------- Launch plan ----------------
// The dev wallet buys in block 0, inside the create, plus (optional) one KOL wallet right behind it. After the coin exists, Truth can (a) send shares of
// the dev's bag to other wallets and (b) have other wallets buy right after. The plan is saved in this browser.
const LAUNCH_KEEP = ['dev', 'name', 'symbol', 'desc', 'twitter', 'telegram', 'website', 'devBuy', 'tip', 'tp', 'gas', 'rows', 'order', 'qN', 'qPct', 'qSpread', 'toAddr', 'toPct', 'kolAddr', 'kolSol', 'kolRoom', 'bN', 'bSol', 'tipV', 'sl'];
const launch = Object.assign({ dev: '', name: '', symbol: '', desc: '', twitter: '', telegram: '', website: '', image: '', devBuy: '1', tip: '', tipV: 0, sl: '', tp: '', gas: '0.005', rows: {}, order: [], qN: '5', qPct: '80', qSpread: '25', toAddr: '', toPct: '50', bN: '', bSol: '', kolAddr: '', kolSol: '', kolRoom: '', kolMsg: '', kolOk: false, mintKey: '', mintAddr: '', mintErr: '', onlyPicked: false, newN: '', newPw: '', stage: 'form', busy: false, err: '' }, store.get('launchPlan', {}));
// The old fixed default becomes the live tip; anything typed by hand stays.
if (!launch.tipV) { if (String(launch.tip) === '0.003') launch.tip = ''; launch.tipV = 1; }
const saveLaunch = () => store.set('launchPlan', Object.fromEntries(LAUNCH_KEEP.map(k => [k, launch[k]])));
const solOk = (x) => /^\d*\.?\d+$/.test(String(x || '').trim()) && Number(x) > 0;
// Share of supply a first buy of `sol` gets on a fresh pump.fun curve (30 SOL / 1.073B virtual reserves, ~1% fee).
const supplyPctFor = (sol) => { const x = Number(sol) * 0.99; return x > 0 ? 1073 * x / (30 + x) / 10 : 0; };
// Public holdings disclosure for the coin's X, from the finished launch.
function launchDisclosure(job) {
  const pct = (raw) => (Number(BigInt(raw) / 10_000_000n) / 1e6).toFixed(2) + '% of supply';
  const got = job.rows.filter(r => r.state === 'bought' && r.role !== 'dev' && !r.ext && !r.kol), out = job.rows.filter(r => r.state === 'bought' && r.ext && !r.kol), kols = job.rows.filter(r => r.state === 'bought' && r.kol);
  return [`$${job.symbol} dev holdings disclosure`, '',
    `${kols.length || got.some(r => r.role === 'block0') ? `The dev wallet${kols.length ? ', a KOL wallet' : ''}${got.some(r => r.role === 'block0') ? ' and more of the dev\'s wallets' : ''}` : 'Only the dev wallet'} bought in the launch block (dev: ${fromRaw(BigInt(job.rows[0].lamports), 9)} SOL). ${got.some(r => r.role === 'share') ? 'Part of that bag was then moved to the wallets below. ' : ''}${got.length ? 'The numbered wallets are the dev\'s.' : ''}`, '',
    `CA: ${job.mint}`, `Dev wallet: ${job.rows[0].address}`, ...kols.map(r => `KOL wallet: ${r.address} (${fromRaw(BigInt(r.lamports), 9)} SOL buy in the launch block)`), '',
    ...got.map((r, i) => `${i + 1}. ${r.address} (${r.role === 'share' ? pct(r.tokenRaw || 0) + ', sent from dev' : fromRaw(BigInt(r.lamports), 9) + (r.role === 'block0' ? ' SOL buy in the launch block' : ' SOL buy after launch')})`),
    ...(out.length ? ['', 'Also sent from the dev bag:', ...out.map(r => `${r.address} (${pct(r.tokenRaw || 0)})`)] : [])].join('\n');
}
document.addEventListener('click', (e) => { const g = e.target.closest?.('[data-go="bcoin"]'); if (g) { e.preventDefault(); go({ tab: 'bcoin' }); } });
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-disc]'); const job = st?.jobs?.buy; if (!b || job?.side !== 'launch') return;
  e.preventDefault(); copy(launchDisclosure(job), 'Disclosure copied');
});
// Closing or reloading the tab in the middle of a launch would drop the follow-up buys, so the browser asks first.
window.addEventListener('beforeunload', (e) => { const j = st?.jobs?.buy; if (j?.side === 'launch' && !j.done) { e.preventDefault(); e.returnValue = ''; } });
const launchPicked = () => launch.order.filter(a => a !== launch.dev && launch.rows[a] && st.wallets.some(w => w.address === a));
function launchPlan() {
  const ready = trade.bal && trade.bal !== 'loading';
  const have = (a) => ready ? BigInt(trade.bal[a] || 0) : null;
  const devBuy = solOk(launch.devBuy) ? Number(launch.devBuy) : 0;
  const bagPct = supplyPctFor(devBuy);
  const rows = launchPicked().map(a => {
    const r = launch.rows[a]; let err = '';
    if (r.mode === 'buy' || r.mode === 'block0') { if (!solOk(r.amt)) err = 'Enter SOL'; else if (have(a) != null && toRaw(r.amt, 9) * (r.mode ? 103n : 100n) / 100n + 12_000_000n > have(a)) err = 'Not enough SOL'; }
    else if (!(Number(r.amt) > 0 && Number(r.amt) <= 100)) err = 'Enter % of bag';
    return { address: a, mode: r.mode, amt: r.amt, err, supply: r.mode === 'share' && !err ? bagPct * Number(r.amt) / 100 : null };
  });
  // Optional: send part of the dev buy to pasted addresses once the coin exists. One address per line; a line can
  // end with its own % ("Addr 10"). The rest split the total % evenly, and the dev keeps whatever isn't sent.
  const pasted = String(launch.toAddr || '').split(/[\n,;]+/).map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^([1-9A-HJ-NP-Za-km-z]{32,44})(?:\s+(\d*\.?\d+)\s*%?)?$/); return m ? { address: m[1], pct: m[2] != null ? Number(m[2]) : null, line: l } : { address: l, bad: true, line: l }; });
  let toErr = '';
  if (pasted.length) {
    const bad = pasted.find(x => x.bad || !isAddress(x.address));
    const fixed = pasted.filter(x => x.pct != null), flex = pasted.filter(x => x.pct == null);
    const total = Number(launch.toPct), fixedSum = fixed.reduce((t, x) => t + x.pct, 0);
    if (bad) toErr = `Not a valid address: ${bad.line.slice(0, 20)}${bad.line.length > 20 ? '…' : ''}`;
    else if (pasted.some(x => x.address === launch.dev)) toErr = 'One of the pasted addresses is the dev wallet itself';
    else if (new Set(pasted.map(x => x.address)).size !== pasted.length) toErr = 'An address is pasted twice';
    else if (pasted.some(x => rows.some(r => r.address === x.address))) toErr = 'A pasted address is already ticked in the wallet list';
    else if (fixed.some(x => !(x.pct > 0 && x.pct <= 100))) toErr = 'A % after an address must be between 0 and 100';
    else if (flex.length && !(total > 0 && total <= 100)) toErr = 'Enter how much of the dev bag to send (1 to 100%)';
    else if (flex.length && fixedSum >= total) toErr = `The addresses with their own % already use ${fixedSum}% of the ${total}% to send`;
    else {
      const each = flex.length ? Math.floor((total - fixedSum) / flex.length * 100) / 100 : 0;
      for (const x of pasted) { const amt = x.pct ?? each; rows.push({ address: x.address, mode: 'share', amt: String(amt), err: '', ext: !st.wallets.some(w => w.address === x.address), pasted: true, supply: bagPct * amt / 100 }); }
    }
  }
  // Optional: a KOL wallet that buys with its own SOL in block 0. Not in Truth = its owner signs through the link.
  const ka = String(launch.kolAddr || '').trim(), kol = ka ? { address: ka, sol: launch.kolSol, ext: !st.wallets.some(w => w.address === ka) } : null;
  const kolErr = !kol ? '' : !isAddress(ka) ? 'The KOL wallet isn\'t a valid address' : ka === launch.dev ? 'The KOL wallet is the dev wallet'
    : rows.some(r => r.address === ka) ? 'The KOL wallet is also picked elsewhere in the plan' : !solOk(launch.kolSol) ? 'Enter how much SOL your KOL buys' : '';
  const shares = rows.filter(r => r.mode === 'share' && !r.err), all0 = rows.filter(r => r.mode === 'block0' && !r.err);
  // The launch block holds 16 wallets (12 when a KOL signs on his own page). The rest buy right after it.
  const room0 = kol && !kolErr ? (kol.ext ? 12 : 15) : 16, block0 = all0.slice(0, room0), over0 = all0.slice(room0);
  for (const r of over0) r.over = true;
  const buys = [...over0, ...rows.filter(r => r.mode === 'buy' && !r.err)];
  const sharePct = shares.reduce((t, r) => t + Number(r.amt), 0);
  const gas = solOk(launch.gas) ? Number(launch.gas) : 0;
  const tipAuto = !String(launch.tip || '').trim(), tipSol = tipAuto ? 0.01 : solOk(launch.tip) ? Number(launch.tip) : 0; // auto never goes over 0.01
  const devNeed = devBuy + tipSol * (1 + Math.ceil(buys.length / 16)) + 0.03 + shares.length * 0.0022 + shares.filter(r => !r.ext).length * gas;
  const devHas = have(launch.dev) != null ? Number(have(launch.dev)) / 1e9 : null;
  const formErr = !launch.image ? 'Add an image' : !launch.name.trim() ? 'Add a name' : !launch.symbol.trim() ? 'Add a ticker'
    : launch.mintKey.trim() && launch.mintErr ? launch.mintErr
    : launch.mintKey.trim() && !launch.mintAddr ? 'Checking the custom CA…'
    : !launch.dev ? 'Pick a dev wallet' : !/^\d*\.?\d*$/.test(launch.devBuy || '0') ? 'Dev buy must be a number'
    : !tipAuto && !(Number(launch.tip) >= 0.001) ? 'Jito tip must be at least 0.001 SOL'
    : String(launch.tp || '').trim() && !(Number(launch.tp) > 0) ? 'Take profit must be a percent above 0'
    : String(launch.sl || '').trim() && !(Number(launch.sl) >= 10 && Number(launch.sl) < 100) ? 'Stop loss must be between 10 and 99'
    : toErr ? toErr
    : kolErr ? kolErr
    : rows.some(r => r.mode === 'share' && r.err) ? 'Fix the wallets that get a share (enter % of bag)'
    : rows.some(r => r.mode === 'block0' && r.err) ? 'Fix the block 0 wallets (' + rows.find(r => r.mode === 'block0' && r.err).err.toLowerCase() + ')'
    : sharePct > 100.0001 ? `Shares add up to ${sharePct.toFixed(1)}% of the dev bag. Keep it at 100% or less.`
    : shares.length && !devBuy ? 'Set a dev buy: shares are sent out of the dev bag'
    : devHas != null && devNeed > devHas ? `Dev wallet needs ${devNeed.toFixed(3)} SOL (has ${devHas.toFixed(3)})` : '';
  return { ready, rows, kol: kolErr ? null : kol, block0, over0, room0, block0Total: block0.reduce((t, r) => t + Number(r.amt), 0), shares, buys, sharePct, bagPct, devBuy, devNeed, devHas, gas, formErr, buyTotal: buys.reduce((t, r) => t + Number(r.amt), 0) };
}

function viewBundleLaunch(v) {
  if (trade.bal === null && !trade.balErr) loadBalances();
  if (!launch.dev || !st.wallets.some(w => w.address === launch.dev)) launch.dev = st.wallets[0]?.address || '';
  const p = launchPlan();
  const balTxt = (a) => p.ready ? fmtNum(fromRaw(BigInt(trade.bal[a] || 0), 9), 3) + ' SOL' : '<span class="sk inline"></span>';
  const sym = launch.symbol.replace(/^\$/, '') || 'COIN';
  const pc = (x) => x.toFixed(2) + '%';

  if (launch.stage === 'review' && !p.formErr) {
    const step = (n, t, d) => `<div class="lp-step"><span class="lp-n">${n}</span><div><div class="name">${t}</div><div class="sub">${d}</div></div></div>`;
    v.innerHTML = `
      ${bundleHead('Launch plan')}
      <div class="coinline" style="margin-top:4px"><img src="${esc(launch.image)}" alt="" style="width:44px;height:44px;border-radius:10px;object-fit:cover"><b>${esc(launch.name)}</b><span class="muted">$${esc(sym)}</span></div>
      <div class="lp-steps">
        ${step(1, `Create $${esc(sym)} + dev buy`, `${esc(nameOf(launch.dev))} buys ${p.devBuy} SOL ≈ ${pc(p.bagPct)} of supply, in block 0.${p.kol ? ` ${esc(p.kol.ext ? short(p.kol.address) : nameOf(p.kol.address))} (KOL) buys ${esc(p.kol.sol)} SOL right behind it in the same block${p.kol.ext ? ', once he signs on his page' : ''}. Both land or neither does.` : p.block0.length ? '' : ' Only the dev.'}${p.block0.length ? ` ${plural(p.block0.length, 'more wallet')} ${p.block0.length === 1 ? 'buys' : 'buy'} ${p.block0Total.toFixed(3)} SOL in the same block. All of it lands together or none of it does.` : ''}${launch.mintAddr ? ` Coin address: <span class="mono">${esc(launch.mintAddr)}</span>` : ''}`)}
        ${p.buys.length ? step(2, p.buys.length === 1 ? '1 wallet buys right after' : `${p.buys.length} wallets buy right after`, `${p.buyTotal.toFixed(3)} SOL total, signed ahead and sent the moment the coin exists. If bots push the price more than ${esc(st.settings.slippagePct)}% past yours, they skip instead of overpaying.`) : ''}
        ${p.shares.length ? step(p.buys.length ? 3 : 2, `Send ${p.sharePct.toFixed(1)}% of the dev bag to ${plural(p.shares.length, 'wallet')}`, `≈ ${pc(p.bagPct * p.sharePct / 100)} of supply moves out. Dev keeps ≈ ${pc(p.bagPct * (100 - p.sharePct) / 100)}. ${p.shares.some(r => !r.ext) ? `Each of your wallets is topped up to ${p.gas} SOL for fees.` : ''}${p.shares.some(r => r.ext) ? ` ${plural(p.shares.filter(r => r.ext).length, 'pasted address', 'pasted addresses')} get tokens only.` : ''}`) : ''}
        ${step(1 + (p.buys.length ? 1 : 0) + (p.shares.length ? 1 : 0) + 1, 'Coin dashboard opens', `Live chart, profit and sell buttons for every wallet.${String(launch.tp || '').trim() ? ` Take profit sells everything at +${esc(launch.tp)}%.` : ''}${String(launch.sl || '').trim() ? ` Stop loss sells everything at −${esc(launch.sl)}%.` : ''}`)}
      </div>
      <div class="lp-table"><div class="lp-tr lp-th"><span>Wallet</span><span>Action</span><span>Amount</span><span>Supply</span></div>
        <div class="lp-tr"><span class="trunc">${esc(nameOf(launch.dev))}</span><span><span class="badge on">Dev · block 0</span></span><span class="num">${p.devBuy} SOL</span><span class="num">${pc(p.bagPct * (100 - p.sharePct) / 100)}</span></div>
        ${p.kol ? `<div class="lp-tr"><span class="trunc${p.kol.ext ? ' mono' : ''}">${esc(p.kol.ext ? short(p.kol.address) : nameOf(p.kol.address))}</span><span><span class="badge on">KOL · block 0</span></span><span class="num">${esc(p.kol.sol)} SOL</span><span class="num">${pc(supplyPctFor(p.devBuy + Number(p.kol.sol)) - p.bagPct)}</span></div>` : ''}
        ${p.rows.filter(r => !r.err).map(r => `<div class="lp-tr"><span class="trunc${r.ext ? ' mono' : ''}">${esc(r.ext ? short(r.address) : nameOf(r.address))}</span><span>${r.pasted ? '<span class="badge on">Pasted address</span>' : r.mode === 'share' ? '<span class="badge">Gets dev bag</span>' : r.mode === 'block0' && !r.over ? '<span class="badge on">Block 0</span>' : '<span class="badge">Buys after</span>'}</span><span class="num">${r.mode === 'share' ? Number(r.amt).toFixed(1) + '% of bag' : esc(r.amt) + ' SOL'}</span><span class="num">${r.supply != null ? pc(r.supply) : '–'}</span></div>`).join('')}
      </div>
      ${p.rows.some(r => r.err) ? `<div class="note warn">${plural(p.rows.filter(r => r.err).length, 'wallet')} will be skipped (${esc(p.rows.find(r => r.err).err.toLowerCase())}).</div>` : ''}
      <div class="summary">
        <div class="kv"><span class="k">Dev wallet needs</span><span class="v num">${p.devNeed.toFixed(3)} SOL${p.devHas != null ? ` · has ${p.devHas.toFixed(3)}` : ''}</span></div>
        <div class="kv"><span class="k">Total buys</span><span class="v num">${(p.devBuy + p.block0Total + p.buyTotal).toFixed(3)} SOL</span></div>
        <div class="kv"><span class="k">Jito tip</span><span class="v num">${String(launch.tip || '').trim() ? esc(launch.tip) + ' SOL' : 'Auto · 0.003 to 0.01 SOL'}${p.buys.length ? ` × ${1 + Math.ceil(p.buys.length / 16)} bundles` : ''}</span></div>
      </div>
      ${p.kol?.ext ? '<p class="hint">Your KOL needs his page open with his wallet connected before you press Launch. Once you do, he has about 40 seconds to sign.</p>' : ''}
      <p class="hint">Supply figures are estimates for a fresh pump.fun curve. If the create doesn't land, nothing is spent.</p>
      <p class="err" id="err"></p>
      <div class="actions"><button class="btn" id="back2">Edit plan</button><button class="btn primary" id="go">Launch $${esc(sym)}</button></div>`;
    on('#bHub', 'click', () => { launch.stage = 'form'; render(); });
    on('#back2', 'click', () => { launch.stage = 'form'; render(); });
    on('#go', 'click', async () => {
      if (launch.busy) return;
      launch.busy = true; $('#go').disabled = true; $('#go').textContent = p.kol?.ext ? 'Checking your KOL…' : 'Uploading…';
      try {
        await send({ type: 'launchRun', mintKey: launch.mintKey.trim() || undefined, mintAddr: launch.mintAddr || undefined, dev: launch.dev, name: launch.name.trim(), symbol: launch.symbol.trim(), description: launch.desc, twitter: launch.twitter.trim(), telegram: launch.telegram.trim(), website: launch.website.trim(), image: launch.image, devBuySol: launch.devBuy || '0', tipSol: launch.tip, takeProfitPct: String(launch.tp || '').trim(), stopLossPct: String(launch.sl || '').trim(), gasSol: launch.gas || '0',
          kol: p.kol ? { address: p.kol.address, sol: p.kol.sol, room: launch.kolRoom } : undefined,
          snipers: [...p.block0.map(r => ({ address: r.address, sol: r.amt, block0: true })), ...p.buys.map(r => ({ address: r.address, sol: r.amt }))], shares: p.shares.map(r => ({ address: r.address, pct: r.amt, ...(r.ext ? { ext: true } : {}) })) });
        launch.busy = false; launch.stage = 'form'; launch.mintKey = launch.mintAddr = ''; await refresh();
      } catch (e) { launch.busy = false; render(); const el = $('#err'); if (el) el.textContent = e.message; }
    });
    return;
  }
  launch.stage = 'form';
  const picked = new Set(launchPicked());
  const listed = st.wallets.filter(w => w.address !== launch.dev && (!launch.onlyPicked || picked.has(w.address)));
  v.innerHTML = `
    ${bundleHead('Launch plan')}
    <p class="hint" style="margin-top:0">Your dev wallet buys in block 0, inside the create, and you can add a KOL and up to 16 of your own wallets to the same block. After that, Truth sends parts of the dev bag to your other wallets, and any wallets you choose buy right after. Your plan is saved here until you launch.</p>
    ${st.jobs?.tp ? tpCardHtml(st.jobs.tp) : ''}
    <h3 class="sec">1 · Coin</h3>
    <label class="field"><span class="lbl">Image${launch.image ? '' : ' (pick again after a page reload)'}</span>
      <div class="with">${launch.image ? `<img src="${esc(launch.image)}" alt="" style="width:44px;height:44px;border-radius:10px;object-fit:cover;flex:none">` : ''}<input id="lImg" type="file" accept="image/png,image/jpeg,image/gif,image/webp"></div></label>
    <div class="grid2">
      <label class="field"><span class="lbl">Name</span><input id="lName" maxlength="32" value="${esc(launch.name)}" placeholder="e.g. Truth" autocomplete="off"></label>
      <label class="field"><span class="lbl">Ticker</span><input id="lSym" maxlength="10" value="${esc(launch.symbol)}" placeholder="e.g. TRUTH" autocomplete="off"></label>
    </div>
    <label class="field"><span class="lbl">Description</span><textarea id="lDesc" placeholder="Optional">${esc(launch.desc)}</textarea></label>
    <div class="grid2">
      <label class="field"><span class="lbl">X link</span><input id="lTw" value="${esc(launch.twitter)}" placeholder="Optional" autocomplete="off"></label>
      <label class="field"><span class="lbl">Website</span><input id="lWeb" value="${esc(launch.website)}" placeholder="Optional" autocomplete="off"></label>
    </div>
    <label class="field"><span class="lbl">Telegram</span><input id="lTg" value="${esc(launch.telegram)}" placeholder="Optional" autocomplete="off"></label>
    <label class="field"><span class="lbl">Custom CA (optional) · paste its private key, e.g. from Etch</span><input id="lMint" type="password" class="mono" value="${esc(launch.mintKey)}" placeholder="Leave empty for a random address" spellcheck="false" autocomplete="off"></label>
    <p class="hint" id="lMintMsg" style="margin-top:4px">${launch.mintKey.trim() ? (launch.mintErr ? `<span style="color:var(--loss)">${esc(launch.mintErr)}</span>` : launch.mintAddr ? `The coin will be at <b class="mono">${esc(launch.mintAddr)}</b>` : 'Checking…') : 'The coin gets the address of this key instead of a random one. The key is only used to create the coin and isn\'t saved.'}</p>

    <h3 class="sec" style="margin-top:20px">2 · Dev wallet</h3>
    <label class="field"><span class="lbl">Launches the coin and buys in block 0</span>
      <select id="lDev">${st.wallets.map(w => `<option value="${w.address}" ${w.address === launch.dev ? 'selected' : ''}>${esc(w.name)}${p.ready ? ' · ' + fmtNum(fromRaw(BigInt(trade.bal[w.address] || 0), 9), 3) + ' SOL' : ''}</option>`).join('')}</select></label>
    <div class="grid2">
      <label class="field"><span class="lbl">Dev buy</span><div class="with"><input id="lDevBuy" inputmode="decimal" value="${esc(launch.devBuy)}" placeholder="e.g. 1" autocomplete="off"><span class="unit">SOL</span></div></label>
      <label class="field"><span class="lbl">Jito tip</span><div class="with"><input id="lTip" inputmode="decimal" value="${esc(launch.tip)}" placeholder="Auto" autocomplete="off"><span class="unit">SOL</span></div></label>
    </div>
    <p class="hint" id="lBag">Dev bag ≈ ${pc(p.bagPct)} of supply. Leave the tip empty to use what Jito tips are going for right now.</p>
    <h3 class="sec" style="margin-top:20px">KOL in block 0 (optional)</h3>
    <div class="grid2">
      <label class="field"><span class="lbl">KOL wallet address</span><input id="lKol" class="mono" value="${esc(launch.kolAddr)}" placeholder="Leave empty for none" spellcheck="false" autocomplete="off"></label>
      <label class="field"><span class="lbl">He buys</span><div class="with"><input id="lKolSol" inputmode="decimal" value="${esc(launch.kolSol)}" placeholder="e.g. 1" autocomplete="off"><span class="unit">SOL</span></div></label>
    </div>
    ${p.kol?.ext ? `<div class="actions" style="margin-top:4px"><button class="btn sm" id="kolCopy">Copy his link</button><button class="btn sm" id="kolCheck" ${launch.kolBusy ? 'disabled' : ''}>${launch.kolBusy ? 'Checking…' : 'Check if he\'s ready'}</button><button class="link muted" id="kolNew">New link</button></div>
    ${launch.kolMsg ? `<p class="hint" style="color:var(${launch.kolOk ? '--gain' : '--warn'})">${esc(launch.kolMsg)}</p>` : ''}
    <p class="hint">He opens the link, connects this wallet and keeps the page open. When you launch, he signs his own buy with his own SOL. If he doesn't sign, the launch stops and nothing is spent.</p>`
    : p.kol ? '<p class="hint">This wallet is in your Truth, so it buys by itself. No link needed.</p>' : '<p class="hint">He buys with his own SOL in the launch block, right behind your dev buy. pump.fun charges non-dev wallets a small extra fee in that block.</p>'}
    <div class="grid2 lp-to">
      <label class="field" style="grid-column:1 / -1"><span class="lbl">Send the dev buy to (optional) · one address per line</span><textarea id="lTo" class="mono" rows="4" placeholder="Paste wallet addresses, one per line&#10;Add a % after an address to give it its own share, e.g. 7xKp…3fQa 10" spellcheck="false" autocomplete="off">${esc(launch.toAddr)}</textarea></label>
      <label class="field"><span class="lbl">Total to send to them</span><div class="with"><input id="lToPct" inputmode="decimal" value="${esc(launch.toPct)}" autocomplete="off"><span class="unit">% of bag</span></div></label>
      <div class="field lp-tosum">${(() => { const ps = p.rows.filter(r => r.pasted); return ps.length ? `<span class="lbl">Split</span><div class="sub num">${ps.length === 1 ? `1 address gets ${ps[0].amt}%` : `${ps.length} addresses · ${[...new Set(ps.map(r => r.amt + '%'))].slice(0, 3).join(', ')} each`}<br>Dev keeps ${Math.max(0, 100 - p.sharePct).toFixed(1)}% of its bag ≈ ${pc(p.bagPct * Math.max(0, 100 - p.sharePct) / 100)} of supply</div>` : ''; })()}</div>
    </div>
    <p class="hint" style="margin-top:4px">Once the coin exists, the dev wallet sends each pasted address its share and keeps the rest. Addresses without their own % split the total evenly. ${p.rows.some(r => r.pasted && r.ext) ? 'Addresses that aren\'t your Truth wallets get tokens only (no SOL for fees), and Truth can\'t sell from them.' : 'Leave it empty to keep the whole bag in the dev wallet.'}</p>

    <div class="row sec-row" style="margin-top:20px"><h3 class="sec">3 · Wallets · ${picked.size} picked</h3><span class="inline"><button class="link muted" id="lOnly">${launch.onlyPicked ? 'Show all' : 'Show picked'}</button><button class="link muted" id="lNone">Clear</button><button class="btn icon ghost" id="rl" title="Refresh balances" aria-label="Refresh balances">${I.refresh}</button></span></div>
    <p class="hint" style="margin-top:0">Tick a wallet, then choose: it <b>gets a % of the dev bag</b> (tokens sent from the dev wallet, no buy), it <b>buys in block 0</b> with its own SOL, or it <b>buys right after</b> launch. Block 0 fits ${p.room0} wallets${p.kol ? ' besides your KOL' : ''}. Pick more and the extra ones buy right after it.</p>
    <div class="lp-quick">
      <span class="lbl">Quick block 0 buy</span>
      <div class="lp-qrow"><label>Wallets<input id="bN" inputmode="numeric" value="${esc(launch.bN)}" placeholder="${p.room0}" autocomplete="off"></label><label>SOL each<input id="bSol" inputmode="decimal" value="${esc(launch.bSol)}" placeholder="0.1" autocomplete="off"></label><button class="btn sm" id="bGo">Fill</button></div>
      <p class="hint" style="margin:6px 0 0">Ticks wallets that have enough SOL and sets them to buy in block 0. You can change each one below.</p>
      ${launch.bErr ? `<p class="err">${esc(launch.bErr)}</p>` : ''}
    </div>
    <div class="lp-quick">
      <span class="lbl">Quick split of the dev bag</span>
      <div class="lp-qrow"><label>Wallets<input id="qN" inputmode="numeric" value="${esc(launch.qN)}" autocomplete="off"></label><label>% of bag<input id="qPct" inputmode="decimal" value="${esc(launch.qPct)}" autocomplete="off"></label><label>Spread ±%<input id="qSpread" inputmode="decimal" value="${esc(launch.qSpread)}" autocomplete="off"></label><button class="btn sm" id="qGo">Split</button></div>
      <div class="lp-qrow"><label>New wallets<input id="newN" inputmode="numeric" placeholder="0" value="${esc(launch.newN)}" autocomplete="off"></label><label style="flex:2">Truth password<input id="newPw" type="password" value="${esc(launch.newPw)}" autocomplete="current-password"></label><button class="btn sm" id="newGo" ${launch.busy ? 'disabled' : ''}>Make</button></div>
      <p class="hint" style="margin:6px 0 0">Split uses the first wallets in the list (or the ones already ticked). Make creates fresh wallets named $${esc(sym)} and ticks them.</p>
      ${launch.err ? `<p class="err">${esc(launch.err)}</p>` : ''}
    </div>
    ${trade.balErr ? `<div class="note bad">Couldn't load balances: ${esc(trade.balErr)}</div>` : ''}
    <div class="list" style="margin-top:8px">${listed.map(w => {
      const r = p.rows.find(x => x.address === w.address && !x.pasted), on = !!r;
      return `<div class="item ${on ? 'selected' : ''}"><input type="checkbox" data-pick="${w.address}" ${on ? 'checked' : ''} aria-label="Use ${esc(w.name)}">
        <div class="grow"><div class="name">${esc(w.name)}</div><div class="sub num">${balTxt(w.address)}${r?.supply != null ? ` · ≈ ${pc(r.supply)} of supply` : ''}${r?.over ? ' · block 0 is full, buys right after' : ''}${r?.err && launch.rows[w.address]?.amt ? ` · <span style="color:var(--loss)">${esc(r.err)}</span>` : ''}</div></div>
        ${on ? `<select class="lp-mode" data-mode="${w.address}" aria-label="What this wallet does"><option value="share" ${r.mode === 'share' ? 'selected' : ''}>Gets % of bag</option><option value="block0" ${r.mode === 'block0' ? 'selected' : ''}>Buys in block 0</option><option value="buy" ${r.mode === 'buy' ? 'selected' : ''}>Buys right after</option></select><input class="lp-amt" id="amt_${w.address}" data-amt="${w.address}" inputmode="decimal" value="${esc(r.amt)}" placeholder="${r.mode === 'share' ? '%' : 'SOL'}" autocomplete="off" aria-label="Amount">` : ''}</div>`;
    }).join('') || '<div class="empty">No wallets picked yet.</div>'}</div>
    <div class="summary" id="lSum">
      <div class="kv"><span class="k">Sent out of the dev bag</span><span class="v num">${p.sharePct.toFixed(1)}% to ${plural(p.shares.length, 'wallet')} · dev keeps ≈ ${pc(p.bagPct * Math.max(0, 100 - p.sharePct) / 100)}</span></div>
      <div class="kv"><span class="k">Buying in block 0</span><span class="v num">Dev${p.kol ? ' + KOL' : ''}${p.block0.length ? ` + ${plural(p.block0.length, 'wallet')}` : ''} · ${(p.devBuy + (p.kol ? Number(p.kol.sol) : 0) + p.block0Total).toFixed(3)} SOL</span></div>
      <div class="kv"><span class="k">Buying right after</span><span class="v num">${plural(p.buys.length, 'wallet')} · ${p.buyTotal.toFixed(3)} SOL</span></div>
      <div class="kv"><span class="k">Dev wallet needs</span><span class="v num">${p.devNeed.toFixed(3)} SOL${p.devHas != null ? ` · has ${p.devHas.toFixed(3)}` : ''}</span></div>
    </div>

    <h3 class="sec" style="margin-top:20px">4 · After launch</h3>
    <div class="grid2">
      <label class="field"><span class="lbl">SOL for fees per share wallet</span><div class="with"><input id="lGas" inputmode="decimal" value="${esc(launch.gas)}" autocomplete="off"><span class="unit">SOL</span></div></label>
      <label class="field"><span class="lbl">Take profit (optional)</span><div class="with"><input id="lTp" inputmode="decimal" value="${esc(launch.tp)}" placeholder="Off" autocomplete="off"><span class="unit">%</span></div></label>
      <label class="field"><span class="lbl">Stop loss (optional)</span><div class="with"><input id="lSl" inputmode="decimal" value="${esc(launch.sl)}" placeholder="Off" autocomplete="off"><span class="unit">%</span></div></label>
    </div>
    <p class="hint">Share wallets are topped up to that much SOL so they can sell later. Take profit sells everything from every launch wallet at that profit. Stop loss does the same if you're down that much. Both only work while Truth is open and unlocked, and a fast drop can fill lower than your number. You can also set auto-sell rules on the coin dashboard, which opens when the launch lands.</p>
    ${p.formErr ? `<p class="hint" style="color:var(--warn)">${esc(p.formErr)}</p>` : ''}
    <div class="actions"><button class="btn primary" id="review" ${p.formErr ? 'disabled' : ''}>Review launch plan</button></div>`;

  on('#bHub', 'click', () => { bundle.action = null; render(); });
  on('#rl', 'click', loadBalances);
  // Typing updates the plan right away; the screen re-draws a moment after you stop, so typing stays smooth with many wallets.
  const soon = () => { clearTimeout(launch.t); launch.t = setTimeout(() => { if (tab === 'blaunch' && launch.stage === 'form' && !st.jobs?.buy) render(); }, 350); };
  const bind = (sel, key) => on(sel, 'input', (e) => { launch[key] = e.target.value; saveLaunch(); soon(); });
  bind('#lName', 'name'); bind('#lSym', 'symbol'); bind('#lDesc', 'desc'); bind('#lTw', 'twitter'); bind('#lTg', 'telegram'); bind('#lWeb', 'website'); bind('#lDevBuy', 'devBuy'); bind('#lTip', 'tip'); bind('#lTp', 'tp'); bind('#lSl', 'sl'); bind('#lGas', 'gas'); bind('#lTo', 'toAddr'); bind('#lToPct', 'toPct');
  for (const k of ['qN', 'qPct', 'qSpread', 'newN', 'newPw']) on('#' + k, 'input', (e) => { launch[k] = e.target.value.trim(); if (k !== 'newPw') saveLaunch(); });
  for (const k of ['bN', 'bSol']) on('#' + k, 'input', (e) => { launch[k] = e.target.value.trim(); saveLaunch(); });
  on('#bGo', 'click', (e) => {
    e.preventDefault(); launch.bErr = '';
    const n = Math.floor(Number(launch.bN || p.room0));
    if (!(n >= 1)) launch.bErr = 'Enter how many wallets';
    else if (!solOk(launch.bSol)) launch.bErr = 'Enter how much SOL each wallet buys';
    else if (!p.ready) launch.bErr = 'Balances are still loading. Try again in a second.';
    else {
      const need = toRaw(launch.bSol, 9) * 103n / 100n + 12_000_000n;
      const can = st.wallets.map(w => w.address).filter(a => a !== launch.dev && a !== p.kol?.address && (!launch.rows[a] || launch.rows[a].mode === 'block0') && !p.rows.some(r => r.pasted && r.address === a) && BigInt(trade.bal[a] || 0) >= need).slice(0, n);
      if (can.length) {
        for (const a of launchPicked()) if (launch.rows[a].mode === 'block0') { delete launch.rows[a]; launch.order = launch.order.filter(x => x !== a); }
        for (const a of can) { launch.rows[a] = { mode: 'block0', amt: launch.bSol }; launch.order = [...launch.order.filter(x => x !== a), a]; }
        launch.onlyPicked = true;
      }
      if (can.length < n) launch.bErr = can.length ? `Only ${plural(can.length, 'free wallet')} had enough SOL (about ${fmtNum(fromRaw(need, 9))} each). Fund more to use ${n}.` : `No free wallet has the ${fmtNum(fromRaw(need, 9))} SOL this needs. Fund some first.`;
    }
    saveLaunch(); render();
  });
  bind('#lKol', 'kolAddr'); bind('#lKolSol', 'kolSol');
  on('#lKol', 'input', () => { launch.kolMsg = ''; });
  if (p.kol?.ext && !validRoomKey(launch.kolRoom)) { launch.kolRoom = newRoomKey(); saveLaunch(); }
  on('#kolCopy', 'click', (e) => { e.preventDefault(); copy(`https://orch.lol/kol/#${launch.kolRoom}`, 'Link copied. Send it to your KOL'); });
  on('#kolNew', 'click', (e) => { e.preventDefault(); launch.kolRoom = newRoomKey(); launch.kolMsg = 'New link made. The old one no longer works.'; launch.kolOk = false; saveLaunch(); render(); });
  on('#kolCheck', 'click', async (e) => {
    e.preventDefault(); if (launch.kolBusy) return;
    launch.kolBusy = true; launch.kolMsg = ''; render();
    try { await pingKol(launch.kolRoom, p.kol.address); launch.kolOk = true; launch.kolMsg = 'He\'s ready: page open and the right wallet connected.'; }
    catch (err) { launch.kolOk = false; launch.kolMsg = err.message; }
    launch.kolBusy = false; if (tab === 'blaunch') render();
  });
  wireTp();
  on('#lDev', 'change', (e) => { launch.dev = e.target.value; delete launch.rows[launch.dev]; saveLaunch(); render(); });
  // Custom CA: read the address from the pasted key right away. Kept in memory only, never saved to storage.
  on('#lMint', 'input', async (e) => {
    const v = e.target.value.trim(); launch.mintKey = v; launch.mintAddr = ''; launch.mintErr = '';
    if (v) { try { launch.mintAddr = (await mintKeypairFromSecret(v)).address; } catch (err) { launch.mintErr = 'Custom CA: ' + (/^(that looks like|paste the full|Private key is corrupted)/.test(err.message) ? err.message : 'that isn\'t a private key'); } }
    if (launch.mintKey === v) soon();
  });
  on('#lImg', 'change', (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > 3_000_000) { toast('Image is too big (keep it under 3 MB)'); return; }
    const rd = new FileReader(); rd.onload = () => { launch.image = String(rd.result); render(); }; rd.readAsDataURL(f);
  });
  on('#lOnly', 'click', () => { launch.onlyPicked = !launch.onlyPicked; render(); });
  on('#lNone', 'click', () => { launch.rows = {}; launch.order = []; saveLaunch(); render(); });
  $$('[data-pick]').forEach(cb => cb.onchange = () => {
    const a = cb.dataset.pick;
    if (cb.checked) { launch.rows[a] = { mode: 'share', amt: '' }; launch.order = [...launch.order.filter(x => x !== a), a]; }
    else { delete launch.rows[a]; launch.order = launch.order.filter(x => x !== a); }
    saveLaunch(); render();
  });
  $$('[data-mode]').forEach(sel => sel.onchange = () => { const r = launch.rows[sel.dataset.mode]; if (r) { r.mode = sel.value; r.amt = ''; saveLaunch(); render(); } });
  $$('[data-amt]').forEach(inp => { inp.oninput = () => { const r = launch.rows[inp.dataset.amt]; if (r) { r.amt = inp.value.trim(); saveLaunch(); soon(); } }; });
  const splitOver = (addrs) => {
    const tot = Number(launch.qPct), j = Math.max(0, Math.min(90, Number(launch.qSpread) || 0)) / 100;
    const w = addrs.map(() => 1 + (Math.random() * 2 - 1) * j), sum = w.reduce((a, b) => a + b, 0);
    let left = Math.round(tot * 100);
    addrs.forEach((a, i) => {
      const bps = i === addrs.length - 1 ? left : Math.floor(tot * 100 * w[i] / sum); left -= bps;
      launch.rows[a] = { mode: 'share', amt: (bps / 100).toFixed(2) };
      launch.order = [...launch.order.filter(x => x !== a), a];
    });
  };
  on('#qGo', 'click', (e) => {
    e.preventDefault(); launch.err = '';
    const n = Math.floor(Number(launch.qN)), tot = Number(launch.qPct);
    if (!(n >= 1)) launch.err = 'Enter how many wallets';
    else if (!(tot > 0 && tot <= 100)) launch.err = '% of bag must be 1 to 100';
    else {
      const already = launchPicked().filter(a => launch.rows[a].mode === 'share');
      const pool2 = [...already, ...st.wallets.map(w => w.address).filter(a => a !== launch.dev && !launch.rows[a])].slice(0, n);
      if (pool2.length < n) launch.err = `Only ${pool2.length} wallets available. Make new ones below.`;
      else { for (const a of already) if (!pool2.includes(a)) { delete launch.rows[a]; launch.order = launch.order.filter(x => x !== a); } splitOver(pool2); launch.onlyPicked = true; }
    }
    saveLaunch(); render();
  });
  on('#newGo', 'click', async (e) => {
    e.preventDefault(); if (launch.busy) return; launch.err = '';
    const n = Math.floor(Number(launch.newN));
    if (!(n >= 1 && n <= 50)) { launch.err = 'Make 1 to 50 new wallets'; return render(); }
    if (!launch.newPw) { launch.err = 'Enter your Truth password to make wallets'; return render(); }
    launch.busy = true; render();
    try {
      const r = await send({ type: 'createWallets', count: n, prefix: '$' + sym, password: launch.newPw });
      st = r; launch.newPw = ''; launch.newN = '';
      const fresh = r.createdMany.map(x => x.address);
      const prior = launchPicked().filter(a => launch.rows[a].mode === 'share');
      launch.qN = String(prior.length + fresh.length);
      splitOver([...prior, ...fresh]); launch.onlyPicked = true;
      trade.bal = null; trade.balErr = '';
      toast(`Made ${plural(n, 'wallet')} and split the bag across ${prior.length + fresh.length}. Back up their keys in Settings.`);
    } catch (err) { launch.err = err.message; }
    launch.busy = false; saveLaunch(); render();
  });
  on('#review', 'click', () => { launch.stage = 'review'; render(); });
}

// ---------------- PnL card ----------------
// A shareable image of your real PnL over a photo you choose. Opened from the coin dashboard or the PnL page.
const pnlCardData = { coin: null, all: null, day: null, month: null };
let pnlCardBg = null;
function drawPnlCard(cv, d, img) {
  const W = cv.width = 1200, H = cv.height = 675, x = cv.getContext('2d');
  x.fillStyle = '#0f0f13'; x.fillRect(0, 0, W, H);
  if (img) { const s = Math.max(W / img.width, H / img.height), w = img.width * s, h = img.height * s; x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); }
  const g = x.createLinearGradient(0, 0, W * 0.75, 0); g.addColorStop(0, 'rgba(8,8,12,.92)'); g.addColorStop(1, 'rgba(8,8,12,.25)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const font = (px, wt = 700) => { x.font = `${wt} ${px}px Inter, system-ui, -apple-system, Segoe UI, sans-serif`; };
  const up = (d.pnlUsd ?? d.pnlSol ?? 0) >= 0, col = up ? '#3ddc97' : '#ff5c7a';
  x.textBaseline = 'alphabetic';
  font(30, 800); x.fillStyle = '#ab9ff2'; x.fillText('Truth', 64, 86);
  font(22, 500); x.fillStyle = 'rgba(255,255,255,.6)'; x.fillText(d.sub || '', 64 + x.measureText('Truth').width + 62, 86);
  font(64, 800); x.fillStyle = '#fff'; x.fillText(d.title, 64, 196);
  const big = d.pnlUsd != null ? (up ? '+' : '−') + '$' + Math.abs(d.pnlUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : (up ? '+' : '−') + Math.abs(d.pnlSol || 0).toFixed(3) + ' SOL';
  font(big.length > 12 ? 104 : 132, 800); x.fillStyle = col; x.fillText(big, 60, 356);
  font(40, 700);
  const line = [d.pnlUsd != null && d.pnlSol != null ? `${d.pnlSol >= 0 ? '+' : '−'}${Math.abs(d.pnlSol).toFixed(3)} SOL` : '', d.pct != null ? `${d.pct >= 0 ? '+' : '−'}${Math.abs(d.pct).toFixed(1)}%` : ''].filter(Boolean).join('   ·   ');
  x.fillText(line, 64, 424);
  let cx = 64;
  for (const [k, v] of d.stats || []) {
    font(20, 500); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillText(k.toUpperCase(), cx, 528);
    font(32, 700); x.fillStyle = '#fff'; x.fillText(v, cx, 572);
    cx += Math.max(x.measureText(v).width, 150) + 56;
  }
  font(20, 500); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillText((d.foot || new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })), 64, 632);
}
function loadImg(src) { return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
async function openPnlCard(which) {
  const d = pnlCardData[which]; if (!d) { toast('No PnL to show yet'); return; }
  document.getElementById('pnlcard')?.remove();
  const o = document.createElement('div'); o.id = 'pnlcard'; o.className = 'pnlcard';
  o.innerHTML = `<div class="pnlcard-in" role="dialog" aria-modal="true" aria-label="PnL card"><canvas id="pcCv"></canvas>
    <div class="actions"><label class="btn">Choose photo<input type="file" id="pcFile" accept="image/*" hidden></label><button class="btn primary" id="pcSave">Save image</button><button class="btn" id="pcCopy">Copy image</button><button class="btn" id="pcClose">Close</button></div></div>`;
  document.body.appendChild(o);
  const cv = o.querySelector('#pcCv');
  const paint = async () => drawPnlCard(cv, d, pnlCardBg || (pnlCardBg = await loadImg(store.get('pnlBg', '') || 'images/bg.jpg')));
  await paint();
  const close = () => o.remove();
  o.addEventListener('click', (e) => { if (e.target === o) close(); });
  o.querySelector('#pcClose').onclick = close;
  o.querySelector('#pcFile').onchange = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = async () => {
      const img = await loadImg(String(rd.result)); if (!img) { toast('Couldn\'t read that image'); return; }
      // Keep a small copy so it's there next time.
      const c = document.createElement('canvas'), s = Math.min(1, 1400 / Math.max(img.width, img.height));
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      store.set('pnlBg', c.toDataURL('image/jpeg', 0.82)); pnlCardBg = img; paint();
    };
    rd.readAsDataURL(f);
  };
  o.querySelector('#pcSave').onclick = () => cv.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `pnl-${d.title.replace(/[^a-z0-9]+/gi, '') || 'truth'}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }, 'image/png');
  o.querySelector('#pcCopy').onclick = () => cv.toBlob(async (b) => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); toast('Image copied'); } catch { toast('Couldn\'t copy. Use Save image.'); } }, 'image/png');
}
document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-pnlcard]'); if (b) { e.preventDefault(); openPnlCard(b.dataset.pnlcard); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.getElementById('pnlcard')?.remove(); });

// ---------------- Coin dashboard (trading desk) ----------------
// Coin list on the left, candle chart and wallet table in the middle, trade panel on the right.
const coin = { data: null, loading: false, err: '', cs: 15000, vis: 90, off: 0, cw: 8, ca: '', side: 'sell', buySol: '0.1', anyPct: '', via: store.get('cdVia', true), conTo: '', conPct: '100', conBusy: false, rKind: 'pnl', rLevel: '', rPct: '50', cost: '', busy: false, timer: null, sel: new Set(), hideEmpty: false, nuke: 0, tabs: 'wallets', key: '' };
// Live trades on the coin desk: read from your RPC while the desk is open.
const ct = { mint: null, stop: null, list: [], status: '', mine: store.get('ctMine', false), raf: 0, bagT: 0, chartRaf: 0, loadingOlder: false, show: 150 };
const fmtCompact = (x) => x == null || !isFinite(x) ? '–' : '$' + (x >= 1e6 ? (x / 1e6).toFixed(2) + 'M' : x >= 1e3 ? (x / 1e3).toFixed(x >= 1e5 ? 0 : 1) + 'K' : x.toFixed(0));
const sgnSol = (x) => x == null ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(3) + ' SOL';
// What the desk's layout depends on. When only the price, P&L or chart moved, the desk updates those in place
// instead of rebuilding the whole page every 3 seconds (the rebuild is what made selling feel stuck).
const coinKey = (d) => { const c = d?.cd; if (!c) return 'none:' + (d?.list || []).length; const j = st?.jobs?.buy;
  return JSON.stringify([c.mint, c.state, c.msg, c.wallets, c.holdings, c.sol, c.rawTotal, c.costLamports, c.realizedLamports, c.claimedLamports, (c.events || []).length, c.rules, c.dev, c.migrated, (d.list || []).map(x => x.mint + Math.round(x.pnlPct || 0)), j && [j.startedAt, j.done]]); };
async function loadCoin() {
  if (coin.loading) return; coin.loading = true;
  try { coin.data = await send({ type: 'cdGet' }); } catch (e) { coin.err = e.message; }
  coin.loading = false;
  if (tab !== 'bcoin' || page) return;
  const k = coinKey(coin.data);
  if (k === coin.key && $('#cdChart') && !coin.err) { coinLight(); return; }
  coin.key = k; renderWhenIdle();
}
function coinLight() {
  const cd = coin.data?.cd; if (!cd) return;
  drawCoinChart();
  const set = (id, txt, cls) => { const el = document.getElementById(id); if (el) { el.textContent = txt; if (cls != null) el.className = 'num ' + cls; } };
  const usd = (x) => cd.solUsd && x != null ? x * cd.solUsd : null;
  set('cdsMcap', cd.mcapUsd != null ? fmtCompact(cd.mcapUsd) : cd.mcapSol != null ? cd.mcapSol.toFixed(1) + ' SOL' : '–');
  set('cdsPrice', cd.mcapUsd != null ? fmtPrice(cd.mcapUsd / 1e9) : '–');
  set('cdsCurve', cd.migrated ? 'Graduated' : cd.curvePct != null ? cd.curvePct.toFixed(0) + '%' : '–');
  set('cdsPnl', usd(cd.pnlSol) != null ? signed(usd(cd.pnlSol)) : sgnSol(cd.pnlSol), tone(cd.pnlSol));
  set('cdsPnlSub', cd.pnlPct != null ? (cd.pnlPct > 0 ? '+' : '') + cd.pnlPct.toFixed(1) + '%' : '', tone(cd.pnlSol));
  set('cdsHold', cd.fillSol != null ? (usd(cd.fillSol) != null ? fmtUsd(usd(cd.fillSol)) : cd.fillSol.toFixed(3)) : '–');
  coinSellPrev();
  paintHolders();
}
function coinPoll() {
  clearTimeout(coin.timer);
  coin.timer = setTimeout(async () => { if (tab !== 'bcoin') { stopCoinTrades(); return; } if (page || document.hidden) return coinPoll(); await loadCoin(); coinPoll(); }, 3000);
}
// Candles built from the market cap samples Truth takes every 3 seconds. Drag to move through time, scroll to
// zoom, double-click to jump back to now.
const CD_STEPS = [['9s', 9000], ['15s', 15000], ['1m', 60000], ['5m', 300000]];
function drawCoinChart() {
  const el = document.getElementById('cdChart'), cd = coin.data?.cd;
  if (!el || !cd) return;
  // Every trade's market cap (exact, from the curve or pool in that transaction) plus Truth's own 3-second
  // samples. Once trades are in they lead (the price only moves on a trade, and after graduation the samples
  // come from a price API that lags); the samples fill in the time before the first trade loaded.
  const tp = ct.mint === cd.mint ? ct.list.filter(t => t.mc != null).map(t => [t.at, t.mc, cd.solUsd ? t.mc * cd.solUsd : null]) : [];
  let base = coin.data.pts || [];
  if (cd.migrated && tp.length) { let t0 = Infinity; for (const p of tp) if (p[0] < t0) t0 = p[0]; base = base.filter(p => p[0] < t0); }
  const pts = tp.length ? [...base, ...tp].sort((a, b) => a[0] - b[0]) : base;
  const usd = pts.length > 0 && pts.every(p => p[2] != null), val = (p) => usd ? p[2] : p[1];
  const step = coin.cs, cs = [];
  for (const p of pts) {
    const v = val(p); if (v == null) continue;
    const k = Math.floor(p[0] / step), c = cs[cs.length - 1];
    if (c && c.k === k) { c.h = Math.max(c.h, v); c.l = Math.min(c.l, v); c.c = v; }
    else cs.push({ k, o: c ? c.c : v, h: Math.max(v, c ? c.c : v), l: Math.min(v, c ? c.c : v), c: v });
  }
  if (cs.length < 2) { el.innerHTML = '<div class="cd-empty">Collecting price… candles appear within a few seconds.</div>'; return; }
  const W = Math.max(320, el.clientWidth || 900), H = Math.max(220, el.clientHeight || 460), PR = 74, PB = 24, PT = 12;
  coin.vis = Math.min(400, Math.max(15, coin.vis));
  coin.off = Math.min(Math.max(0, cs.length - 4), Math.max(0, coin.off));
  const vis = Math.round(coin.vis), lastI = cs.length - 1 - Math.round(coin.off), firstI = lastI - vis + 1 + Math.min(6, Math.round(vis * 0.08)) * (coin.off < 0.5 ? 1 : 0);
  const cw = (W - PR) / vis; coin.cw = cw;
  const view = cs.map((c, i) => ({ ...c, i })).filter(c => c.i >= firstI && c.i <= lastI);
  let lo = Math.min(...view.map(c => c.l)), hi = Math.max(...view.map(c => c.h));
  // Average buy line: SOL in ÷ share of supply held, while nothing has been sold yet.
  const held = Number(cd.rawTotal || 0) / 1e15, cost = Number(cd.costLamports) / 1e9;
  let avg = held > 0 && cost > 0 && !Number(cd.realizedLamports) ? cost / held * (usd ? (cd.solUsd || 0) : 1) : null;
  if (avg && (avg > hi * 2.5 || avg < lo / 2.5)) avg = null;
  if (avg) { lo = Math.min(lo, avg); hi = Math.max(hi, avg); }
  const pad = (hi - lo) * 0.1 || hi * 0.02; lo -= pad; hi += pad;
  const X = (i) => (i - firstI + 0.5) * cw, Y = (v) => PT + (H - PT - PB) * (1 - (v - lo) / (hi - lo));
  const span = hi - lo;
  const ax = usd ? (v) => v >= 1e6 ? '$' + (v / 1e6).toFixed(span < 2e5 ? 3 : 2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(span < 800 ? 3 : span < 8000 ? 2 : 1) + 'K' : '$' + v.toFixed(span < 20 ? 2 : 0) : (x) => x.toFixed(span < 1 ? 3 : 1);
  const grid = [0, 1, 2, 3, 4].map(i => { const v = lo + (hi - lo) * (i + 0.5) / 5; return `<line x1="0" x2="${W - PR}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${W - PR + 8}" y="${Y(v) + 4}" class="cd-tx">${ax(v)}</text>`; }).join('');
  const bw = Math.max(1, Math.min(cw * 0.7, 18));
  const bars = view.map(c => { const col = c.c >= c.o ? 'var(--gain)' : 'var(--loss)', y1 = Y(Math.max(c.o, c.c)), y2 = Y(Math.min(c.o, c.c)); return `<line x1="${X(c.i)}" x2="${X(c.i)}" y1="${Y(c.h)}" y2="${Y(c.l)}" stroke="${col}"/><rect x="${X(c.i) - bw / 2}" y="${y1}" width="${bw}" height="${Math.max(1, y2 - y1)}" fill="${col}"/>`; }).join('');
  const now = cs[cs.length - 1], ncol = now.c >= now.o ? 'var(--gain)' : 'var(--loss)', ny = Math.min(H - PB, Math.max(PT, Y(now.c)));
  const marks = (cd.events || []).map(e => {
    const c = view.find(x => x.k === Math.floor(e.at / step)); if (!c) return '';
    const buy = e.kind === 'buy', y = buy ? Y(c.l) + 14 : Y(c.h) - 14;
    return `<g><circle cx="${X(c.i)}" cy="${y}" r="9" fill="${buy ? 'var(--gain)' : 'var(--loss)'}"/><text x="${X(c.i)}" y="${y + 4}" text-anchor="middle" class="cd-mk">${buy ? 'B' : 'S'}</text><title>${buy ? 'Bought' : `Sold ${e.pct}%`}${e.sol != null ? ' · ' + e.sol.toFixed(3) + ' SOL' : ''}</title></g>`;
  }).join('');
  const tl = (k) => new Date(k * step).toLocaleTimeString([], step < 60000 ? { hour: 'numeric', minute: '2-digit', second: '2-digit' } : { hour: 'numeric', minute: '2-digit' });
  let lastX = -999;
  const times = [...new Set([0.08, 0.36, 0.64, 0.92].map(f => Math.min(view.length - 1, Math.round((view.length - 1) * f))))].map(ix => { const c = view[ix], px = c ? Math.min(W - PR - 46, Math.max(46, X(c.i))) : 0; if (!c || px - lastX < 110) return ''; lastX = px; return `<text x="${px}" y="${H - 7}" text-anchor="middle" class="cd-tx">${tl(c.k)}</text>`; }).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Market cap candles. Drag to move, scroll to zoom.">
    ${grid}${bars}
    ${avg ? `<line x1="0" x2="${W - PR}" y1="${Y(avg)}" y2="${Y(avg)}" stroke="var(--warn)" stroke-dasharray="6 4"/><text x="8" y="${Y(avg) - 5}" class="cd-tx" fill="var(--warn)">Average buy</text>` : ''}
    <line x1="0" x2="${W - PR}" y1="${ny}" y2="${ny}" stroke="${ncol}" stroke-dasharray="2 3"/>
    <rect x="${W - PR}" y="${ny - 10}" width="${PR}" height="20" fill="${ncol}"/><text x="${W - PR + 8}" y="${ny + 4}" class="cd-tx" fill="#000" font-weight="700">${ax(now.c)}</text>
    ${marks}${times}</svg>${coin.off >= 0.5 ? '<button class="btn sm cd-now" id="cdNow">Back to now</button>' : ''}`;
}
let cdDrag = null;
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest?.('#cdNow')) { coin.off = 0; drawCoinChart(); return; }
  const c = e.target.closest?.('#cdChart'); if (!c || e.button) return;
  cdDrag = { x: e.clientX, off: coin.off }; e.preventDefault();
});
window.addEventListener('pointermove', (e) => { if (!cdDrag) return; coin.off = cdDrag.off + (e.clientX - cdDrag.x) / (coin.cw || 8); drawCoinChart(); });
window.addEventListener('pointerup', () => { cdDrag = null; });
document.addEventListener('wheel', (e) => { if (!e.target.closest?.('#cdChart')) return; e.preventDefault(); coin.vis *= e.deltaY > 0 ? 1.15 : 0.87; drawCoinChart(); }, { passive: false });
document.addEventListener('dblclick', (e) => { if (!e.target.closest?.('#cdChart')) return; coin.off = 0; coin.vis = 90; drawCoinChart(); });
window.addEventListener('resize', () => { if (tab === 'bcoin') drawCoinChart(); });
// The line under the sell buttons: tokens and SOL (and $) a sell would move. Without a button it shows the
// whole bag of the wallets the buttons act on.
function coinSellPrev(btn) {
  const el = document.getElementById('cdPrev'), P = coin.prev; if (!el || !P) return;
  const { sellSet, rawOf, perTok, dec, usdTxt, sup, cd } = P;
  const total = (list) => list.reduce((t, a) => t + Number(rawOf(a)), 0);
  let raw = 0, who = sellSet.length, what = '';
  const d = btn?.dataset || {};
  if (d.sq) { raw = Number(rawOf(d.a)) * Number(d.sq) / 100; who = 1; what = `${d.sq}% of ${nameOf(d.a)}'s bag`; }
  else if (d.allp) { raw = total(sellSet) * Number(d.allp) / 100; what = `${d.allp}% of each bag`; }
  else if (d.sp) { const list = d.grp === 'dev' ? [cd.dev] : sellSet; who = list.length; raw = d.sp === 'max' ? total(list) : Math.min(total(list), Number(d.sp) / 100 * 1e9 * 10 ** dec); what = d.sp === 'max' ? 'everything' : `${d.sp}% of supply`; }
  else if (btn?.id === 'cdAnyGo') { const p = Math.min(100, Number(document.getElementById('cdAnyPct')?.value ?? coin.anyPct) || 0); raw = total(sellSet) * p / 100; what = p ? `${p}% of each bag` : ''; }
  else if (btn?.id === 'cdNuke') { const list = cd.wallets.filter(a => rawOf(a) > 0n); who = list.length; raw = total(list); what = 'everything'; }
  else { raw = total(sellSet); what = 'all of it'; }
  if (!raw || !what) { el.innerHTML = sellSet.length ? '' : '<span class="sub">Nothing to sell</span>'; return; }
  const sol = raw * perTok;
  el.innerHTML = `<span class="sub">${btn ? 'This sells' : 'Holding'}</span> <b class="num">${fmtTok(raw, dec)}</b> <span class="sub">tokens</span> · <b class="num">≈${sol.toFixed(3)} SOL</b>${usdTxt(sol) ? ` <span class="sub">${usdTxt(sol)}</span>` : ''}<span class="sub"> · ${sup(BigInt(Math.round(raw))).toFixed(2)}% of supply${btn ? ` · ${esc(what)}${who > 1 ? ` from ${plural(who, 'wallet')}` : ''}` : ''}</span>`;
}
// Live trades: every buy and sell of the coin, yours marked. Started with the desk, stopped when you leave it.
function stopCoinTrades() { ct.stop?.(); ct.stop = null; ct.mint = null; }
function startCoinTrades(cd) {
  if (ct.mint === cd.mint && ct.stop) return;
  stopCoinTrades(); ct.list = []; ct.sigs = new Set(); ct.status = ''; ct.mint = cd.mint; ct.show = 150; ct.startAt = Date.now();
  const rpcUrl = st.settings?.rpc; if (!rpcUrl) return;
  const m = cd.mint;
  ct.stop = watchTrades({ rpcUrl, mint: m,
    onMove: () => { if (ct.mint === m) ct.moveAt = Date.now(); },
    onTrade: (t) => {
      if (ct.mint === m) ct.moveAt = Date.now();
      if (ct.mint !== m || ct.sigs.has(t.sig)) return;
      ct.sigs.add(t.sig);
      t.got = Date.now();
      // The list is always newest first, so find this trade's place instead of sorting everything again.
      let lo = 0, hi = ct.list.length; while (lo < hi) { const k = (lo + hi) >> 1, x = ct.list[k]; if ((t.slot - x.slot || t.at - x.at) > 0) hi = k; else lo = k + 1; }
      ct.list.splice(lo, 0, t); while (ct.list.length > 5000) ct.sigs.delete(ct.list.pop().sig);
      if (t.mc != null) chartSoon();
      // One of your wallets traded: pull fresh bags now rather than on the next tick.
      if (coin.data?.cd?.wallets?.includes(t.trader) && Date.now() - t.at < 120000) { clearTimeout(ct.bagT); ct.bagT = setTimeout(() => loadCoin(), 700); }
      if (!ct.raf) ct.raf = setTimeout(() => { ct.raf = 0; if (!document.hidden) paintCoinTrades(); }, 300);
    },
    onStatus: (s) => { ct.status = s; paintCoinTrades(true); } });
}
// Holders in a dollar range (default $50–$300): every wallet holding the coin, read from your RPC, valued at the
// current market cap. Your own wallets and pools / the bonding curve (program accounts) are left out.
const hd = { mint: null, raw: null, dec: 6, at: 0, busy: false, err: '', min: store.get('hdMin', 50), max: store.get('hdMax', 300), timer: 0, total: 0 };
async function loadHolders(cd, force) {
  const rpcUrl = st.settings?.rpc; if (!rpcUrl || !cd?.mint || hd.busy) return;
  if (hd.mint !== cd.mint) { hd.mint = cd.mint; hd.raw = null; hd.err = ''; }
  // Nobody traded or moved the coin since the last read (the live feed is on and saw nothing): the list is the same, so it waits up to 5 minutes.
  const still = ct.mint === cd.mint && ct.status === 'live' && !(ct.moveAt > hd.at - 5000);
  if (!force && hd.raw && Date.now() - hd.at < (still ? 300000 : 60000)) return;
  hd.busy = true; paintHolders();
  try {
    const get = (prog, extra) => rpcCall(rpcUrl, 'getProgramAccounts', [prog, { encoding: 'base64', commitment: 'confirmed', dataSlice: { offset: 32, length: 40 }, filters: [...extra, { memcmp: { offset: 0, bytes: cd.mint } }] }], 3).catch(e => ({ err: e }));
    // The first read asks both token programs, after that only the one the coin lives on (10 credits each).
    const on = hd.prog?.[cd.mint], [a, b] = await Promise.all([on === 2 ? [] : get(TOKEN_PROGRAM, [{ dataSize: 165 }]), on === 1 ? [] : get(TOKEN_2022_PROGRAM, [])]);
    if (!on && Array.isArray(a) && Array.isArray(b) && !a.length !== !b.length) (hd.prog ||= {})[cd.mint] = a.length ? 1 : 2;
    if ((a?.err && (b?.err || on)) || (b?.err && on)) throw a.err || b.err;
    const by = new Map();
    for (const acc of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
      const d = Uint8Array.from(atob(acc.account.data[0]), c => c.charCodeAt(0)); if (d.length < 40) continue;
      let amt = 0n; for (let i = 7; i >= 0; i--) amt = (amt << 8n) | BigInt(d[32 + i]);
      if (!amt) continue;
      const ob = d.slice(0, 32), o = b58enc(ob);
      const prev = by.get(o); by.set(o, { o, pda: prev ? prev.pda : !isOnCurve(ob), raw: (prev?.raw || 0n) + amt });
    }
    hd.raw = [...by.values()]; hd.total = hd.raw.filter(h => !h.pda).length; hd.at = Date.now(); hd.err = '';
  } catch (e) { hd.err = e.message || 'RPC error'; }
  hd.busy = false; paintHolders();
}
function hdRows() {
  const cd = coin.data?.cd; if (!cd || !hd.raw || hd.mint !== cd.mint) return null;
  const perRawUsd = cd.mcapUsd != null ? cd.mcapUsd / 1e9 / 10 ** hd.dec : null; if (perRawUsd == null) return null;
  const mine = new Set([...(cd.wallets || []), ...st.wallets.map(w => w.address)]);
  const lo = Number(hd.min) || 0, hi = Number(hd.max) || Infinity;
  return hd.raw.filter(h => !h.pda && !mine.has(h.o)).map(h => ({ ...h, usd: Number(h.raw) * perRawUsd, pct: Number(h.raw) / 1e15 * 100 }))
    .filter(h => h.usd >= lo && h.usd <= hi).sort((x, y) => y.usd - x.usd);
}
function hdHtml() {
  return `<div class="ct-box hd-box"><div class="ct-head"><b>Holders</b>
      <span class="inline hd-range">$<input id="hdMin" type="number" min="0" step="10" value="${esc(String(hd.min))}" aria-label="Lowest value in dollars"> to $<input id="hdMax" type="number" min="0" step="10" value="${esc(String(hd.max))}" aria-label="Highest value in dollars"></span>
      <span class="sub grow" id="hdSum"></span><button class="btn sm" id="hdCopy">Copy addresses</button><button class="btn icon ghost" id="hdRf" title="Refresh holders" aria-label="Refresh holders">${I.refresh}</button></div>
    <div class="cdx-table ct-list hd-list" id="hdList"></div></div>`;
}
function paintHolders() {
  const box = document.getElementById('hdList'), sum = document.getElementById('hdSum'); if (!box) return;
  const rows = hdRows(), cd = coin.data?.cd;
  if (sum) sum.textContent = hd.err ? 'Couldn\'t read holders: ' + hd.err : rows ? `${rows.length} of ${hd.total} holders · ${fmtUsd(rows.reduce((t, h) => t + h.usd, 0))} between them${hd.busy ? ' · refreshing…' : ` · ${ago(hd.at)}`}` : hd.busy ? 'Reading holders…' : cd?.mcapUsd == null ? 'Waiting for the price…' : '';
  if (!rows) { box.innerHTML = `<div class="ct-empty sub">${hd.err ? 'Check the RPC in Settings.' : 'Reading every holder of this coin…'}</div>`; return; }
  const keep = box.scrollTop;
  box.innerHTML = rows.length ? rows.slice(0, 500).map((h, i) => `<a class="hd-r" href="https://solscan.io/account/${esc(h.o)}" target="_blank" rel="noopener">
      <span class="sub num">${i + 1}</span><span class="mono trunc">${esc(h.o)}</span><b class="num">${fmtUsd(h.usd)}</b><span class="num sub">${h.pct.toFixed(3)}%</span><span class="num sub">${fmtTok(Number(h.raw), hd.dec)}</span></a>`).join('')
    : `<div class="ct-empty sub">No holders between $${esc(String(hd.min))} and $${esc(String(hd.max))} right now.</div>`;
  box.scrollTop = keep;
}
document.addEventListener('input', (e) => {
  if (e.target.id !== 'hdMin' && e.target.id !== 'hdMax') return;
  hd[e.target.id === 'hdMin' ? 'min' : 'max'] = e.target.value; store.set(e.target.id, e.target.value); paintHolders();
});
document.addEventListener('click', (e) => {
  if (e.target.closest?.('#hdRf')) { loadHolders(coin.data?.cd, true); return; }
  if (e.target.closest?.('#hdCopy')) { const r = hdRows() || []; if (!r.length) { toast('No holders to copy'); return; } navigator.clipboard.writeText(r.map(h => h.o).join('\n')).then(() => toast(`Copied ${plural(r.length, 'address', 'addresses')}`)); }
});
setInterval(() => { if (away() || tab !== 'bcoin' || page) return; const cd = coin.data?.cd; if (cd && document.getElementById('hdList')) loadHolders(cd); }, 5000);
// The live trade feed is paid for by the megabyte, so it stops while you are away (see lib/meter.js) and comes back with you.
const away = () => document.hidden || !!globalThis.__helAway?.();
window.addEventListener('hel-away', () => stopCoinTrades());
window.addEventListener('hel-back', () => { if (tab === 'bcoin' && !page && coin.data?.cd) startCoinTrades(coin.data.cd); });
// Redraw the chart at most 5 times a second, never mid-drag (the drag draws it).
function chartSoon() { if (ct.chartRaf) return; ct.chartRaf = setTimeout(() => { ct.chartRaf = 0; if (!cdDrag && !document.hidden) drawCoinChart(); }, 200); }
function paintCoinTrades(headOnly) {
  const stEl = document.getElementById('ctSt');
  if (stEl) { const s = ct.status; stEl.className = 'ct-st ' + (s === 'live' ? 'on' : s.startsWith('error') ? 'bad' : ''); stEl.title = s.startsWith('error') ? s.slice(7) : s === 'polling' ? 'Checked every 2 seconds' : 'Live from your RPC'; }
  const sum = document.getElementById('ctSum'), box = document.getElementById('ctList');
  const cd = coin.data?.cd, mine = new Set(cd?.wallets || []), allW = new Set(st.wallets.map(w => w.address));
  const isMine = (a) => mine.has(a) || allW.has(a);
  if (sum) {
    const recent = ct.list.filter(t => Date.now() - t.at < 300000), b = recent.filter(t => t.side === 'buy'), sl = recent.filter(t => t.side === 'sell');
    sum.textContent = ct.status.startsWith('error') ? 'Couldn\'t read trades from your RPC' : recent.length ? `Last 5 min: ${b.length} buys · ${b.reduce((x, t) => x + t.sol, 0).toFixed(2)} SOL in, ${sl.length} sells · ${sl.reduce((x, t) => x + t.sol, 0).toFixed(2)} SOL out` : ct.status ? 'Waiting for trades…' : 'Connecting…';
  }
  if (headOnly || !box) return;
  const all = ct.list.filter(t => !ct.mine || isMine(t.trader)), rows = all.slice(0, ct.show), usd = cd?.solUsd;
  // Only rows that are new or changed are built; the rest stay in the page, so your scroll position and clicks hold.
  const old = ct.rows || new Map(), now = new Map(); let at = box.firstChild;
  const put = (k, sig, build) => {   // sig: everything the row's text depends on
    let r = old.get(k); if (!r || r.sig !== sig) { const b = document.createElement('template'); b.innerHTML = build(); r = { sig, el: b.content.firstElementChild }; }
    now.set(k, r); if (r.el === at) at = at.nextSibling; else box.insertBefore(r.el, at); return r.el;
  };
  for (const t of rows) {
    const me = isMine(t.trader), name = me ? nameOf(t.trader) : '', el = put(t.sig, name + '|' + usd, () => `<a class="ct-r" href="https://solscan.io/tx/${esc(t.tx || t.sig)}" target="_blank" rel="noopener">
      <span class="sub ago" data-at="${esc(t.at)}"></span><b class="ct-sd">${t.side === 'buy' ? 'Buy' : 'Sell'}</b>${appBadge(t.app, esc)}
      <span class="trunc ct-who">${me ? `<b>${esc(name)}</b>` : `<span class="mono">${esc(short(t.trader))}</span>`}</span>
      <span class="num">${t.sol.toFixed(3)} SOL</span><span class="num sub">${usd ? fmtUsd(t.sol * usd) : ''}</span><span class="num sub">${fmtTok(t.tok, t.dec)}</span></a>`);
    const cls = `ct-r ${t.side}${me ? ' me' : ''}${t.got - ct.startAt > 5000 && Date.now() - t.got < 1500 ? ' new' : ''}`, ago = agoShort(t.at), a = el.querySelector('.ago');
    if (el.className !== cls) el.className = cls;
    if (a.textContent !== ago) a.textContent = ago;
  }
  const tail = rows.length ? (all.length > rows.length ? `<button class="btn sm ct-more" data-ctmore="show">Show ${Math.min(300, all.length - rows.length)} more · ${all.length - rows.length} loaded</button>`
        : ct.stop && !ct.stop.atEnd() ? `<button class="btn sm ct-more" data-ctmore="older" ${ct.loadingOlder ? 'disabled' : ''}>${ct.loadingOlder ? 'Loading older trades…' : 'Load older trades'}</button>` : ct.list.length ? '<div class="ct-empty sub">Start of this coin\'s trades</div>' : '')
    : `<div class="ct-empty sub">${ct.list.length ? 'None of your wallets in the trades loaded so far.' : ct.status.startsWith('error') ? 'Couldn\'t read trades. Check the RPC in Settings.' : 'Loading trades…'}</div>`;
  if (tail) put('tail', tail, () => tail);
  while (at) { const n = at.nextSibling; at.remove(); at = n; }
  ct.rows = now;
}
// "Show more" pages through trades already loaded; "Load older" reads the next page of history from the RPC.
document.addEventListener('click', async (e) => {
  const b = e.target.closest?.('[data-ctmore]'); if (!b) return;
  e.preventDefault();
  if (b.dataset.ctmore === 'show') { ct.show += 300; paintCoinTrades(); return; }
  if (ct.loadingOlder || !ct.stop?.older) return;
  ct.loadingOlder = true; paintCoinTrades();
  try { await ct.stop.older(300); } catch (err) { toast('Couldn\'t load older trades: ' + err.message); }
  // the transactions are read in the background; give them a moment, then show everything loaded so far
  setTimeout(() => { ct.loadingOlder = false; ct.show = Math.max(ct.show, ct.list.length); paintCoinTrades(); }, 2500);
});
setInterval(() => { if (document.hidden || tab !== 'bcoin') return; document.querySelectorAll('#ctList .ago').forEach(el => { el.textContent = agoShort(Number(el.dataset.at)); }); paintCoinTrades(true); }, 3000);
function viewCoin() {
  const v = $('#view');
  if (!coin.data && !coin.err) { v.innerHTML = '<div class="sk big"></div><div class="sk row"></div>'; loadCoin(); setTimeout(loadCoin, 900); coinPoll(); return; }
  coinPoll();
  v.classList.add('wide');
  const cd = coin.data?.cd, list = coin.data?.list || [];
  const coinsHtml = `<div class="cdx-coins"><div class="sgl">Your coins</div>
    ${cd ? `<button class="cdx-coin active"><b>$${esc(cd.symbol || short(cd.mint))}</b><span class="badge on">Live</span></button>` : ''}
    ${list.map(c => `<button class="cdx-coin" data-sw="${esc(c.mint)}"><b>$${esc(c.symbol || short(c.mint))}</b><span class="sub ${tone(c.pnlPct)}">${c.pnlPct != null ? (c.pnlPct > 0 ? '+' : '') + c.pnlPct.toFixed(0) + '%' : ''}</span><span class="cdx-x" data-fg="${esc(c.mint)}" title="Remove from list">×</span></button>`).join('')}
    <div class="cdx-add"><input id="cdCa" value="${esc(coin.ca)}" placeholder="Paste a CA" autocomplete="off" aria-label="Coin address"><button class="btn sm" id="cdStart">Watch</button></div>
    <button class="btn sm" data-go="blaunch" id="cdLaunch">+ New launch</button></div>`;
  const wireCoins = () => {
    on('#cdCa', 'input', (e) => { coin.ca = e.target.value.trim(); });
    on('#cdStart', 'click', async () => { if (!isAddress(coin.ca)) { toast('Paste a valid coin address'); return; } try { st = await send({ type: 'cdStart', mint: coin.ca }); coin.ca = ''; coin.sel = new Set(); coin.data = null; coin.err = ''; } catch (e) { coin.err = e.message; } render(); });
    on('#cdLaunch', 'click', () => go({ tab: 'blaunch' }));
    $$('[data-sw]').forEach(b => b.onclick = async (e) => {
      if (e.target.closest('[data-fg]')) { st = await send({ type: 'cdForget', mint: e.target.closest('[data-fg]').dataset.fg }); coin.data = null; return render(); }
      try { st = await send({ type: 'cdSwitch', mint: b.dataset.sw }); coin.sel = new Set(); coin.data = null; coin.err = ''; } catch (err) { toast(err.message); } render();
    });
  };
  if (!cd) {
    v.innerHTML = `<div class="cdx">${coinsHtml}<div class="cdx-main"><div class="empty"><b>No coin on the desk</b>Launch one and it opens here by itself, or paste a coin address on the left and click Watch.${coin.err ? `<p class="err">${esc(coin.err)}</p>` : ''}</div></div></div>`;
    wireCoins(); return;
  }
  const pts = coin.data.pts || [], dec = cd.decimals ?? 6;
  const rawOf = (a) => BigInt(cd.holdings?.[a] || 0), solOf = (a) => Number(cd.sol?.[a] || 0) / 1e9;
  const sup = (r) => Number(BigInt(r) * 1_000_000n / 1_000_000_000_000_000n) / 10000;
  const raw = BigInt(cd.rawTotal || 0);
  const cost = Number(cd.costLamports) / 1e9, realized = Number(cd.realizedLamports) / 1e9;
  const job = st.jobs?.buy, busy = !!(job && !job.done);
  const holders = cd.wallets.filter(a => rawOf(a) > 0n);
  const others = holders.filter(a => a !== cd.dev), devHolds = cd.dev && rawOf(cd.dev) > 0n;
  const perTok = raw > 0n && cd.fillSol ? cd.fillSol / Number(raw) : (cd.mcapSol || 0) / 1e15;
  for (const a of [...coin.sel]) if (!cd.wallets.includes(a)) coin.sel.delete(a);
  const picked = [...coin.sel];
  const sellSet = picked.length ? picked.filter(a => rawOf(a) > 0n) : others.length ? others : holders;
  const rows = [...cd.wallets].sort((a, b) => (a === cd.dev ? -1 : b === cd.dev ? 1 : 0) || Number(rawOf(b) - rawOf(a)) || solOf(b) - solOf(a)).filter(a => !coin.hideEmpty || rawOf(a) > 0n || a === cd.dev);
  const rules = cd.rules || [];
  const ruleTxt = (r) => `${r.kind === 'pnl' ? `Profit ≥ +${r.level}%` : r.kind === 'mcap' ? `Mcap ≥ ${fmtCompact(r.level)}` : `Loss ≥ −${r.level}%`} → sell ${r.sellPct}%`;
  if (!coin.conTo || !cd.wallets.includes(coin.conTo)) coin.conTo = [...cd.wallets].sort((a, b) => solOf(b) - solOf(a))[0] || '';
  const conTo = coin.conTo, conSrc = (picked.length ? picked : cd.wallets).filter(a => a !== conTo && rawOf(a) > 0n);
  const supBtns = (grp, on) => `<div class="cdx-sup">${['0.1', '0.5', '1', '5'].map(x => `<button data-sp="${x}" data-grp="${grp}" ${on && !busy ? '' : 'disabled'}>${x}%</button>`).join('')}<button data-sp="max" data-grp="${grp}" ${on && !busy ? '' : 'disabled'}>MAX</button></div>`;
  const stat = (k, val, cls = '', sub = '', id = '') => `<div class="cdx-stat"><span>${k}</span><b class="num ${cls}"${id ? ` id="${id}"` : ''}>${val}</b>${sub || id ? `<i class="num ${cls}"${id ? ` id="${id}Sub"` : ''}>${sub}</i>` : ''}</div>`;
  const usdOf = (sol) => cd.solUsd && sol != null ? sol * cd.solUsd : null;
  const usdTxt = (sol, sgn = false) => { const u = usdOf(sol); return u == null ? '' : sgn ? signed(u) : fmtUsd(u); };
  pnlCardData.coin = { title: '$' + (cd.symbol || short(cd.mint)), sub: 'Coin PnL', pnlUsd: usdOf(cd.pnlSol), pnlSol: cd.pnlSol, pct: cd.pnlPct,
    stats: [['Bought', cost.toFixed(2) + ' SOL'], ['Sold', realized.toFixed(2) + ' SOL'], ['Holding', (cd.fillSol ?? 0).toFixed(2) + ' SOL'], ['Mcap', cd.mcapUsd != null ? fmtCompact(cd.mcapUsd) : '–']] };
  v.innerHTML = `<div class="cdx">${coinsHtml}
    <div class="cdx-main">
      ${job?.side === 'launch' && job.done && job.mint === cd.mint && job.first ? (job.first.ok ? '<div class="note ok" style="margin:0 0 10px"><b>You filled first.</b> Your launch bundle holds the first buys of this coin, all in one block. Checked on-chain.</div>' : '<div class="note warn" style="margin:0 0 10px">Your launch bundle isn\'t the first thing on this coin on-chain. Check it on Solscan.</div>') : ''}
      <div class="cdx-top">
        <div class="cdx-name"><b>$${esc(cd.symbol || short(cd.mint))}</b>${cd.state === 'live' ? '<span class="badge on live"><span class="dot"></span>live</span>' : '<span class="badge">paused</span>'}
          <button class="btn icon ghost" id="cdCopy" title="Copy CA" aria-label="Copy CA">${I.copy}</button><a class="btn icon ghost" target="_blank" rel="noopener" href="https://pump.fun/coin/${esc(cd.mint)}" title="Open on pump.fun" aria-label="Open on pump.fun">${I.ext}</a></div>
        ${stat('Mcap', cd.mcapUsd != null ? fmtCompact(cd.mcapUsd) : cd.mcapSol != null ? cd.mcapSol.toFixed(1) + ' SOL' : '–', '', '', 'cdsMcap')}
        ${stat('Price', cd.mcapUsd != null ? fmtPrice(cd.mcapUsd / 1e9) : '–', '', '', 'cdsPrice')}
        ${stat('Curve', cd.migrated ? 'Graduated' : cd.curvePct != null ? cd.curvePct.toFixed(0) + '%' : '–', '', '', 'cdsCurve')}
        ${stat('You hold', sup(raw).toFixed(2) + '%', '', cd.fillSol != null ? '≈' + (usdTxt(cd.fillSol) || cd.fillSol.toFixed(3) + ' SOL') : '', 'cdsHold2')}
        ${stat('P&L', usdOf(cd.pnlSol) != null ? usdTxt(cd.pnlSol, true) : sgnSol(cd.pnlSol), tone(cd.pnlSol), cd.pnlPct != null ? (cd.pnlPct > 0 ? '+' : '') + cd.pnlPct.toFixed(1) + '%' : '', 'cdsPnl')}
        <button class="btn sm" data-pnlcard="coin">PnL card</button>
      </div>
      <div class="cdx-bar"><div class="seg">${CD_STEPS.map(([l, ms]) => `<button data-cdr="${ms}" class="${coin.cs === ms ? 'active' : ''}">${l}</button>`).join('')}</div><span class="sub">Drag to move · scroll to zoom · double-click for now</span></div>
      <div class="cd-chart" id="cdChart"></div>
      ${cd.msg ? `<div class="note warn">${esc(cd.msg)}</div>` : ''}${coin.err ? `<div class="note bad">${esc(coin.err)}</div>` : ''}
      ${busy ? `<div class="note">${job.side === 'sell' ? 'Selling' : 'Buying'} from ${plural(job.rows.length, 'wallet')}…</div>` : ''}
      <div class="ct-pair">
      <div class="ct-box">
        <div class="ct-head"><b>Live trades</b><span class="ct-st" id="ctSt"></span><span class="sub grow" id="ctSum"></span>
          <div class="seg">${[['all', 'Everyone'], ['mine', 'My wallets']].map(([k, l]) => `<button data-ctm="${k}" class="${(ct.mine ? 'mine' : 'all') === k ? 'active' : ''}">${l}</button>`).join('')}</div></div>
        <div class="cdx-table ct-list" id="ctList"></div>
      </div>
      ${hdHtml()}
      </div>
      <div class="cdx-bar" style="margin-top:14px"><div class="seg"><button data-ct="wallets" class="${coin.tabs === 'wallets' ? 'active' : ''}">My wallets · ${cd.wallets.length}</button><button data-ct="trades" class="${coin.tabs === 'trades' ? 'active' : ''}">My trades · ${(cd.events || []).length}</button></div>
        <span class="inline"><button class="link muted" id="cdAll">${picked.length ? 'Untick all' : 'Tick all'}</button><button class="link muted" id="cdHide">${coin.hideEmpty ? 'Show empty' : 'Hide empty'}</button></span></div>
      ${coin.tabs === 'trades' ? `<div class="cdx-table">${(cd.events || []).slice().reverse().map(e => `<div class="cdx-tr cdx-trd"><span class="${e.kind === 'buy' ? 'pos' : 'neg'}">${e.kind === 'buy' ? 'Buy' : `Sell ${Number(e.pct).toFixed(Number(e.pct) % 1 ? 1 : 0)}%`}</span><span>${plural(e.wallets, 'wallet')} · ${e.by === 'rule' ? 'auto-sell' : e.by === 'you' ? 'you' : 'Bundle'}</span><span class="num">${e.sol != null ? e.sol.toFixed(3) + ' SOL' : '…'}</span><span class="sub">${ago(e.at)}</span></div>`).join('') || '<div class="cdx-tr cdx-trd"><span class="sub">No trades from here yet.</span></div>'}</div>`
      : `<div class="cdx-table"><div class="cdx-tr cdx-th"><span></span><span>Wallet</span><span>Supply</span><span>Worth</span><span>Balance</span><span>Buy · % of SOL</span><span>Sell · % of bag</span></div>
        ${rows.map(a => { const r = rawOf(a); return `<div class="cdx-tr${coin.sel.has(a) ? ' sel' : ''}"><span><input type="checkbox" data-sel="${a}" ${coin.sel.has(a) ? 'checked' : ''} aria-label="Select ${esc(nameOf(a))}"></span>
          <span class="trunc"><b>${esc(nameOf(a))}</b>${a === cd.dev ? ' <span class="badge on">Dev</span>' : ''}</span>
          <span class="num" title="${r > 0n ? fmtTok(Number(r), dec) + ' tokens' : ''}">${r > 0n ? sup(r).toFixed(2) + '%' : '0%'}</span>
          <span class="num">${r > 0n ? (usdTxt(Number(r) * perTok) || (Number(r) * perTok).toFixed(3) + ' SOL') : '–'}</span>
          <span class="num">${solOf(a).toFixed(3)}<i class="sub"> SOL</i></span>
          <span class="cdx-q buy">${[25, 50, 100].map(x => `<button data-bq="${x}" data-a="${a}" ${busy || solOf(a) < 0.02 ? 'disabled' : ''}>${x}%</button>`).join('')}</span>
          <span class="cdx-q sell">${[25, 50, 75, 100].map(x => `<button data-sq="${x}" data-a="${a}" ${busy || r === 0n ? 'disabled' : ''}>${x}%</button>`).join('')}</span></div>`; }).join('')}
        <div class="cdx-tr cdx-th"><span></span><span>Total · ${plural(holders.length, 'holder')}</span><span class="num">${sup(raw).toFixed(2)}%</span><span class="num">${raw > 0n ? (usdTxt(Number(raw) * perTok) || (Number(raw) * perTok).toFixed(3) + ' SOL') : '–'}</span><span class="num">${cd.wallets.reduce((t, a) => t + solOf(a), 0).toFixed(2)} SOL</span><span></span><span></span></div></div>`}
    </div>
    <div class="cdx-side">
      <div class="seg cdx-bs"><button data-side="buy" class="${coin.side === 'buy' ? 'active buy' : ''}">Buy</button><button data-side="sell" class="${coin.side === 'sell' ? 'active sell' : ''}">Sell</button></div>
      ${coin.side === 'buy' ? `
        <div class="cdx-box"><div class="cdx-h"><b>Buy from ticked wallets</b><span>${picked.length}</span></div>
          <div class="cdx-sup">${['0.05', '0.1', '0.25', '0.5', '1'].map(x => `<button data-bs="${x}" ${picked.length && !busy ? '' : 'disabled'}>${x}</button>`).join('')}</div>
          <div class="cdx-row"><input id="cdBuySol" inputmode="decimal" value="${esc(coin.buySol)}" aria-label="SOL per wallet"><span class="unit">SOL each</span><button class="btn sm primary" id="cdBuyGo" ${picked.length && !busy ? '' : 'disabled'}>Buy</button></div>
          <p class="hint">${picked.length ? `Each of the ${plural(picked.length, 'ticked wallet')} buys this much.` : 'Tick wallets in the table first.'}</p></div>`
      : `
        <div class="cdx-box"><div class="cdx-h"><b>${picked.length ? 'Ticked wallets' : 'Holders'}</b><span>${sup(sellSet.reduce((t, a) => t + rawOf(a), 0n)).toFixed(2)}%</span></div>
          ${sellSet.length > 1 ? `<label class="check" style="margin:0"><input type="checkbox" id="cdVia" ${coin.via ? 'checked' : ''}> Sell through one wallet (faster)</label>` : ''}
          <div class="cdx-l">Sell % of supply</div>${supBtns('set', sellSet.length)}
          <div class="cdx-l">Sell % of each bag</div><div class="cdx-sup">${[10, 25, 50, 75, 100].map(x => `<button data-allp="${x}" ${sellSet.length && !busy ? '' : 'disabled'}>${x}%</button>`).join('')}</div>
          <div class="cdx-row"><input id="cdAnyPct" inputmode="decimal" placeholder="Any %" value="${esc(coin.anyPct)}" aria-label="Any percent of each bag"><span class="unit">% of bag</span><button class="btn sm" id="cdAnyGo" ${sellSet.length && !busy ? '' : 'disabled'}>Sell</button></div>
          <div class="cd-prev" id="cdPrev" aria-live="polite"></div></div>
        <div class="cdx-box"><div class="cdx-h"><b>Consolidate &amp; sell</b><span>${plural(conSrc.length, 'wallet')} → 1</span></div>
          <p class="hint">Fastest exit: ${picked.length ? 'the ticked wallets' : 'every wallet'} send${picked.length ? '' : 's'} the coin to one wallet (a few transactions), then that wallet sells in one transaction.</p>
          <select id="cdConTo" aria-label="Wallet to gather into">${cd.wallets.map(a => `<option value="${a}" ${a === conTo ? 'selected' : ''}>Gather into ${esc(nameOf(a))} · ${solOf(a).toFixed(3)} SOL</option>`).join('')}</select>
          <div class="cdx-row"><span class="unit">then sell</span><input id="cdConPct" inputmode="decimal" value="${esc(coin.conPct)}" aria-label="Percent to sell after gathering"><span class="unit">%</span><button class="btn sm primary" id="cdConGo" ${(conSrc.length || rawOf(conTo) > 0n) && !busy && !coin.conBusy ? '' : 'disabled'}>${coin.conBusy ? 'Working…' : 'Go'}</button></div>
          <p class="hint">Put 0 to only gather without selling. The gathering wallet pays the fees, so it needs a little SOL.</p></div>
        ${cd.dev ? `<div class="cdx-box"><div class="cdx-h"><b>Deployer</b><span>${sup(rawOf(cd.dev)).toFixed(2)}%</span></div><div class="cdx-l">Sell % of supply</div>${supBtns('dev', devHolds)}</div>` : ''}`}
      <div class="cdx-stats">${stat('Bought', usdTxt(cost) || cost.toFixed(3), '', usdTxt(cost) ? cost.toFixed(3) + ' SOL' : '')}${stat('Sold', usdTxt(realized) || realized.toFixed(3), '', usdTxt(realized) ? '≈' + realized.toFixed(3) + ' SOL' : '')}${stat('Holding', cd.fillSol != null ? usdTxt(cd.fillSol) || cd.fillSol.toFixed(3) : '–', '', cd.fillSol != null && usdTxt(cd.fillSol) ? cd.fillSol.toFixed(3) + ' SOL' : '', 'cdsHold')}${stat('P&L', cd.pnlSol != null ? usdTxt(cd.pnlSol, true) || sgnSol(cd.pnlSol) : '–', tone(cd.pnlSol), cd.pnlSol != null && usdTxt(cd.pnlSol) ? sgnSol(cd.pnlSol) : '')}</div>
      <p class="hint" style="margin:6px 0 0">Dollar values use the live SOL price. Holding = what the whole bag sells for in one go. ${cd.chainAt ? 'Bought and Sold are read from the chain, so trades made on Dare or anywhere else count. ' : ''}SOL in: <input id="cdCost" class="cd-inline" inputmode="decimal" value="${esc(coin.cost || cost.toFixed(4))}" aria-label="SOL in"></p>
      <div class="cdx-box"><div class="cdx-h"><b>Creator rewards</b><span>${cd.claimedLamports && cd.claimedLamports !== '0' ? 'claimed ' + (Number(cd.claimedLamports) / 1e9).toFixed(3) + ' SOL' : ''}</span></div>
        ${cd.dev || picked.length === 1 ? `<button class="btn cdx-claim" id="cdClaim" ${coin.claimBusy ? 'disabled' : ''}>${coin.claimBusy ? 'Working…' : coin.claim && coin.claim.at > Date.now() - 20000 && coin.claim.sol > 0 ? `Claim ${coin.claim.sol.toFixed(4)} SOL now` : 'Check & claim rewards'}</button>
        <p class="hint">${coin.claim && coin.claim.at > Date.now() - 20000 ? (coin.claim.sol > 0 ? 'Click again to claim it.' : esc(coin.claim.msg || 'Nothing to claim right now.')) : `Claims for <b>${esc(nameOf(picked.length === 1 ? picked[0] : cd.dev))}</b>. Tick one wallet in the table to claim for a different creator wallet. pump.fun pays out every coin that wallet created in one claim.`}</p>` : '<p class="hint">Tick the one wallet that created the coin, then claim.</p>'}</div>
      <button class="btn cdx-nuke" id="cdNuke" ${holders.length && !busy ? '' : 'disabled'}>${coin.nuke > Date.now() ? `Click again: sell 100% from ${plural(holders.length, 'wallet')}${raw > 0n ? ` (≈${usdTxt(Number(raw) * perTok) || (Number(raw) * perTok).toFixed(3) + ' SOL'})` : ''}` : `Sell everything${raw > 0n ? ` · ≈${usdTxt(Number(raw) * perTok) || (Number(raw) * perTok).toFixed(3) + ' SOL'}` : ''}`}</button>
      <div class="cdx-box"><div class="cdx-h"><b>AutoSell</b><span>${rules.filter(r => !r.fired).length} waiting</span></div>
        ${rules.map(r => `<div class="cdx-rule"><span class="status ${r.fired ? 'ok' : ''}">${r.fired ? '✓' : '·'}</span><span class="grow">${esc(ruleTxt(r))}</span>${r.fired ? `<button class="link" data-rre="${r.id}">Re-arm</button>` : ''}<button class="btn icon ghost" data-rdel="${r.id}" aria-label="Delete rule">${I.x}</button></div>`).join('')}
        <select id="cdRKind" aria-label="When to sell"><option value="pnl" ${coin.rKind === 'pnl' ? 'selected' : ''}>When profit reaches +%</option><option value="mcap" ${coin.rKind === 'mcap' ? 'selected' : ''}>When market cap reaches $</option><option value="loss" ${coin.rKind === 'loss' ? 'selected' : ''}>When loss reaches −% (stop loss)</option></select>
        <div class="cdx-row"><input id="cdRLevel" inputmode="decimal" placeholder="${coin.rKind === 'mcap' ? 'e.g. 100000' : 'e.g. 100'}" value="${esc(coin.rLevel)}" aria-label="Trigger level"><span class="unit">sell</span><input id="cdRPct" inputmode="decimal" value="${esc(coin.rPct)}" aria-label="Percent to sell" style="max-width:64px"><span class="unit">%</span><button class="btn sm" id="cdRAdd">Add</button></div>
        <p class="hint">Sells from every wallet holding the coin. Fires once. Truth must stay open and unlocked.</p></div>
      <div class="actions"><button class="btn sm" id="cdPause">${cd.state === 'live' ? 'Pause' : 'Resume'}</button><button class="btn sm" id="cdNew">Close coin</button></div>
    </div></div>`;

  wireCoins();
  const act = async (m, ok) => {
    if (coin.busy) return; coin.busy = true; coin.err = '';
    if (ok) toast(ok);
    // Some dashboard actions (sell through one wallet) answer with their own result, not the app state.
    // Putting that in st made the whole site fall back to the "Create a password" screen.
    try { const r = await send(m); st = r && typeof r === 'object' && 'hasVault' in r ? r : await send({ type: 'getState' }); await loadCoin(); } catch (e) { coin.err = e.message; }
    coin.busy = false; render(); pollWhileRunning();
  };
  // With "sell through one wallet" on, group sells go out as one transaction from the biggest bag.
  const sell = (extra, label) => {
    if (coin.via && extra.addresses?.length > 1) return act({ type: 'cdSellVia', addresses: extra.addresses, supplyPct: extra.supplyPct, pct: extra.pct }, label + ' through one wallet');
    return act({ type: 'cdSell', ...extra }, label);
  };
  on('#cdVia', 'change', (e) => { coin.via = e.target.checked; store.set('cdVia', coin.via); });
  on('#cdCopy', 'click', () => copy(cd.mint, 'CA copied'));
  $$('[data-cdr]').forEach(b => b.onclick = () => { coin.cs = Number(b.dataset.cdr); coin.off = 0; render(); });
  drawCoinChart();
  coin.prev = { sellSet, rawOf, perTok, dec, usdTxt, sup, cd };
  coinSellPrev();
  // Hovering any sell button shows exactly what it would sell before you click.
  const sellBtns = '[data-sq],[data-allp],[data-sp],#cdAnyGo,#cdNuke';
  $$(sellBtns).forEach(b => { b.onmouseenter = b.onfocus = () => coinSellPrev(b); b.onmouseleave = b.onblur = () => coinSellPrev(); });
  on('#cdAnyPct', 'input', () => coinSellPrev($('#cdAnyGo')));
  startCoinTrades(cd);
  $$('[data-ctm]').forEach(b => b.onclick = () => { ct.mine = b.dataset.ctm === 'mine'; store.set('ctMine', ct.mine); $$('[data-ctm]').forEach(x => x.classList.toggle('active', x === b)); paintCoinTrades(); });
  paintCoinTrades();
  paintHolders(); loadHolders(cd);
  $$('[data-ct]').forEach(b => b.onclick = () => { coin.tabs = b.dataset.ct; render(); });
  $$('[data-side]').forEach(b => b.onclick = () => { coin.side = b.dataset.side; render(); });
  $$('[data-sel]').forEach(cb => cb.onchange = () => { const a = cb.dataset.sel; if (cb.checked) coin.sel.add(a); else coin.sel.delete(a); render(); });
  on('#cdAll', 'click', () => { coin.sel = picked.length ? new Set() : new Set(rows); render(); });
  on('#cdHide', 'click', () => { coin.hideEmpty = !coin.hideEmpty; render(); });
  $$('[data-sq]').forEach(b => b.onclick = () => sell({ pct: Number(b.dataset.sq), addresses: [b.dataset.a] }, `Selling ${b.dataset.sq}% from ${nameOf(b.dataset.a)}`));
  $$('[data-bq]').forEach(b => b.onclick = () => act({ type: 'cdBuy', mode: 'pct', amount: b.dataset.bq, addresses: [b.dataset.a] }, `Buying with ${b.dataset.bq}% of ${nameOf(b.dataset.a)}'s SOL`));
  $$('[data-sp]').forEach(b => b.onclick = () => {
    const addrs = b.dataset.grp === 'dev' ? [cd.dev] : sellSet, mx = b.dataset.sp === 'max';
    sell(mx ? { pct: 100, addresses: addrs } : { supplyPct: Number(b.dataset.sp), addresses: addrs }, mx ? `Selling everything from ${plural(addrs.length, 'wallet')}` : `Selling ${b.dataset.sp}% of supply`);
  });
  $$('[data-allp]').forEach(b => b.onclick = () => sell({ pct: Number(b.dataset.allp), addresses: sellSet }, `Selling ${b.dataset.allp}% from ${plural(sellSet.length, 'wallet')}`));
  on('#cdAnyPct', 'input', (e) => { coin.anyPct = e.target.value.trim(); });
  on('#cdAnyGo', 'click', () => { const p = Number(coin.anyPct); if (!(p > 0 && p <= 100)) { coin.err = 'Enter a percent from 1 to 100'; return render(); } coin.anyPct = ''; sell({ pct: p, addresses: sellSet }, `Selling ${p}% from ${plural(sellSet.length, 'wallet')}`); });
  const buy = (sol) => { if (!(Number(sol) > 0)) { coin.err = 'Enter SOL per wallet'; return render(); } act({ type: 'cdBuy', mode: 'sol', amount: String(sol), addresses: picked }, `Buying ${sol} SOL from ${plural(picked.length, 'wallet')}`); };
  $$('[data-bs]').forEach(b => b.onclick = () => buy(b.dataset.bs));
  on('#cdBuySol', 'input', (e) => { coin.buySol = e.target.value.trim(); });
  on('#cdBuyGo', 'click', () => buy(coin.buySol));
  on('#cdNuke', 'click', () => { if (coin.nuke > Date.now()) { coin.nuke = 0; sell({ pct: 100, addresses: holders }, `Selling everything from ${plural(holders.length, 'wallet')}`); } else { coin.nuke = Date.now() + 4000; render(); setTimeout(() => { if (tab === 'bcoin') render(); }, 4100); } });
  on('#cdConTo', 'change', (e) => { coin.conTo = e.target.value; render(); });
  on('#cdConPct', 'input', (e) => { coin.conPct = e.target.value.trim(); });
  on('#cdConGo', 'click', async () => {
    if (coin.conBusy) return;
    const p = Number(coin.conPct);
    if (!(p >= 0 && p <= 100)) { coin.err = 'Sell percent must be 0 to 100'; return render(); }
    coin.conBusy = true; coin.err = ''; render();
    try {
      const r = await send({ type: 'cdConsolidate', to: conTo, addresses: picked.length ? picked : null, sellPct: p });
      toast(`Gathered from ${plural(r.moved, 'wallet')}${r.failed ? `, ${r.failed} didn't land` : ''}${r.sold ? `. Selling ${p}% from ${nameOf(conTo)}` : ''}`);
      st = await send({ type: 'getState' }); await loadCoin();
    } catch (e) { coin.err = e.message; }
    coin.conBusy = false; render(); pollWhileRunning();
  });
  on('#cdClaim', 'click', async () => {
    if (coin.claimBusy) return;
    const address = picked.length === 1 ? picked[0] : cd.dev, ready = coin.claim && coin.claim.at > Date.now() - 20000 && coin.claim.sol > 0;
    coin.claimBusy = true; render();
    try {
      const r = await send({ type: 'cdClaim', address, send: ready });
      if (ready) { coin.claim = null; toast(`Claimed ${r.sol.toFixed(4)} SOL in creator rewards`); await loadCoin(); }
      else coin.claim = { at: Date.now(), sol: r.sol, msg: r.sol > 0 ? '' : 'Nothing to claim right now.' };
    } catch (e) { coin.claim = { at: Date.now(), sol: 0, msg: e.message }; }
    coin.claimBusy = false; render();
  });
  on('#cdCost', 'input', (e) => { coin.cost = e.target.value.trim(); });
  on('#cdCost', 'change', () => { if (/^\d*\.?\d+$/.test(coin.cost)) act({ type: 'cdCost', sol: coin.cost }, 'SOL in updated').then(() => { coin.cost = ''; }); });
  on('#cdRKind', 'change', (e) => { coin.rKind = e.target.value; render(); });
  on('#cdRLevel', 'input', (e) => { coin.rLevel = e.target.value.trim(); });
  on('#cdRPct', 'input', (e) => { coin.rPct = e.target.value.trim(); });
  on('#cdRAdd', 'click', () => act({ type: 'cdRuleAdd', kind: coin.rKind, level: coin.rLevel, sellPct: coin.rPct }, 'AutoSell rule added').then(() => { if (!coin.err) coin.rLevel = ''; }));
  $$('[data-rdel]').forEach(b => b.onclick = () => act({ type: 'cdRuleDel', id: b.dataset.rdel }));
  $$('[data-rre]').forEach(b => b.onclick = () => act({ type: 'cdRuleReset', id: b.dataset.rre }, 'Rule re-armed'));
  on('#cdPause', 'click', () => act({ type: cd.state === 'live' ? 'cdStop' : 'cdResume' }));
  on('#cdNew', 'click', () => act({ type: 'cdClear' }, 'Coin moved to your list'));
}

// ---------------- Callout templates ----------------
// Saved callouts per wallet (plus a shared list). {name} {ticker} {ca} {link} get swapped for the coin you're on.
const STARTER_TEMPLATES = [
  '{name} looks good to me 👀',
  'Picked up some ${ticker}, let\'s see where it goes',
  'Saw the CA on Twitter, aping a little',
  'CA: {ca}',
  'Chart on ${ticker} looks clean so far',
  'Small bag of {name}. Not financial advice',
  'Watching {name} closely',
  'Community on ${ticker} seems active',
  'Early on {name}, holding for now',
  'Fun meme, I\'m in on ${ticker}',
  'Like this one: {link}',
  'Bought the dip on {name}',
];
let tpls = null, tplEdit = null;
const tplOwner = { who: 'shared' };
async function loadTpls() {
  if (tpls) return;
  const v = (await chrome.storage.local.get('calloutTemplates')).calloutTemplates;
  tpls = v || { shared: [...STARTER_TEMPLATES] };
  if (!v) await chrome.storage.local.set({ calloutTemplates: tpls });
}
const saveTpls = () => chrome.storage.local.set({ calloutTemplates: tpls });

function sheetTpl(b) {
  if (!tpls) { loadTpls().then(renderSheet); b.innerHTML = sheetHead('Templates') + '<div class="sk row"></div>'; wireHead(); return; }
  const w = walletOf(sheet.address), i = callout.info;
  const own = tpls[sheet.address] || [], shared = tpls.shared || [];
  const row = (t, k) => `<button class="row-btn" data-tpl="${k}" style="min-height:48px"><span class="grow" style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px">${esc(i ? fillTemplate(t, i) : t)}</span></button>`;
  b.innerHTML = sheetHead(`Template for ${w?.name || 'wallet'}`)
    + (own.length ? `<h3 class="sec" style="margin-top:0">${esc(w.name)}'s templates</h3><div class="list">${own.map((t, k) => row(t, 'o' + k)).join('')}</div>` : '')
    + `<h3 class="sec" ${own.length ? '' : 'style="margin-top:0"'}>Shared</h3><div class="list">${shared.length ? shared.map((t, k) => row(t, 's' + k)).join('') : '<div class="empty">No shared templates.</div>'}</div>
    <div class="actions"><button class="btn" id="sTplManage">${I.edit} Manage templates</button></div>`;
  wireHead();
  S$('[data-tpl]').forEach(x => x.onclick = () => {
    const k = x.dataset.tpl, t = (k[0] === 'o' ? own : shared)[Number(k.slice(1))];
    const d = drafts?.[i?.ca]; if (!d || !d[sheet.address]) return closeSheet();
    d[sheet.address].text = fillTemplate(t, i); d[sheet.address].on = true; saveDrafts();
    closeSheet(); render();
  });
  on('#sTplManage', 'click', () => { tplOwner.who = sheet.address; tplEdit = null; go({ page: 'templates' }); });
}

// Dropdown under each wallet's box: that wallet's own templates first, then the shared ones.
function tplSelect(w, i) {
  const own = tpls[w.address] || [], shared = tpls.shared || [];
  if (!own.length && !shared.length) return '<p class="hint" style="margin:0">No templates yet. <button class="link" id="tplManage2">Add some</button></p>';
  const opt = (t, k) => { const f = fillTemplate(t, i).replace(/\s+/g, ' '); return `<option value="${k}">${esc(f.length > 58 ? f.slice(0, 57) + '…' : f)}</option>`; };
  return `<select data-tplsel="${w.address}" aria-label="Template for ${esc(w.name)}">
    <option value="">Use a template (${own.length + shared.length})…</option>
    ${own.length ? `<optgroup label="${esc(w.name)}'s">${own.map((t, k) => opt(t, 'o:' + k)).join('')}</optgroup>` : ''}
    ${shared.length ? `<optgroup label="Shared">${shared.map((t, k) => opt(t, 's:' + k)).join('')}</optgroup>` : ''}
  </select>`;
}

function viewTemplates() {
  const v = $('#view');
  if (!tpls) { loadTpls().then(render); v.innerHTML = '<div class="sk row"></div>'; return; }
  if (tplOwner.who !== 'shared' && !walletOf(tplOwner.who)) tplOwner.who = 'shared';
  const list = tpls[tplOwner.who] || [];
  const editing = tplEdit != null && list[tplEdit] != null;
  v.innerHTML = `
    <p class="hint" style="margin-top:0">Saved callouts you can drop into the Callouts tab. <span class="mono">{name}</span> <span class="mono">{ticker}</span> <span class="mono">{ca}</span> <span class="mono">{link}</span> get swapped for the coin you're on.</p>
    <label class="field"><span class="lbl">Templates for</span><select id="tOwner"><option value="shared">Shared (every wallet)</option>${st.wallets.map(w => `<option value="${w.address}" ${tplOwner.who === w.address ? 'selected' : ''}>${esc(w.name)} only</option>`).join('')}</select></label>
    <div class="list" style="margin-top:12px">${list.length ? list.map((t, k) => `<div class="item ${editing && k === tplEdit ? 'selected' : ''}"><div class="grow" style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px">${esc(t)}</div><button class="btn icon ghost" data-tedit="${k}" title="Edit" aria-label="Edit">${I.edit}</button><button class="btn icon ghost" data-tdel="${k}" title="Delete" aria-label="Delete" style="color:var(--loss)">${I.x}</button></div>`).join('') : '<div class="empty">No templates yet. Add one below.</div>'}</div>
    <label class="field"><span class="lbl">${editing ? 'Edit template' : 'New template'}</span><textarea id="tNew" rows="3" placeholder="e.g. {name} looks good to me">${esc(editing ? list[tplEdit] : '')}</textarea></label>
    <p class="err" id="tErr"></p>
    <div class="actions">${editing ? '<button class="btn" id="tCancel">Cancel</button>' : ''}<button class="btn primary" id="tAdd">${editing ? 'Save' : 'Add template'}</button></div>
    ${tplOwner.who === 'shared' ? '<p class="hint center"><button class="link muted" id="tReset">Add the starter templates back</button></p>' : ''}`;
  $('#tOwner').value = tplOwner.who;
  on('#tOwner', 'change', (e) => { tplOwner.who = e.target.value; tplEdit = null; render(); });
  $$('[data-tdel]').forEach(x => x.onclick = () => { list.splice(Number(x.dataset.tdel), 1); tpls[tplOwner.who] = list; tplEdit = null; saveTpls(); toast('Template deleted'); render(); });
  $$('[data-tedit]').forEach(x => x.onclick = () => { tplEdit = Number(x.dataset.tedit); render(); const t = $('#tNew'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
  on('#tCancel', 'click', () => { tplEdit = null; render(); });
  on('#tAdd', 'click', () => {
    const text = $('#tNew').value.trim();
    if (!text) return $('#tErr').textContent = 'Write something first';
    if (text.length > 500) return $('#tErr').textContent = 'Keep it under 500 characters';
    if (editing) list[tplEdit] = text; else list.push(text);
    tpls[tplOwner.who] = list; saveTpls();
    toast(editing ? 'Template saved' : 'Template added'); tplEdit = null; render();
  });
  on('#tReset', 'click', () => { const l = tpls.shared ||= []; let n = 0; for (const t of STARTER_TEMPLATES) if (!l.includes(t)) { l.push(t); n++; } saveTpls(); toast(n ? `Added ${plural(n, 'template')}` : 'Starters are already there'); render(); });
}

// ---------------- Callouts ----------------
let draftSaveTimer = null;
async function loadDrafts() { if (!drafts) drafts = (await chrome.storage.local.get('drafts')).drafts || {}; }
function saveDrafts() { clearTimeout(draftSaveTimer); draftSaveTimer = setTimeout(() => chrome.storage.local.set({ drafts }), 300); }

function teachLogHtml() {
  const log = (st.teachLog || []).slice(-12).reverse();
  if (!log.length) return '';
  const icon = { ok: '✓', err: '!', req: '→', watch: '◉' };
  return `<div class="card tight" style="margin-top:12px"><div class="row"><span class="muted xs" style="font-weight:700">What it saw</span><span class="inline"><button class="link muted xs" id="tlClear">Clear</button><button class="btn icon ghost" id="tlRefresh" title="Refresh" aria-label="Refresh">${I.refresh}</button></span></div>
    <div style="margin-top:6px;max-height:150px;overflow:auto;font-size:11px;line-height:1.5">${log.map(l => `<div class="trunc" style="color:${l.kind === 'ok' ? 'var(--gain)' : l.kind === 'err' ? 'var(--loss)' : l.kind === 'watch' ? 'var(--warn)' : 'var(--muted)'}"><span class="mono">${icon[l.kind] || '·'}</span> ${esc(l.text)}${l.status ? ` <span class="mono">${l.status}</span>` : ''}</div>`).join('')}</div></div>`;
}
function teachPanel(v) {
  const t = st.taught, i = callout.info;
  v.innerHTML = `
    <span class="eyebrow">One-time setup</span>
    <h2 style="margin-top:4px">Connect pump.fun login</h2>
    <p class="hint">Truth watches how pump.fun signs you in and posts once, then repeats it for every wallet. The popup closing when you click the page is normal. The recording keeps running on the tab.</p>
    <div class="steps">
      <div class="step ${t.login ? 'done' : ''}"><span class="n">${t.login ? '✓' : '1'}</span><div style="flex:1">
        <div class="t">Sign in to pump.fun with Truth</div>
        ${t.login ? `<div class="d">Learned ${plural(t.loginSteps, 'request')}:<br>${t.loginList.map(l => `<span class="mono">${esc(l)}</span>`).join('<br>')}</div>`
          : `<div class="d">On pump.fun: <b>log out</b> first (if you're logged in with Phantom nothing happens), click <b>Log in</b>, pick <b>Truth</b>, approve the Sign message window. Then open Truth again.</div>`}
      </div></div>
      <div class="step ${t.post ? 'done' : ''}"><span class="n">${t.post ? '✓' : '2'}</span><div style="flex:1">
        <div class="t">Post one callout yourself</div>
        ${t.post ? `<div class="d">Learned: <span class="mono">${esc(t.postPath)}</span></div>` : `
        <div class="d">Type the exact callout you're about to post, press <b>Watch</b>, then make a <b>new callout</b> on the coin with that same text, not a reply under someone else's callout (it's a real callout and stays up). Then open Truth again.</div>
        ${!t.login ? '<div class="d" style="color:var(--warn)">Do step 1 first. The post needs the sign-in to be learned.</div>' : ''}
        <textarea id="tt" rows="3" style="margin-top:8px" placeholder="e.g. Dev is based, chart is clean, I'm in" ${t.login ? '' : 'disabled'}>${esc(teach.text)}</textarea>
        ${i ? `<p class="hint" style="margin:6px 0 0">Coin open: <b>${esc(i.name || short(i.ca))}</b></p>` : `<p class="hint" style="margin:6px 0 0;color:var(--warn)">${esc(callout.error || 'Open a coin page on pump.fun first.')}</p>`}
        <p class="ok" id="okmsg">${teach.watching ? 'Watching this tab for 10 minutes. Post that text on pump.fun now.' : ''}</p><p class="err" id="err"></p>
        <div class="actions" style="margin-top:8px"><button class="btn primary sm" id="watch" ${i && t.login && teach.text.trim().length >= 4 ? '' : 'disabled'}>Watch for this post</button></div>`}
      </div></div>
    </div>
    <div class="actions"><button class="btn" id="chk">Check again</button>${t.login || t.post ? '<button class="btn ghost" id="reteach">Start over</button>' : ''}</div>
    ${teachLogHtml()}
    <p class="hint" style="margin-top:12px">Just want to post from the active wallet? <button class="link" id="single">Quick reply</button></p>`;
  on('#tt', 'input', (e) => { teach.text = e.target.value; const b = $('#watch'); if (b) b.disabled = !(i && t.login && teach.text.trim().length >= 4); });
  on('#watch', 'click', async () => {
    try { const tb = await activeTab(); await chrome.tabs.sendMessage(tb.id, { type: 'learn', mint: i.ca, text: teach.text.trim() }); teach.watching = true; render(); }
    catch { $('#err').textContent = 'Teaching Truth needs the extension on a pump.fun tab.'; }
  });
  on('#chk', 'click', async () => { callout.info = null; callout.error = ''; await refresh(); });
  on('#reteach', 'click', async () => { st = await send({ type: 'forgetTeach' }); teach.watching = false; render(); });
  on('#single', 'click', () => go({ page: 'reply' }));
  on('#tlRefresh', 'click', refresh);
  on('#tlClear', 'click', async () => { st = await send({ type: 'clearTeachLog' }); render(); });
}
const connectedRow = () => {
  if (IS_WEB) return `<div class="connected">${I.check}<span>Callouts post through the Truth relay. No setup needed.</span>${callout.info ? '<button class="link muted" id="chgCoin">Change coin</button>' : ''}</div>`;
  const p = st.taught.postPath || '';
  const odd = p && (!/callout/i.test(p) || /repl(y|ies)|comment|thread|message|chat/i.test(p));
  return `<div class="connected">${I.check}<span>pump.fun login connected</span><button class="link muted" id="reteach">Re-teach</button></div>
    ${odd ? `<div class="note warn">Truth learned a reply (<span class="mono">${esc(p)}</span>), not a new callout. Press Re-teach and make a <b>new callout</b> on the coin, not a reply under someone's callout.</div>` : `<p class="hint mono" style="margin:4px 0 0">post → ${esc(p)}</p>`}`;
};

function viewCallouts() {
  const v = $('#view');
  if (!drafts || !tpls) { Promise.all([loadDrafts(), loadTpls()]).then(render); v.innerHTML = '<div class="sk row"></div>'; return; }
  if (!callout.info && !callout.error) { v.innerHTML = '<div class="sk row"></div><div class="sk row"></div>'; detectCoin().then(() => { if (tab === 'callouts' && !page) render(); }); return; }
  if (!IS_WEB && (!st.taught.login || !st.taught.post)) return teachPanel(v);
  const wireCommon = () => {
    on('#reteach', 'click', async () => { st = await send({ type: 'forgetTeach' }); teach.watching = false; render(); });
    on('#single', 'click', () => go({ page: 'reply' }));
    on('#chgCoin', 'click', () => { webCoin.set(''); callout.info = null; callout.error = NO_WEB_COIN; callout.text = ''; render(); });
  };
  const i = callout.info;
  const job = st.jobs?.thesis;
  if (job && (!i || job.mint === i.ca)) {
    const done = job.rows.filter(r => r.state === 'posted').length, failed = job.rows.filter(r => r.state === 'failed').length;
    v.innerHTML = `
      ${coinHeader(i || { ca: job.mint })}
      <div class="row sec-row"><h3 class="sec">${job.done ? `Posted ${done} of ${job.rows.length}` : 'Posting'}</h3>${job.done ? '' : `<span class="badge on live"><span class="dot"></span>${IS_WEB ? 'keep this page open' : 'keep the pump.fun tab open'}</span>`}</div>
      <div class="list">${job.rows.map(r => `<div class="item">${statusDot(r.state)}<div class="grow"><div class="name">${esc(nameOf(r.address))}</div>${r.state === 'failed' && r.error ? `<div class="sub" style="color:var(--loss);white-space:normal">${esc(r.error)}</div>` : `<div class="sub">${esc(r.state === 'posting' && r.tries > 1 ? `retrying (try ${r.tries})` : r.state)}</div>`}${r.warn ? `<div class="sub" style="color:var(--warn);white-space:normal">${esc(r.warn)}</div>` : ''}${r.detail ? `<div class="sub mono" style="white-space:normal">${esc(r.detail)}</div>` : ''}</div></div>`).join('')}</div>
      ${job.done && failed ? `<div class="note warn">${plural(failed, 'wallet')} didn't post. Truth already retried the temporary errors. Check the reason above, then retry.</div>` : ''}
      <p class="err" id="err"></p>
      ${job.done ? `<div class="actions">${failed && job.rows.some(r => r.state === 'failed' && r.text) ? `<button class="btn" id="retryFailed">Retry ${plural(failed, 'failed one')}</button>` : ''}<button class="btn primary" id="again">Write more</button></div>` : ''}
      ${job.done && i ? '<p class="hint center" style="margin-top:12px">Want your other wallets to like it? Open the <button class="link" id="toLike">Like</button> tab.</p>' : ''}`;
    on('#again', 'click', async () => { st = await send({ type: 'clearJob', kind: 'thesis' }); thesis.stage = 'edit'; render(); });
    on('#retryFailed', 'click', async () => {
      $('#retryFailed').disabled = true;
      try {
        const items = job.rows.filter(r => r.state === 'failed' && r.text).map(r => ({ address: r.address, text: r.text }));
        if (IS_WEB) await send({ type: 'thesisRunWeb', mint: job.mint, items });
        else { const t = await pumpTab(); await send({ type: 'thesisRun', tabId: t.id, mint: job.mint, items }); }
        await refresh();
      } catch (e) { $('#err').textContent = e.message; $('#retryFailed').disabled = false; }
    });
    on('#toLike', 'click', () => go({ tab: 'like' }));
    pollWhileRunning();
    return;
  }
  if (!i && IS_WEB) {
    v.innerHTML = `${connectedRow()}
      <div class="card" style="margin-top:16px">
        <b>Which coin?</b>
        <div class="sub" style="margin-top:4px">Every wallet you tick posts its own callout on this coin.</div>
        <label class="field" style="margin-top:10px"><span class="lbl">Coin address or pump.fun link</span><input id="coinIn" placeholder="e.g. pump.fun/coin/…" autocomplete="off" spellcheck="false"></label>
        <p class="err" id="coinErr"></p>
        <div class="actions" style="margin-top:8px"><button class="btn primary" id="coinGo" disabled>Use this coin</button></div>
      </div>`;
    const inp = $('#coinIn');
    const check = () => { $('#coinGo').disabled = !parseCoinInput(inp.value); $('#coinErr').textContent = inp.value.trim() && !parseCoinInput(inp.value) ? "That doesn't contain a coin address." : ''; };
    const use = () => { const ca = parseCoinInput(inp.value); if (!ca) return; webCoin.set(ca); callout.error = ''; callout.info = null; callout.text = ''; render(); };
    inp.oninput = check;
    inp.onkeydown = (e) => { if (e.key === 'Enter') use(); };
    on('#coinGo', 'click', use);
    inp.focus();
    return;
  }
  if (!i) {
    v.innerHTML = `${connectedRow()}
      <div class="empty" style="margin-top:16px"><b>Open a coin on pump.fun</b>${esc(callout.error)}<br><button class="btn sm" id="rt">Check again</button></div>
      <p class="hint center" style="margin-top:12px"><button class="link" id="single">Quick reply</button> posts from just the active wallet.</p>`;
    wireCommon();
    on('#rt', 'click', () => { callout.error = ''; render(); });
    return;
  }

  const d = drafts[i.ca] ||= {};
  for (const w of st.wallets) d[w.address] ||= { text: '', on: true };
  const ready = st.wallets.filter(w => d[w.address].on && d[w.address].text.trim());

  if (thesis.stage === 'review' && ready.length) {
    v.innerHTML = `
      <button class="link muted" id="back">${I.back} Edit</button>
      <h2 style="margin-top:8px">Review ${plural(ready.length, 'callout')}</h2>
      ${coinHeader(i)}
      <div class="list" style="margin-top:8px">${ready.map(w => `<div class="item col"><div class="row"><span class="inline">${avatar(w, 'sm')}<b>${esc(w.name)}</b></span><span class="mono muted">${short(w.address)}</span></div><div class="dim" style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px">${esc(d[w.address].text.trim())}</div></div>`).join('')}</div>
      <p class="hint">Goes out one wallet at a time, ${esc(st.settings.thesisDelaySec)}s apart. ${IS_WEB ? 'Keep this page open until it finishes.' : 'Keep this pump.fun tab open until it finishes. You can close Truth.'}</p>
      <p class="err" id="err"></p>
      <div class="actions"><button class="btn" id="back2">Back</button><button class="btn primary" id="go">Post ${plural(ready.length, 'callout')}</button></div>`;
    const back = () => { thesis.stage = 'edit'; render(); };
    on('#back', 'click', back); on('#back2', 'click', back);
    on('#go', 'click', async () => {
      $('#go').disabled = true;
      try {
        const items = ready.map(w => ({ address: w.address, text: d[w.address].text.trim() }));
        if (IS_WEB) await send({ type: 'thesisRunWeb', mint: i.ca, items });
        else { const t = await pumpTab(); await send({ type: 'thesisRun', tabId: t.id, mint: i.ca, items }); }
        for (const w of ready) d[w.address].text = '';
        saveDrafts(); thesis.stage = 'edit';
        await refresh();
      } catch (e) { $('#err').textContent = e.message; $('#go').disabled = false; }
    });
    return;
  }
  thesis.stage = 'edit';
  v.innerHTML = `
    ${connectedRow()}
    <div style="margin-top:12px">${coinHeader(i)}</div>
    <div class="row sec-row"><h3 class="sec">One callout per wallet</h3><button class="link" id="tplManage3">${I.edit} Edit templates</button></div>
    <div class="list">${st.wallets.map((w, n) => `
      <div class="item col ${d[w.address].on ? '' : 'muted'}">
        <label class="row" style="cursor:pointer"><span class="inline"><input type="checkbox" data-on="${w.address}" ${d[w.address].on ? 'checked' : ''}>${avatar(w, 'sm')}<b>${esc(w.name)}</b></span><span class="mono muted">${short(w.address)}</span></label>
        <textarea id="t_${n}" data-txt="${w.address}" rows="3" placeholder="${esc(w.name)}'s take on this coin…" ${d[w.address].on ? '' : 'disabled'}>${esc(d[w.address].text)}</textarea>
        ${tplSelect(w, i)}
      </div>`).join('')}</div>
    <div class="actions"><button class="btn primary" id="review" ${ready.length ? '' : 'disabled'}>${ready.length ? `Review ${plural(ready.length, 'callout')}` : 'Write at least one'}</button></div>
    <p class="hint" style="margin-top:10px"><button class="link" id="tplManage">Manage templates</button>${IS_WEB ? '' : ' · Only posting from the active wallet? <button class="link" id="single">Quick reply</button>'}</p>`;
  wireCommon();
  $$('[data-tplsel]').forEach(x => x.onchange = () => {
    const a = x.dataset.tplsel, [k, n] = x.value.split(':'); if (!k) return;
    const t = (k === 'o' ? tpls[a] : tpls.shared)?.[Number(n)]; if (t == null) return;
    d[a].text = fillTemplate(t, i); d[a].on = true; saveDrafts(); render();
  });
  on('#tplManage', 'click', () => { tplOwner.who = 'shared'; tplEdit = null; go({ page: 'templates' }); });
  on('#tplManage2', 'click', () => { tplOwner.who = 'shared'; tplEdit = null; go({ page: 'templates' }); });
  $$('[data-txt]').forEach(ta => ta.oninput = () => {
    d[ta.dataset.txt].text = ta.value; saveDrafts();
    const n = st.wallets.filter(w => d[w.address].on && d[w.address].text.trim()).length;
    $('#review').disabled = !n; $('#review').textContent = n ? `Review ${plural(n, 'callout')}` : 'Write at least one';
  });
  $$('[data-on]').forEach(cb => cb.onchange = () => { d[cb.dataset.on].on = cb.checked; saveDrafts(); render(); });
  on('#tplManage3', 'click', () => { tplOwner.who = 'shared'; tplEdit = null; go({ page: 'templates' }); });
  on('#review', 'click', () => { thesis.stage = 'review'; render(); });
}

// ---------------- like a callout from many wallets ----------------
// Reads a pump.fun callout link: /callouts/<mint>/<id>[/<reply>] or /coin/<mint>?highlight_callout=<id>.
function parseCalloutLink(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  let u; try { u = new URL(/^https?:\/\//.test(t) ? t : /^([\w-]+\.)*pump\.fun\//i.test(t) ? 'https://' + t : 'https://pump.fun/' + t.replace(/^\/+/, '')); } catch { return { bad: true }; }
  if (!/(^|\.)pump\.fun$/.test(u.hostname)) return { bad: true };
  let m = u.pathname.match(/^\/callouts\/([1-9A-HJ-NP-Za-km-z]{32,44})\/([\w-]{4,80})(?:\/([\w-]+))?\/?$/);
  if (m) return m[3] ? { bad: true, reply: true } : { mint: m[1], calloutId: m[2] };
  m = u.pathname.match(/^\/coin\/([1-9A-HJ-NP-Za-km-z]{32,44})/);
  const h = u.searchParams.get('highlight_callout');
  if (m && h && /^[\w-]{4,80}$/.test(h)) return { mint: m[1], calloutId: h };
  return { bad: true };
}
function likeCard(i) {
  if (!st.taught.login || !st.taught.post) return '';
  const job = st.jobs?.like;
  if (job) {
    const ok = job.rows.filter(r => r.state === 'posted').length;
    if (!job.done) pollWhileRunning();
    const whose = job.owner ? `${esc(nameOf(job.owner))}'s callout` : 'the callout';
    return `<div class="card" style="margin:16px 0 0">
      <div class="row"><b>${job.done ? `Liked from ${ok} of ${job.rows.length}` : `Liking ${whose}…`}</b>${job.done ? '<button class="btn sm" id="lkDone">Close</button>' : '<span class="badge on live"><span class="dot"></span>keep pump.fun open</span>'}</div>
      ${job.calloutId && job.mint ? `<p class="hint mono" style="margin:6px 0 0">pump.fun/callouts/${esc(short(job.mint))}/${esc(job.calloutId)}</p>` : ''}
      <div class="list" style="margin-top:10px">${job.rows.map(r => `<div class="item">${statusDot(r.state)}<div class="grow"><div class="name">${esc(nameOf(r.address))}</div><div class="sub" style="white-space:normal;${r.error ? 'color:var(--loss)' : ''}">${esc(r.error || r.detail || r.state)}</div></div></div>`).join('')}</div>
    </div>`;
  }
  const link = parseCalloutLink(likeUi.link);
  const owner = walletOf(store.get('likeOwner', st.selected)) ? store.get('likeOwner', st.selected) : st.selected;
  const isOn = (w) => likeEx ? !likeEx.has(w.address) : w.address !== owner;
  const on_ = st.wallets.filter(isOn);
  const target = link && !link.bad ? 'link' : i ? 'owner' : null;
  const canGo = target && on_.length;
  return `<div class="card" style="margin:12px 0 0">
    <b>Like a callout · View as poster</b>
    <div class="sub" style="margin-top:4px">Like: each ticked wallet signs in to pump.fun and likes it (reruns are safe). View as poster: switches pump.fun to the wallet that posted it, opens it (up to 2 times per callout), then switches back.</div>
    <label class="field" style="margin-top:10px"><span class="lbl">${i ? `Whose callout on ${esc(i.ticker ? '$' + i.ticker : i.name || 'this coin')} (the poster)` : 'Which of your wallets posted it'}</span>
      <select id="lkOwner">${st.wallets.map(w => `<option value="${w.address}" ${w.address === owner ? 'selected' : ''}>${esc(w.name)}${w.address === st.selected ? ' (active)' : ''}</option>`).join('')}</select></label>
    <label class="field"><span class="lbl">${i ? 'Or paste a callout link' : 'Callout link'}</span><input id="lkLink" placeholder="pump.fun/callouts/…" value="${esc(likeUi.link)}" autocomplete="off" spellcheck="false"></label>
    ${link?.bad ? `<p class="hint" style="margin:4px 0 0;color:var(--warn)">${link.reply ? "That's a reply, not a callout. Paste the callout's own link." : "That doesn't look like a pump.fun callout link."}</p>` : link ? '<p class="hint" style="margin:4px 0 0">Liking the callout from this link.</p>' : ''}
    <div style="display:flex;gap:8px;align-items:center;margin-top:12px"><span class="sub">Which wallets</span><button class="btn sm ghost" id="lkAll">All</button><button class="btn sm ghost" id="lkNone">None</button><span class="sub">${on_.length} of ${st.wallets.length} ticked</span></div>
    <div class="fxlist">${st.wallets.map(w => `<label class="fx"><input type="checkbox" data-lk="${w.address}" ${isOn(w) ? 'checked' : ''}>${avatar(w, 'sm')}<span class="trunc">${esc(w.name)}</span></label>`).join('')}</div>
    <p class="err" id="lkErr"></p>
    ${sv.msg ? `<p class="ok" style="margin:6px 0 0">${esc(sv.msg)}</p>` : ''}<p class="err" id="svErr">${esc(sv.err)}</p>
    <div class="actions" style="margin-top:10px"><button class="btn primary" id="lkGo" ${canGo ? '' : 'disabled'}>${!target ? 'Open a coin or paste a link' : on_.length ? `Like from ${plural(on_.length, 'wallet')}` : 'Tick at least 1 wallet'}</button><button class="btn" id="svGo" ${target && !sv.busy ? '' : 'disabled'}>${sv.busy ? 'Opening…' : `View as ${esc(nameOf(owner))}`}</button></div>
    <p class="hint" style="margin:6px 0 0">View as poster opens it up to 2 times per callout, only from the wallet that posted it.</p>
  </div>`;
}
// Website: paste many callout links; every ticked wallet likes all of them through the Truth relay.
function parseCalloutLinks(text) {
  const found = [], bad = [];
  for (const part of String(text || '').split(/[\s,]+/).map(x => x.trim()).filter(Boolean)) {
    const l = parseCalloutLink(part);
    if (!l || l.bad) { bad.push({ text: part, reply: !!l?.reply }); continue; }
    if (!found.some(f => f.calloutId === l.calloutId)) found.push(l);
  }
  return { found, bad };
}
function likeRunCard(job) {
  const ok = job.rows.filter(r => r.state === 'posted').length, n = job.targets?.length || 1;
  const finished = job.rows.filter(r => !['waiting', 'posting'].includes(r.state)).length;
  const dead = Object.entries(job.dead || {});
  const open = likeUi.open.has(job.id) || !job.done;
  const when = new Date(job.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `<div class="card" style="margin:10px 0 0">
    <div class="row"><b>${plural(n, 'callout')} · ${plural(job.rows.length, 'wallet')}</b>${job.done ? `<span class="inline"><button class="link muted xs" data-lkopen="${job.id}">${open ? 'Hide' : 'Details'}</button><button class="btn sm" data-lkclose="${job.id}">Close</button></span>` : `<span class="badge on live"><span class="dot"></span>${finished} of ${job.rows.length}</span>`}</div>
    <div class="sub" style="margin-top:2px">${job.done ? `${job.stopped ? 'Stopped' : 'Done'}: ${ok} of ${plural(job.rows.length, 'wallet')} liked` : 'Running'} · started ${esc(when)}</div>
    ${open ? `<div class="list" style="margin-top:8px">${job.rows.map(r => `<div class="item">${statusDot(r.state)}<div class="grow"><div class="name">${esc(nameOf(r.address))}</div><div class="sub" style="white-space:normal">${esc(r.detail || r.state)}</div>${r.error ? `<div class="sub" style="white-space:normal;color:var(--loss)">${esc(r.error)}</div>` : ''}</div></div>`).join('')}</div>` : ''}
    ${dead.length ? `<div class="note warn" style="margin-top:8px">${plural(dead.length, 'link')} couldn't be liked by anyone: ${dead.map(([id, why]) => `<span class="mono">${esc(id.slice(0, 8))}…</span> ${esc(why)}`).join(', ')}</div>` : ''}
  </div>`;
}
function viewLikeWeb(v) {
  const ae = document.activeElement, keepFocus = ae?.id === 'lkLinks' ? [ae.selectionStart, ae.selectionEnd, ae.scrollTop] : null;
  const runs = st.jobs?.likes || [];
  if (runs.some(r => !r.done)) pollWhileRunning();
  const runsHtml = runs.length ? `<div class="row sec-row" style="margin-top:16px"><h3 class="sec">Runs</h3>${runs.filter(r => r.done).length > 1 ? '<button class="link muted" id="lkClearDone">Close finished</button>' : ''}</div>${runs.map(likeRunCard).join('')}` : '';
  const { found, bad } = parseCalloutLinks(likeUi.links);
  const isOn = (w) => !(likeEx && likeEx.has(w.address));
  const on_ = st.wallets.filter(isOn);
  const canGo = found.length && on_.length && found.length <= 200;
  v.innerHTML = `<div class="card">
    <b>Like callouts</b>
    <div class="sub" style="margin-top:4px">Every ticked wallet signs in to pump.fun once and likes every callout you paste. Running it again is safe: callouts a wallet already liked are skipped.</div>
    <label class="field" style="margin-top:10px"><span class="lbl">Callout links, one per line</span><textarea id="lkLinks" rows="5" placeholder="pump.fun/callouts/…&#10;pump.fun/callouts/…" autocomplete="off" spellcheck="false">${esc(likeUi.links)}</textarea></label>
    <p class="hint" style="margin:4px 0 0">${found.length ? `${plural(found.length, 'callout')} ready.` : 'Paste one or more pump.fun callout links.'}${found.length > 200 ? ' Up to 200 at a time.' : ''}</p>
    ${bad.length ? `<p class="hint" style="margin:4px 0 0;color:var(--warn)">Skipping ${plural(bad.length, 'line')} that ${bad.length === 1 ? "isn't a callout link" : "aren't callout links"}${bad.some(b => b.reply) ? " (replies can't be liked here; paste the callout's own link)" : ''}: ${bad.slice(0, 3).map(b => `<span class="mono">${esc(b.text.slice(0, 40))}</span>`).join(', ')}${bad.length > 3 ? '…' : ''}</p>` : ''}
    <div style="display:flex;gap:8px;align-items:center;margin-top:12px"><span class="sub">Which wallets</span><button class="btn sm ghost" id="lkAll">All</button><button class="btn sm ghost" id="lkNone">None</button><span class="sub">${on_.length} of ${st.wallets.length} ticked</span></div>
    <div class="fxlist">${st.wallets.map(w => `<label class="fx"><input type="checkbox" data-lk="${w.address}" ${isOn(w) ? 'checked' : ''}>${avatar(w, 'sm')}<span class="trunc">${esc(w.name)}</span></label>`).join('')}</div>
    <p class="err" id="lkErr"></p>
    <div class="actions" style="margin-top:10px"><button class="btn primary" id="lkGo" ${canGo ? '' : 'disabled'}>${!found.length ? 'Paste callout links' : !on_.length ? 'Tick at least 1 wallet' : `Like ${plural(found.length, 'callout')} from ${plural(on_.length, 'wallet')}`}</button></div>
  </div>
  <p class="hint" style="margin-top:12px">Each run goes one wallet at a time. You can start more runs while others are going; a wallet in two runs takes turns. Keep this page open while they run.</p>
  ${runsHtml}`;
  $$('[data-lkclose]').forEach(b => b.onclick = async () => { likeUi.open.delete(b.dataset.lkclose); st = await send({ type: 'clearLikeRun', id: b.dataset.lkclose }); render(); });
  $$('[data-lkopen]').forEach(b => b.onclick = () => { const id = b.dataset.lkopen; likeUi.open.has(id) ? likeUi.open.delete(id) : likeUi.open.add(id); render(); });
  on('#lkClearDone', 'click', async () => { st = await send({ type: 'clearLikeRunsDone' }); render(); });
  const ta = $('#lkLinks');
  if (keepFocus) { ta.focus(); ta.setSelectionRange(keepFocus[0], keepFocus[1]); ta.scrollTop = keepFocus[2]; }
  const saveLinks = () => { likeUi.links = ta.value; store.set('likeLinks', likeUi.links); };
  ta.oninput = () => { saveLinks(); clearTimeout(viewLikeWeb.t); viewLikeWeb.t = setTimeout(() => { const pos = ta.selectionStart; render(); const t2 = $('#lkLinks'); if (t2) { t2.focus(); t2.setSelectionRange(pos, pos); } }, 400); };
  $$('[data-lk]').forEach(cb => cb.onchange = () => { likeEx ||= new Set(); cb.checked ? likeEx.delete(cb.dataset.lk) : likeEx.add(cb.dataset.lk); saveLikeEx(); render(); });
  on('#lkAll', 'click', () => { likeEx = new Set(); saveLikeEx(); render(); });
  on('#lkNone', 'click', () => { likeEx = new Set(st.wallets.map(w => w.address)); saveLikeEx(); render(); });
  on('#lkGo', 'click', async () => {
    const b = $('#lkGo'); b.disabled = true;
    try {
      saveLinks();
      const { found: list } = parseCalloutLinks(likeUi.links);
      await send({ type: 'likeRunWeb', targets: list.map(l => ({ mint: l.mint, calloutId: l.calloutId })), addresses: st.wallets.filter(isOn).map(w => w.address) });
      likeUi.links = ''; store.set('likeLinks', '');
      await refresh();
    } catch (e) { b.disabled = false; const el = $('#lkErr'); if (el) el.textContent = e.message; }
  });
}
function viewLike() {
  const v = $('#view');
  if (IS_WEB) return viewLikeWeb(v);
  if (!st.taught.login || !st.taught.post) {
    v.innerHTML = `<div class="empty" style="margin-top:16px"><b>Connect the pump.fun login first</b>Truth needs to learn pump.fun's sign-in once before your wallets can like anything.<br><button class="btn sm" id="toCallouts">Go to Callouts</button></div>`;
    on('#toCallouts', 'click', () => go({ tab: 'callouts' }));
    return;
  }
  if (!callout.info && !callout.error) { v.innerHTML = '<div class="sk row"></div><div class="sk row"></div>'; detectCoin().then(() => { if (tab === 'like' && !page) render(); }); return; }
  const i = callout.info;
  v.innerHTML = `${i ? coinHeader(i) : `<div class="note">${esc(callout.error)} You can still paste a callout link below. <button class="link" id="lkRecheck">Check again</button></div>`}
    ${likeCard(i)}
    <p class="hint" style="margin-top:12px">Keep the pump.fun tab open while it runs. You can close Truth.</p>`;
  on('#lkRecheck', 'click', () => { callout.error = ''; render(); });
  wireLike(i);
}
const sv = { busy: false, msg: '', err: '' };
function selfViewCard(i) {
  if (st.jobs?.like && !st.jobs.like.done) return '';
  const link = parseCalloutLink(likeUi.link);
  const owner = walletOf(store.get('svOwner', st.selected)) ? store.get('svOwner', st.selected) : st.selected;
  const target = link && !link.bad ? link : i?.ca ? { mint: i.ca } : null;
  return `<div class="card" style="margin:12px 0 0">
    <b>View as poster</b>
    <div class="sub" style="margin-top:4px">Switches pump.fun to the wallet that posted the callout, opens it, then switches back. Only the posting wallet, up to 2 times per callout.</div>
    <label class="field" style="margin-top:10px"><span class="lbl">Which of your wallets posted it</span>
      <select id="svOwner">${st.wallets.map(w => `<option value="${w.address}" ${w.address === owner ? 'selected' : ''}>${esc(w.name)}${w.address === st.selected ? ' (active)' : ''}</option>`).join('')}</select></label>
    <p class="hint" style="margin:6px 0 0">${link && !link.bad ? 'Opens the callout from the link above.' : i?.ca ? `Opens ${esc(i.ticker ? '$' + i.ticker : 'this coin')}'s page, where the callout shows. Paste the callout link above to open the callout itself.` : 'Open a coin on pump.fun or paste the callout link above.'}</p>
    ${sv.msg ? `<p class="ok" style="margin:6px 0 0">${esc(sv.msg)}</p>` : ''}<p class="err" id="svErr">${esc(sv.err)}</p>
    <div class="actions" style="margin-top:10px"><button class="btn" id="svGo" ${target && !sv.busy ? '' : 'disabled'}>${sv.busy ? 'Opening…' : `Open as ${esc(nameOf(owner))}`}</button></div>
  </div>`;
}

function wireLike(i) {
  on('#svOwner', 'change', (e) => { store.set('svOwner', e.target.value); sv.msg = sv.err = ''; render(); });
  on('#svGo', 'click', async () => {
    if (sv.busy) return;
    sv.busy = true; sv.msg = sv.err = ''; render();
    try {
      const t = await activeTab();
      if (!t?.url || !/^https:\/\/([a-z0-9-]+\.)*pump\.fun\//.test(t.url)) throw new Error('This runs on a pump.fun tab, so it needs the Truth extension. The website handles buys, sells, sends and holdings.');
      const link = parseCalloutLink($('#lkLink')?.value || likeUi.link);
      if (link?.bad) throw new Error("That link isn't a pump.fun callout");
      const owner = walletOf(store.get('likeOwner', st.selected)) ? store.get('likeOwner', st.selected) : st.selected;
      await send({ type: 'selfView', tabId: t.id, owner, ...(link ? { mint: link.mint, calloutId: link.calloutId } : { mint: i?.ca }) });
      sv.msg = `Opened as ${nameOf(owner)} and switched back.`;
    } catch (e) { sv.err = e.message; }
    sv.busy = false; render();
  });
  on('#lkDone', 'click', async () => { st = await send({ type: 'clearJob', kind: 'like' }); render(); });
  const ensureEx = () => { if (!likeEx) { const owner = store.get('likeOwner', st.selected); likeEx = new Set(st.wallets.some(w => w.address === owner) ? [owner] : []); } };
  $$('[data-lk]').forEach(cb => cb.onchange = () => { ensureEx(); cb.checked ? likeEx.delete(cb.dataset.lk) : likeEx.add(cb.dataset.lk); saveLikeEx(); render(); });
  on('#lkAll', 'click', () => { likeEx = new Set(); saveLikeEx(); render(); });
  on('#lkNone', 'click', () => { likeEx = new Set(st.wallets.map(w => w.address)); saveLikeEx(); render(); });
  on('#lkOwner', 'change', (e) => { store.set('likeOwner', e.target.value); sv.msg = sv.err = ''; render(); });
  on('#lkLink', 'change', (e) => { likeUi.link = e.target.value; render(); });
  on('#lkLink', 'paste', () => setTimeout(() => { likeUi.link = $('#lkLink')?.value || ''; render(); }, 0));
  on('#lkGo', 'click', async () => {
    const b = $('#lkGo'); b.disabled = true;
    try {
      likeUi.link = $('#lkLink')?.value || likeUi.link;
      const t = await activeTab();
      if (!t?.url || !/^https:\/\/([a-z0-9-]+\.)*pump\.fun\//.test(t.url)) throw new Error('This runs on a pump.fun tab, so it needs the Truth extension. The website handles buys, sells, sends and holdings.');
      const link = parseCalloutLink(likeUi.link);
      if (link?.bad) throw new Error("That link isn't a pump.fun callout");
      const owner = walletOf(store.get('likeOwner', st.selected)) ? store.get('likeOwner', st.selected) : st.selected;
      const isOn = (w) => likeEx ? !likeEx.has(w.address) : w.address !== owner;
      const addresses = st.wallets.filter(isOn).map(w => w.address);
      await send({ type: 'likeRun', tabId: t.id, addresses, ...(link ? { mint: link.mint, calloutId: link.calloutId } : { mint: i?.ca, owner }) });
      likeUi.link = '';
      await refresh();
    } catch (e) { b.disabled = false; const el = $('#lkErr'); if (el) el.textContent = e.message; }
  });
}

// ---------------- Quick reply (page) ----------------
function viewReply() {
  const v = $('#view');
  if (callout.autoSubmit === null) callout.autoSubmit = !!st.settings.autoSubmit;
  if (!callout.info && !callout.error) { v.innerHTML = '<div class="sk row"></div>'; detectCoin().then(() => tab === 'reply' && render()); return; }
  if (!callout.info) { v.innerHTML = `<div class="empty"><b>No coin open</b>${esc(callout.error)}<br><button class="btn sm" id="rt">Check again</button></div>`; on('#rt', 'click', () => { callout.error = ''; render(); }); return; }
  const i = callout.info, w = selectedWallet();
  v.innerHTML = `
    ${coinHeader(i)}
    <label class="field"><span class="lbl">Text</span><textarea id="txt" rows="5">${esc(callout.text)}</textarea></label>
    <div class="row" style="margin-top:6px"><button class="link" id="reset">Reset to template</button><span class="muted xs">{name} {ticker} {ca} {link}</span></div>
    <label class="check"><input type="checkbox" id="auto" ${callout.autoSubmit ? 'checked' : ''}> Post it (otherwise just fill the reply box)</label>
    <p class="hint">Posts as whichever wallet pump.fun is signed in with. Connect pump.fun with <b>Truth</b> so that's <b>${esc(w?.name || 'your active wallet')}</b>.</p>
    <p class="err" id="err">${esc(callout.status.startsWith('!') ? callout.status.slice(1) : '')}</p>
    <p class="ok" id="okmsg">${esc(callout.status && !callout.status.startsWith('!') ? callout.status : '')}</p>
    <div class="actions"><button class="btn primary" id="post">${callout.autoSubmit ? 'Post reply' : 'Fill reply box'}</button></div>`;
  on('#txt', 'input', (e) => callout.text = e.target.value);
  on('#reset', 'click', () => { callout.text = fillTemplate(st.settings.template, i); render(); });
  on('#auto', 'change', (e) => { callout.autoSubmit = e.target.checked; render(); });
  on('#post', 'click', async () => {
    if (!callout.text.trim()) return;
    $('#post').disabled = true;
    try {
      const t = await pumpTab();
      const r = await chrome.tabs.sendMessage(t.id, { type: 'callout', text: callout.text, autoSubmit: callout.autoSubmit });
      if (!r?.ok) throw new Error(r?.error || 'Failed');
      callout.status = r.result.note ? '!' + r.result.note : r.result.posted ? 'Posted.' : 'Filled the reply box. Hit post on pump.fun.';
    } catch (e) { callout.status = '!' + e.message; }
    render();
  });
}

// ---------------- Activity + PnL ----------------
const chipFor = (ok, n) => ok === n ? '<span class="badge good">Done</span>' : ok ? '<span class="badge warn">Partial</span>' : '<span class="badge bad">Failed</span>';
function actEntry(e) {
  const open = act.open === e.id;
  let icon, cls, title, sub, amt = '', chip, details = '';
  if (e.kind === 'buy' || e.kind === 'sell') {
    const ok = e.rows.filter(r => r.state === 'bought' || r.state === 'sold');
    const sol = e.kind === 'buy' ? ok.reduce((x, r) => x + Number(r.lamports || 0), 0) / 1e9 : ok.reduce((x, r) => x + Number(r.solChange || 0), 0);
    icon = e.kind === 'buy' ? I.receive : I.send; cls = e.kind;
    title = `${e.kind === 'buy' ? 'Bought' : 'Sold'} ${mintLabel(e.mint)}`;
    sub = `${ago(e.at)} · ${ok.length}/${plural(e.rows.length, 'wallet')}${e.kind === 'sell' && e.pct ? ` · ${e.pct}%` : ''}`;
    amt = ok.length ? `${e.kind === 'buy' ? '−' : '+'}${fmtNum(Math.abs(sol), 4)} SOL` : '';
    chip = chipFor(ok.length, e.rows.length);
    if (open) details = e.rows.map(r => `<div class="drow">${statusDot(r.state)}<span class="grow">${esc(nameOf(r.address))}${r.error ? ` <span style="color:var(--loss)">· ${esc(r.error)}</span>` : ''}</span><span class="num">${e.kind === 'buy' ? (r.lamports ? fromRaw(BigInt(r.lamports), 9) + ' SOL' : '') : r.solChange != null ? '+' + Number(r.solChange).toFixed(4) + ' SOL' : ''}</span>${r.signature ? `<a href="https://solscan.io/tx/${esc(r.signature)}" target="_blank" rel="noopener" title="Solscan">${I.ext}</a>` : ''}</div>`).join('')
      + `<div class="drow"><a href="https://pump.fun/coin/${esc(e.mint)}" target="_blank" rel="noopener">Open on pump.fun ${I.ext}</a></div>`;
  } else if (e.kind === 'callout') {
    const ok = e.rows.filter(r => r.state === 'posted').length;
    icon = I.callouts; cls = 'callout';
    title = `Callouts on ${mintLabel(e.mint)}`;
    sub = `${ago(e.at)} · ${ok}/${plural(e.rows.length, 'wallet')}`;
    chip = chipFor(ok, e.rows.length);
    if (open) details = e.rows.map(r => `<div class="drow">${statusDot(r.state)}<span class="grow">${esc(nameOf(r.address))}${r.error ? ` <span style="color:var(--loss)">· ${esc(r.error)}</span>` : ''}</span></div>`).join('')
      + `<div class="drow"><a href="https://pump.fun/coin/${esc(e.mint)}" target="_blank" rel="noopener">Open on pump.fun ${I.ext}</a></div>`;
  } else {
    const n = e.recipients.length, okN = n - (e.notSent || []).length;
    let each = '';
    try { each = fmtNum(fromRaw(BigInt(e.per), e.decimals ?? 9), 6); } catch {}
    icon = I.send; cls = 'send';
    title = `Sent ${e.label || (e.asset?.kind === 'SOL' ? 'SOL' : 'tokens')}`;
    sub = `${ago(e.at)} · from ${esc(nameOf(e.from))} to ${plural(okN, 'wallet')}`;
    amt = each ? `${each} each` : '';
    chip = chipFor(okN, n);
    if (open) details = e.recipients.map(a => `<div class="drow">${statusDot((e.notSent || []).includes(a) ? 'failed' : 'posted')}<span class="grow">${esc(nameOf(a))}</span><span class="mono muted">${short(a)}</span></div>`).join('')
      + (e.error ? `<div class="drow" style="color:var(--loss)">${esc(e.error)}</div>` : '')
      + (e.signatures || []).map((s, k) => `<div class="drow"><a href="https://solscan.io/tx/${esc(s)}" target="_blank" rel="noopener">Transaction ${k + 1} on Solscan ${I.ext}</a></div>`).join('');
  }
  return `<button class="trow ${open ? 'open' : ''}" data-aopen="${e.id}" aria-expanded="${open}"><span class="aico ${cls}">${icon}</span><span class="grow"><span class="name">${esc(title)}</span><span class="sub">${sub}</span></span><span class="right"><span class="v num">${amt}</span>${chip}</span></button>${open ? `<div class="details">${details}</div>` : ''}`;
}

function viewActivity() {
  const v = $('#view');
  const seg = `<div class="seg actseg" style="margin:0 0 12px"><button data-am="activity" class="${act.mode === 'activity' ? 'active' : ''}">Activity</button><button data-am="pnl" class="${act.mode === 'pnl' ? 'active' : ''}">PnL</button></div>`;
  const wireSeg = () => $$('[data-am]').forEach(b => b.onclick = () => { act.mode = b.dataset.am; render(); });
  if (act.mode === 'pnl') { viewPnl(v, seg); wireSeg(); return; }
  if (!act.loaded) { act.loaded = true; loadLogs(); }
  const entries = [
    ...tlog.map(t => ({ ...t, kind: t.side, id: 't' + t.at })),
    ...alog.map(a => ({ ...a, id: a.kind[0] + a.at })),
  ].filter(e => { const mine = new Set(st.wallets.map(w => w.address)); return (e.rows || []).some(r => mine.has(r.address)) || mine.has(e.from); })
   .sort((x, y) => y.at - x.at).slice(0, 60);
  v.innerHTML = `${seg}${jobBanner()}
    <div class="list">${entries.length ? entries.map(actEntry).join('') : '<div class="empty"><b>No activity yet</b>Bundle trades, swaps, callouts and sends show up here.</div>'}</div>`;
  wireSeg(); wireBanner();
  $$('[data-aopen]').forEach(b => b.onclick = () => { act.open = act.open === b.dataset.aopen ? null : b.dataset.aopen; render(); });
}

// ---------------- Claim creator fees from every wallet at once ----------------
// Step 1 checks every wallet and shows what each would pay. Step 2 claims those, after you confirm.
let fees = {};
function feesHtml() {
  const r = fees.res; if (!r && !fees.err) return '';
  const box = (inner) => `<div class="card" style="margin:10px 0;padding:12px" role="status">${inner}</div>`;
  if (fees.err) return box(`<div class="row"><span class="neg">${esc(fees.err)}</span><button class="btn sm ghost" id="feeX">Close</button></div>`);
  const rows = r.rows.map(x => `<div class="row" style="padding:3px 0"><span>${esc(x.name)}</span><span class="num ${x.failed ? 'neg' : 'pos'}">${x.failed ? esc(x.note) : (r.send ? 'Claimed ' : '') + x.sol.toFixed(4) + ' SOL'}</span></div>`).join('');
  const notes = [r.low ? `${plural(r.low, 'wallet')} skipped: under 0.002 SOL, so ${r.low === 1 ? 'it' : 'they'} can't pay the claim fee.` : '', r.failed ? `${plural(r.failed, 'wallet')} couldn't be ${r.send ? 'claimed' : 'checked'}.` : ''].filter(Boolean).join(' ');
  if (r.send) return box(`<div class="row"><b>${r.count ? `Claimed ${r.total.toFixed(4)} SOL from ${plural(r.count, 'wallet')}` : 'Nothing was claimed'}</b><button class="btn sm ghost" id="feeX">Close</button></div>${rows}${notes ? `<p class="hint" style="margin:6px 0 0">${notes}</p>` : ''}`);
  return box(`<div class="row"><b>${r.count ? `${r.total.toFixed(4)} SOL to claim in ${plural(r.count, 'wallet')}` : `Nothing to claim in ${plural(r.checked, 'wallet')}`}</b><span class="inline">${r.count ? `<button class="btn sm primary" id="feeGo" ${fees.busy ? 'disabled' : ''}>Claim ${r.total.toFixed(4)} SOL</button>` : ''}<button class="btn sm ghost" id="feeX">Close</button></span></div>${rows}
    <p class="hint" style="margin:6px 0 0">${r.count ? 'Each wallet claims into itself and pays its own network fee. ' : 'None of these wallets has creator fees waiting. A coin that shares its fees between wallets pays out on pump.fun itself, not here. '}${notes}</p>`);
}
async function feesCheck() {
  if (fees.busy) return;
  fees = { busy: 'check' }; render();
  try { fees = { res: await send({ type: 'claimAllFees', send: false }) }; } catch (e) { fees = { err: e.message }; }
  render();
}
async function feesClaim() {
  const r = fees.res; if (fees.busy || !r || r.send || !r.count) return;
  fees.busy = 'claim'; render();
  try { fees = { res: await send({ type: 'claimAllFees', send: true, addresses: r.rows.filter(x => x.sol > 0).map(x => x.address) }) }; if (fees.res.count) toast(`Claimed ${fees.res.total.toFixed(4)} SOL in creator fees`); }
  catch (e) { fees = { err: e.message }; }
  render(); if (fees.res?.count) loadPnl(true);
}
const feesBar = () => `<div class="row" style="margin:0 0 8px"><span class="muted xs">pump.fun creator fees, every wallet</span><button class="btn sm primary" id="feeAll" ${fees.busy ? 'disabled' : ''}>${fees.busy === 'check' ? 'Checking…' : fees.busy === 'claim' ? 'Claiming…' : 'Claim creator fees'}</button></div>${feesHtml()}`;
setInterval(async () => { const el = document.getElementById('pnlProg'); if (!el) return; try { const p = await send({ type: 'pnlProgress' }); if (p?.total && document.getElementById('pnlProg')) el.textContent = `${p.done} of ${p.total} wallets read`; } catch {} }, 1000);
const feesWire = () => { on('#feeAll', 'click', feesCheck); on('#feeGo', 'click', feesClaim); on('#feeX', 'click', () => { fees = {}; render(); }); };
function viewPnl(v, seg) {
  seg += feesBar(); setTimeout(feesWire, 0);   // there while the history is still loading, and if it fails
  if (pnl === null) loadPnl();
  if (pnl === 'loading' || pnl === null) { v.innerHTML = seg + '<div class="pnlhero glass"><div class="sk big"></div><div class="sk" style="width:40%;margin-top:10px"></div></div><p class="hint center">Reading your wallets\' trade history. The first time can take a few minutes with many wallets; after that only wallets with new trades are read.</p><p class="hint center num" id="pnlProg" aria-live="polite"></p><div class="sk row"></div><div class="sk row"></div>'; return; }
  if (pnl.error) { v.innerHTML = seg + `<div class="note bad"><b>Couldn't load PnL from pump.fun.</b> ${esc(pnl.error)}<div class="actions end"><button class="btn sm" id="rl">Try again</button></div></div>`; on('#rl', 'click', () => loadPnl(true)); return; }
  // The time period picked at the top drives every figure on the page and the chart. "All" is the whole history.
  const per = chartRange !== 'all' && pnl.source === 'chain' && pnl.periods?.[chartRange] ? chartRange : 'all';
  const pv = per === 'all' ? pnl : { ...pnl, ...pnl.periods[per] }, perLabel = rangeLabel(per);
  const perSeg = pnl.source === 'chain' ? `<div class="row" style="margin:0 0 8px"><span class="muted xs">Time period</span><div>${rangeSeg('Time period')}</div></div>` : '';
  if (customHours(chartRange) && pnl.source === 'chain' && !pnl.periods?.[chartRange]) loadCustomPeriod(chartRange);
  seg += perSeg;
  // Open bags are valued as one combined sell across the wallets (price impact), not at market cap.
  const imp = per === 'all' && portReady() ? port.totals.pnlImpactUsd || 0 : 0;
  const t = imp ? { ...pv.totals, pnl: pv.totals.pnl - imp, unrealized: pv.totals.unrealized - imp, valueUsd: pv.totals.valueUsd != null ? pv.totals.valueUsd - imp : null } : pv.totals;
  if (imp) { t.pct = t.bought > 0 ? t.pnl / t.bought * 100 : null; t.pnlSol = pnl.solPrice ? t.pnl / pnl.solPrice : null; }
  pnlCardData.all = { title: `All ${plural(st.wallets.length, 'wallet')}`, sub: per === 'all' ? 'Total PnL' : `PnL · last ${perLabel}`, pnlUsd: t.pnl, pnlSol: t.pnlSol ?? null, pct: t.pct ?? null,
    stats: [['Realized', signed(t.realized)], ['Unrealized', signed(t.unrealized)], ['Bought', fmtUsd(t.bought)], ['Coins', String((t.open || 0) + (t.closed || 0))]] };
  const open = pv.positions.filter(x => !x.exited);
  const best = pv.positions[0], worst = pv.positions[pv.positions.length - 1];
  v.innerHTML = `${seg}
    <div class="pnlhero glass">
      <div class="row"><span class="eyebrow" style="color:var(--text-2)">All ${plural(st.wallets.length, 'wallet')} · PnL${per === 'all' ? (chartRange !== 'all' && pnl.source === 'chain' ? ' · all time (loading ' + rangeLabel(chartRange) + '…)' : '') : ' · last ' + perLabel}</span><span class="inline"><button class="btn sm" data-pnlcard="all">PnL card</button><button class="btn icon ghost" id="rf" title="Refresh" aria-label="Refresh">${I.refresh}</button></span></div>
      <div class="pnl-big ${tone(t.pnl)} num">${signed(t.pnl)}</div>
      <div class="pnl-sub num">${t.pnlSol != null ? `<b class="${tone(t.pnlSol)}">${t.pnlSol > 0 ? '+' : ''}${fmtNum(t.pnlSol, 2)} SOL</b> · ` : ''}${t.pct == null ? '' : `<span class="${tone(t.pct)}">${t.pct > 0 ? '+' : ''}${t.pct.toFixed(1)}%</span> on `}${fmtUsd(t.bought)} bought${pnl.solPrice ? ` · SOL ${fmtUsd(pnl.solPrice)}` : ''}</div>
      <div class="pnl-grid">
        <div><span class="k">Realized</span><span class="v num ${tone(t.realized)}">${signed(t.realized)}</span></div>
        <div><span class="k" title="As if every wallet sold at once">Unrealized${imp ? ' (sell fill)' : ''}</span><span class="v num ${tone(t.unrealized)}">${signed(t.unrealized)}</span></div>
        <div><span class="k">Portfolio</span><span class="v num">${fmtUsd(t.valueUsd)}</span></div>
        <div><span class="k">Positions</span><span class="v num">${t.open} open · ${t.closed} closed</span></div>
        ${t.fees ? `<div><span class="k">Creator fees</span><span class="v num pos">${signed(t.fees)} · ${fmtNum(t.feeSol, 3)} SOL</span></div>` : ''}
      </div>
    </div>
    ${pnl.source === 'chain' ? pnlChartHtml(pnl) : ''}
    ${pnl.source === 'chain' ? pnlCalHtml(pnl) : ''}
    ${best && worst && pv.positions.length > 1 ? `<div class="grid2" style="margin-top:8px">
      <div class="card tight glass"><span class="muted xs">Best</span><div class="name trunc">${esc(best.symbol ? '$' + best.symbol : best.name || short(best.mint))}</div><div class="num pos" style="font-weight:700">${signed(best.pnlUsd)}</div></div>
      <div class="card tight glass"><span class="muted xs">Worst</span><div class="name trunc">${esc(worst.symbol ? '$' + worst.symbol : worst.name || short(worst.mint))}</div><div class="num neg" style="font-weight:700">${signed(worst.pnlUsd)}</div></div>
    </div>` : ''}
    <h3 class="sec">By wallet</h3>
    ${(() => { const bad = pv.wallets.filter(w => w.error); if (!bad.length) return '';
      const why = pnl.chainError ? `Reading the on-chain history failed (${esc(pnl.chainError)}), so this fell back to pump.fun, which doesn't answer websites.` : pnl.noHelius ? 'PnL needs a Helius RPC: add one in Settings. Without it this falls back to pump.fun, which doesn\'t answer websites.' : esc(bad[0].error);
      return `<div class="note bad" style="margin-bottom:8px"><b>No data for ${bad.length === pv.wallets.length ? 'any wallet' : plural(bad.length, 'wallet')}.</b> ${why}<div class="actions end"><button class="btn sm" id="rl2">Try again</button></div></div>`; })()}
    <div class="list">${pv.wallets.map(w => { const p = w.realized + w.unrealized; return `
      <div class="item glass">${avatar(walletOf(w.address), 'sm')}<div class="grow"><div class="name">${esc(nameOf(w.address))}${w.error ? `<span class="badge bad" title="${esc(w.error)}">no data</span>` : ''}</div><div class="sub num">${w.valueUsd != null ? fmtUsd(w.valueUsd) + ' · ' : ''}${w.sol != null ? fmtNum(w.sol, 3) + ' SOL · ' : ''}${w.open} open${w.feeSol ? ` · ${fmtNum(w.feeSol, 3)} SOL fees` : ''}</div></div>
        <div class="right"><div class="v num ${tone(p)}">${signed(p)}</div><div class="sub num">${w.bought ? fmtUsd(w.bought) + ' in' : ''}</div></div></div>`; }).join('')}</div>
    ${pnl.source === 'chain' ? `<h3 class="sec">${per === 'all' ? 'Trades by coin' : 'Coins traded in the last ' + perLabel} · ${pv.positions.length}</h3>` : `<h3 class="sec">Open positions · ${open.length}</h3>`}
    <div class="list">${(pnl.source === 'chain' ? pv.positions : open).length ? (pnl.source === 'chain' ? pv.positions : open).slice(0, 40).map(x => `
      <div class="item glass"><span class="ico">${esc((x.symbol || x.name || '?').slice(0, 2).toUpperCase())}</span>
        <div class="grow"><div class="name">${esc(x.symbol ? '$' + x.symbol : x.name || short(x.mint))}${pnl.source === 'chain' ? (x.exited ? ' <span class="badge">sold</span>' : ' <span class="badge on">holding</span>') : ''}</div><div class="sub">${x.group ? plural(x.group, 'wallet') + ' together' : esc(nameOf(x.wallet))} · <a href="https://pump.fun/coin/${esc(x.mint)}" target="_blank" rel="noopener">pump.fun</a></div></div>
        <div class="right"><div class="v num ${tone(x.pnlUsd)}">${signed(x.pnlUsd)}</div><div class="sub num ${tone(x.pct)}">${x.pct > 0 ? '+' : ''}${x.pct.toFixed(1)}%</div></div></div>`).join('') : `<div class="empty glass">${per === 'all' ? 'No open positions.' : 'No trades in the last ' + perLabel + '.'}</div>`}</div>
    <p class="hint" style="margin-top:10px">${per === 'all' ? '' : `Last ${perLabel}: Realized is profit on sells made in this period plus creator fees claimed in it. Bought is what you spent on buys in it. Unrealized covers the bags you still hold of coins you traded in it, at today's price. `}${pnl.source === 'chain' ? `From every buy and sell in these wallets' on-chain history${pnl.historyFrom ? ` since ${new Date(pnl.historyFrom).toLocaleDateString()}` : ''}, including sold bags, trades made outside Truth and claimed creator fees (counted as realized profit). Coins bought before that aren't counted. Updated ${ago(pnl.at)}.` : `From pump.fun's position tracking (coins still held only). Use a Helius RPC in Settings to count sold bags too. Updated ${ago(pnl.at)}.`}</p>`;
  on('#rf', 'click', () => loadPnl(true));
  on('#rl2', 'click', () => loadPnl(true));
  wirePnlChart(pnl);
  wirePnlCal(pnl);
}

// ---------------- follow each other on pump.fun ----------------
function followCard() {
  if (st.wallets.length < 2) return '';
  const job = st.jobs?.follow;
  if (job) {
    const ok = job.rows.filter(r => r.state === 'posted').length;
    if (!job.done) pollWhileRunning();
    const title = job.kind === 'unfollow' ? (job.done ? `Unfollow ${ok ? 'done' : 'failed'}: ${esc(nameOf(job.rows[0].address))}` : `Unfollowing everyone ${esc(nameOf(job.rows[0].address))} follows…`) : job.done ? `Done: ${ok} of ${job.rows.length} wallets` : job.focus ? 'Following the focus wallets…' : 'Following each other…';
    return `<div class="card" style="margin:0 0 16px">
      <div class="row"><b>${title}</b>${job.done ? '<button class="btn sm" id="fwDone">Close</button>' : '<span class="badge on live"><span class="dot"></span>keep pump.fun open</span>'}</div>
      ${!job.done && job.step ? `<div class="sub" style="margin-top:6px">${esc(job.step)}</div>` : ''}
      <div class="list" style="margin-top:10px">${job.rows.map(r => `<div class="item">${statusDot(r.state)}<div class="grow"><div class="name">${esc(nameOf(r.address))}</div><div class="sub" style="white-space:normal;${r.error || /failed/.test(r.detail || '') ? 'color:var(--loss)' : ''}">${esc(r.error || r.detail || r.state)}</div></div></div>`).join('')}</div>
    </div>`;
  }
  const ready = st.taught.login && st.taught.post;
  const inc = st.wallets.filter(w => !followEx.has(w.address));
  const focusMode = store.get('fwMode', 'all') === 'focus';
  const foc = st.wallets.filter(w => followFocus.has(w.address));
  const picker = (id, n, label, total, extra) => `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px">
      <span class="sub">Pick first</span>
      <input id="${id}N" inputmode="numeric" maxlength="3" value="${esc(n)}" aria-label="${label}" style="width:56px">
      <button class="btn sm" id="${id}First">Pick</button>
      ${extra ? `<button class="btn sm ghost" id="${id}All">All</button>` : ''}
      <button class="btn sm ghost" id="${id}None">None</button>
      <span class="sub">${total} of ${st.wallets.length} ticked</span>
    </div>`;
  const list = (attr, isOn) => `<div class="fxlist">${st.wallets.map(w => `<label class="fx"><input type="checkbox" ${attr}="${w.address}" ${isOn(w) ? 'checked' : ''}>${avatar(w, 'sm')}<span class="trunc">${esc(w.name)}</span></label>`).join('')}</div>`;
  // Followers in focus mode: ticked wallets, minus any that would have no one to follow.
  const pairs = focusMode ? inc.filter(w => foc.some(t => t.address !== w.address)).length : inc.length;
  const ext = followExtra.length;
  const pairsX = focusMode ? inc.filter(w => ext || foc.some(t => t.address !== w.address)).length : inc.length;
  const canGo = ready && (focusMode ? (foc.length + ext) >= 1 && pairsX >= 1 : (inc.length >= 2 || (inc.length >= 1 && ext >= 1)));
  const extLabel = ext ? ` + ${plural(ext, 'account')}` : '';
  const goLabel = focusMode
    ? (!(foc.length + ext) ? 'Pick wallets or paste addresses to follow' : !pairsX ? 'Pick wallets to do the following' : `Follow ${foc.length ? plural(foc.length, 'focus wallet') : ''}${foc.length && ext ? ' + ' : ''}${ext ? plural(ext, 'outside account') : ''} · from ${plural(pairsX, 'wallet')}`)
    : (inc.length >= 2 ? `Follow each other${extLabel} · ${plural(inc.length, 'wallet')}` : inc.length >= 1 && ext ? `Follow ${plural(ext, 'account')} · from ${plural(inc.length, 'wallet')}` : 'Tick at least 2 wallets, or paste addresses');
  const extraBox = `<div class="fxextra" style="margin-top:18px;padding-top:16px;border-top:1px solid var(--line)">
      <div class="row" style="align-items:baseline"><b class="grow">Also follow these accounts</b>${ext ? `<button class="btn sm ghost" id="fxtClear">Clear ${ext}</button>` : ''}</div>
      <div class="sub" style="margin-top:4px">Paste wallet addresses or pump.fun profile links, one per line or comma separated. Every ticked wallet follows them. Paste a profile address, not a coin CA.</div>
      <textarea id="fxtIn" rows="4" spellcheck="false" placeholder="7xKX…9fQ2&#10;https://pump.fun/profile/…" style="width:100%;margin-top:10px;font-family:var(--mono);font-size:12.5px">${esc(fxDraft.text)}</textarea>
      <div class="actions" style="margin-top:8px;justify-content:flex-start;gap:8px"><button class="btn sm primary" id="fxtAdd">Add addresses</button>${fxDraft.bad.length ? `<span class="sub" style="color:var(--warn)">Skipped ${plural(fxDraft.bad.length, 'line')} that ${fxDraft.bad.length === 1 ? "isn't" : "aren't"} an address: ${esc(fxDraft.bad.slice(0, 3).join(', '))}${fxDraft.bad.length > 3 ? '…' : ''}</span>` : ''}</div>
      ${ext ? `<div class="fxlist" style="margin-top:10px">${followExtra.map(a => `<span class="fx" style="justify-content:space-between">${avatarFor(a, a.slice(0, 2))}<span class="mono trunc grow">${esc(short(a))}</span><button class="btn icon ghost" data-fxrm="${a}" aria-label="Remove ${esc(a)}" title="Remove">${I.x}</button></span>`).join('')}</div>` : ''}
    </div>`;
  return `<div class="card" style="margin:0 0 16px">
    <b>Follow on pump.fun</b>
    <div class="seg"><button data-fwmode="all" class="${focusMode ? '' : 'active'}">All follow all</button><button data-fwmode="focus" class="${focusMode ? 'active' : ''}">All follow a few</button></div>
    ${focusMode ? `
    <div style="margin-top:14px"><b>1. Get followed</b><div class="sub" style="margin-top:4px">The focus wallets. Every follower below follows all of these.</div></div>
    ${picker('ff', store.get('ffN', 20), 'How many focus wallets to pick', foc.length, false)}
    ${list('data-ff', w => followFocus.has(w.address))}
    <div style="margin-top:16px"><b>2. Do the following</b><div class="sub" style="margin-top:4px">These wallets sign in and follow the focus wallets. Truth remembers your picks.</div></div>
    ${picker('fx', store.get('fxN', st.wallets.length), 'How many followers to pick', inc.length, true)}
    ${list('data-fx', w => !followEx.has(w.address))}`
    : `<div class="sub" style="margin-top:8px">Ticked wallets all follow each other. Untick any you want left out: they won't follow or be followed. Truth remembers your picks.</div>
    ${picker('fx', store.get('fxN', 10), 'How many wallets to pick', inc.length, true)}
    ${list('data-fx', w => !followEx.has(w.address))}`}
    ${extraBox}
    ${ready ? '' : '<p class="hint" style="margin-bottom:0">Connect the pump.fun login in the Callouts tab first.</p>'}
    <p class="err" id="fwErr"></p>
    <div class="actions" style="margin-top:10px"><button class="btn primary" id="fwGo" ${canGo ? '' : 'disabled'}>${goLabel}</button></div>
    <p class="hint" style="margin-bottom:0">Open Truth from a pump.fun tab and keep that tab open until it finishes.</p>
  </div>`;
}
function wireFollow() {
  $$('[data-fx]').forEach(cb => cb.onchange = () => { cb.checked ? followEx.delete(cb.dataset.fx) : followEx.add(cb.dataset.fx); saveFollowEx(); render(); });
  $$('[data-ff]').forEach(cb => cb.onchange = () => { cb.checked ? followFocus.add(cb.dataset.ff) : followFocus.delete(cb.dataset.ff); saveFollowFocus(); render(); });
  $$('[data-fwmode]').forEach(b => b.onclick = () => { store.set('fwMode', b.dataset.fwmode); render(); });
  on('#fxtIn', 'input', (e) => { fxDraft.text = e.target.value; });
  on('#fxtAdd', 'click', () => {
    const { good, bad, mine } = parseAddrList($('#fxtIn')?.value || fxDraft.text);
    const before = followExtra.length;
    followExtra = [...new Set([...followExtra, ...good])].slice(0, 500);
    saveFollowExtra();
    fxDraft.text = ''; fxDraft.bad = bad;
    const added = followExtra.length - before;
    toast(added ? `Added ${plural(added, 'address', 'addresses')}${mine.length ? ` · ${mine.length} already in Truth` : ''}` : mine.length ? 'Those are already wallets in Truth' : 'No new addresses found');
    render();
  });
  on('#fxtClear', 'click', () => { followExtra = []; saveFollowExtra(); fxDraft.bad = []; render(); });
  $$('[data-fxrm]').forEach(b => b.onclick = () => { followExtra = followExtra.filter(a => a !== b.dataset.fxrm); saveFollowExtra(); render(); });
  // Quick picks: tick only the first N wallets (in list order), all of them, or none.
  const pickFirst = (n) => { followEx.clear(); st.wallets.forEach((w, i) => { if (i >= n) followEx.add(w.address); }); saveFollowEx(); render(); };
  const pickFocus = (n) => { followFocus = new Set(st.wallets.slice(0, n).map(w => w.address)); saveFollowFocus(); render(); };
  const wirePicker = (id, min, apply) => {
    on(`#${id}First`, 'click', () => {
      const n = parseInt($(`#${id}N`).value, 10);
      if (!(n >= min)) { const el = $('#fwErr'); if (el) el.textContent = `Pick at least ${min} wallet${min > 1 ? 's' : ''}`; $(`#${id}N`).focus(); return; }
      store.set(`${id}N`, n); apply(n);
    });
    on(`#${id}N`, 'keydown', (e) => { if (e.key === 'Enter') $(`#${id}First`).click(); });
    on(`#${id}All`, 'click', () => apply(st.wallets.length));
    on(`#${id}None`, 'click', () => apply(0));
  };
  wirePicker('fx', store.get('fwMode', 'all') === 'focus' ? 1 : 2, pickFirst);
  wirePicker('ff', 1, pickFocus);
  $$('[data-unf]').forEach(b => b.onclick = () => { wal.unfollowing = b.dataset.unf; wal.renaming = wal.removing = wal.moving = null; render(); });
  on('#unfCancel', 'click', () => { wal.unfollowing = null; render(); });
  on('#unfGo', 'click', async () => {
    const b = $('#unfGo'); b.disabled = true;
    try {
      const t = await activeTab();
      if (!t?.url || !/^https:\/\/([a-z0-9-]+\.)*pump\.fun\//.test(t.url)) throw new Error('This runs on a pump.fun tab, so it needs the Truth extension. The website handles buys, sells, sends and holdings.');
      await send({ type: 'unfollowRun', tabId: t.id, address: wal.unfollowing });
      wal.unfollowing = null; await refresh();
      $('#view')?.scrollTo({ top: 0 });
    } catch (e) { b.disabled = false; const el = $('#unfErr'); if (el) el.textContent = e.message; }
  });
  on('#fwDone', 'click', async () => { st = await send({ type: 'clearJob', kind: 'follow' }); render(); });
  on('#fwGo', 'click', async () => {
    const b = $('#fwGo'); b.disabled = true;
    try {
      const t = await activeTab();
      if (!t?.url || !/^https:\/\/([a-z0-9-]+\.)*pump\.fun\//.test(t.url)) throw new Error('This runs on a pump.fun tab, so it needs the Truth extension. The website handles buys, sells, sends and holdings.');
      const focusMode = store.get('fwMode', 'all') === 'focus';
      await send({ type: 'followRun', tabId: t.id, addresses: st.wallets.filter(w => !followEx.has(w.address)).map(w => w.address), ...(focusMode ? { targets: st.wallets.filter(w => followFocus.has(w.address)).map(w => w.address) } : {}), extra: followExtra });
      await refresh();
    } catch (e) { b.disabled = false; const el = $('#fwErr'); if (el) el.textContent = e.message; }
  });
}

// ---------------- groups ----------------
function renderEmptyGroup() {
  if (wal.mover) { root.innerHTML = '<main id="view" class="view" style="max-width:760px;margin:0 auto"></main>'; return viewMover(document.getElementById('view')); }
  const g = activeGroup(), others = (st.groups || []).filter(x => x.id !== g.id);
  root.innerHTML = `<main id="view" class="view" style="max-width:560px;margin:0 auto">
    <div class="empty" style="margin-top:48px"><b>${esc(g.name)} has no wallets yet</b>Switch to a group that has wallets, or add wallets to this one.
      ${others.length ? `<div class="list" style="margin-top:16px;text-align:left">${others.map(x => `<button class="row-btn" data-eg="${esc(x.id)}"><span class="grow"><span class="name">${esc(x.name)}</span><span class="sub">${plural(x.count || 0, 'wallet')}</span></span>${I.right || ''}</button>`).join('')}</div>` : ''}
      <div class="actions col" style="margin-top:16px">
        ${(st.allCount || 0) ? '<button class="btn primary" id="egMove">Add wallets here</button>' : ''}
        <button class="btn ${(st.allCount || 0) ? '' : 'primary'}" id="egAdd">${I.plus} Add wallet</button>
        ${others.length ? '<button class="btn danger" id="egDel">Delete this group</button>' : ''}
        <button class="btn ghost" id="egLock">Lock</button>
      </div></div></main>`;
  $$('[data-eg]').forEach(b => b.onclick = async () => { b.disabled = true; try { st = await send({ type: 'groupSwitch', id: b.dataset.eg }); afterGroupChange(); render(); } catch (e) { b.disabled = false; toast(e.message); } });
  on('#egMove', 'click', () => openMover(g.id));
  on('#egAdd', 'click', () => openAdd());
  on('#egLock', 'click', async () => { await send({ type: 'lock' }); refresh(); });
  on('#egDel', 'click', async () => { try { st = await send({ type: 'groupDelete', id: g.id }); afterGroupChange(); toast(`Deleted ${g.name}`); render(); } catch (e) { toast(e.message); } });
}
// Add wallets to a group: tick wallets from any groups at once and put them in a new or existing group. They stay in
// the groups they're already in unless that's switched off.
// Ticking and searching change the page in place (no re-draw), so it stays quick with a lot of wallets.
async function openMover(to = '') {
  try { wal.mover = { list: await send({ type: 'walletsAll' }), sel: new Set(), to: to || '__new', name: '', from: '', q: '', keep: true }; }
  catch (e) { return toast(e.message); }
  closeSheet(); go({ tab: 'wallets' });
  // Balances help tell wallets apart; the list works without them.
  const m = wal.mover; send({ type: 'balances', addresses: m.list.map(w => w.address) }).then(x => { m.bal = x; if (wal.mover === m) for (const el of document.querySelectorAll('[data-mbal]')) el.textContent = mvBal(m, el.dataset.mbal); }).catch(() => {});
}
const mvBal = (m, a) => m.bal?.[a] != null ? ` · ${fmtNum(fromRaw(BigInt(m.bal[a]), 9), 3)} SOL` : '';
function viewMover(v) {
  const m = wal.mover, gs = st.groups || [];
  const also = (w, id) => { const o = w.groups.filter(x => x !== id); return o.length ? ` · also in ${esc(o.map(groupName).join(', '))}` : ''; };
  const wallet = (w, id) => `<label class="item" data-mrow="${w.address}"><input type="checkbox" data-mpick="${w.address}" aria-label="Move ${esc(w.name)}">${avatar(w, 'sm')}<div class="grow"><div class="name">${esc(w.name)}</div><div class="sub"><span class="mono">${short(w.address)}</span><span class="num" data-mbal="${w.address}">${mvBal(m, w.address)}</span>${also(w, id)}</div></div></label>`;
  v.innerHTML = `
    <button class="link muted" id="mBack">${I.back} Back to wallets</button>
    <h2 style="margin:8px 0 4px">Add wallets to a group</h2>
    <p class="hint" style="margin-top:0">Tick wallets from any group, then pick where to add them. A wallet can be in as many groups as you want.</p>
    <div class="card tight" style="margin-bottom:12px"><span class="label">Add to</span>
      <div class="gchips" style="margin-top:8px"><button class="gchip add" data-mto="__new">${I.plus} New group</button>${gs.map(g => `<button class="gchip" data-mto="${g.id}">${esc(g.name)}<span class="num">${g.count}</span></button>`).join('')}</div>
      <input id="mName" value="${esc(m.name)}" maxlength="30" placeholder="New group name" autocomplete="off" aria-label="New group name" style="margin-top:10px">
      <label style="display:flex;align-items:center;gap:10px;margin-top:12px;cursor:pointer;min-height:32px"><input type="checkbox" id="mKeep" ${m.keep ? 'checked' : ''} style="flex:none"><span>Keep them in their current groups too</span></label></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><input id="mQ" type="search" value="${esc(m.q)}" placeholder="Search name or address" autocomplete="off" aria-label="Search wallets" style="flex:1 1 200px">
      ${gs.length > 1 ? `<select id="mFrom" aria-label="Show wallets from" style="flex:0 1 200px"><option value="">All groups</option>${gs.filter(g => g.count).map(g => `<option value="${g.id}" ${g.id === m.from ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>` : ''}</div>
    ${gs.map(g => { const ws = m.list.filter(w => w.groups.includes(g.id)); return ws.length ? `<section data-msec="${g.id}" style="margin-bottom:16px"><div class="row" style="margin-bottom:6px"><span class="label">${esc(g.name)}</span><button class="link" data-mall="${g.id}">Select all</button></div><div class="list">${ws.map(w => wallet(w, g.id)).join('')}</div></section>` : ''; }).join('')}
    <div class="empty" id="mNone" hidden>No wallets match that search.</div>
    <div class="mv-bar"><p class="err" id="mErr" role="alert"></p><button class="btn primary" id="mGo" style="width:100%"></button></div>`;
  const all = (s) => [...v.querySelectorAll(s)], movable = (w) => !w.groups.includes(m.to) || (!m.keep && w.groups.length > 1);
  const shown = (el) => !el.hidden && !el.closest('[data-msec]').hidden;
  const sync = () => {
    for (const w of m.list) if (!movable(w)) m.sel.delete(w.address);
    const q = m.q.trim().toLowerCase(), by = new Map(m.list.map(w => [w.address, w]));
    for (const el of all('[data-mrow]')) {
      const w = by.get(el.dataset.mrow), cb = el.querySelector('input'), ok = movable(w);
      el.hidden = !!q && !w.name.toLowerCase().includes(q) && !w.address.toLowerCase().includes(q);
      cb.checked = m.sel.has(w.address); cb.disabled = !ok; el.classList.toggle('selected', cb.checked); el.style.opacity = ok ? '' : '.5';
    }
    let any = false;
    for (const s of all('[data-msec]')) {
      const rows = [...s.querySelectorAll('[data-mrow]')].filter(x => !x.hidden); s.hidden = !rows.length || (!!m.from && s.dataset.msec !== m.from); any ||= !s.hidden;
      const btn = s.querySelector('[data-mall]'), here = rows.length > 0 && rows.every(x => !movable(by.get(x.dataset.mrow)));
      btn.disabled = here; btn.textContent = here ? 'Already there' : rows.filter(x => movable(by.get(x.dataset.mrow))).every(x => m.sel.has(x.dataset.mrow)) ? 'Clear' : 'Select all';
    }
    v.querySelector('#mNone').hidden = any;
    for (const c of all('[data-mto]')) { c.classList.toggle('active', c.dataset.mto === m.to); c.setAttribute('aria-pressed', c.dataset.mto === m.to); }
    const isNew = m.to === '__new', name = m.name.trim(); v.querySelector('#mName').hidden = !isNew;
    const go = v.querySelector('#mGo'); go.disabled = !m.sel.size || (isNew && !name) || m.busy;
    go.textContent = !m.sel.size ? m.keep ? 'Tick wallets to add' : 'Tick wallets to move' : isNew && !name ? 'Name the new group' : `${m.keep ? 'Add' : 'Move'} ${plural(m.sel.size, 'wallet')} to ${isNew ? name : groupName(m.to)}`;
  };
  v.querySelector('#mBack').onclick = () => { wal.mover = null; render(); };
  for (const c of all('[data-mto]')) c.onclick = () => { m.to = c.dataset.mto; sync(); if (m.to === '__new') v.querySelector('#mName').focus(); };
  v.querySelector('#mKeep').onchange = (e) => { m.keep = e.target.checked; sync(); };
  v.querySelector('#mName').oninput = (e) => { m.name = e.target.value; sync(); };
  v.querySelector('#mQ').oninput = (e) => { m.q = e.target.value; sync(); };
  const from = v.querySelector('#mFrom'); if (from) from.onchange = () => { m.from = from.value; sync(); };
  for (const cb of all('[data-mpick]')) cb.onchange = () => { cb.checked ? m.sel.add(cb.dataset.mpick) : m.sel.delete(cb.dataset.mpick); sync(); };
  for (const x of all('[data-mall]')) x.onclick = () => { const rows = all(`[data-msec="${x.dataset.mall}"] [data-mrow]`).filter(shown).filter(e => !e.querySelector('input').disabled).map(e => e.dataset.mrow), clear = rows.every(a => m.sel.has(a)); for (const a of rows) clear ? m.sel.delete(a) : m.sel.add(a); sync(); };
  v.querySelector('#mGo').onclick = async () => {
    if (m.busy) return; m.busy = true; sync(); v.querySelector('#mErr').textContent = '';
    try {
      const n = m.sel.size, res = await send({ type: 'walletsMove', addresses: [...m.sel], keep: m.keep, ...(m.to === '__new' ? { newGroupName: m.name.trim() } : { group: m.to }) });
      st = res; const name = groupName(res.movedTo);
      // If that emptied the group you were in, open the one they went to.
      if (!st.wallets.length) st = await send({ type: 'groupSwitch', id: res.movedTo });
      afterGroupChange(); toast(`${m.keep ? 'Added' : 'Moved'} ${plural(n, 'wallet')} to ${name}`); render();
    } catch (e) { m.busy = false; sync(); v.querySelector('#mErr').textContent = e.message; }
  };
  sync();
}
function groupBar() {
  const g = activeGroup();
  if (grp.renaming) return `<div class="card tight" style="margin:0 0 12px"><span class="label">Rename group</span>
    <div style="display:flex;gap:8px;margin-top:6px"><input id="gName" value="${esc(g.name)}" maxlength="30" aria-label="Group name"><button class="btn sm primary" id="gSave">Save</button><button class="btn sm ghost" id="gCancel">Cancel</button></div><p class="err" id="gErr"></p></div>`;
  return `<div class="card tight" style="margin:0 0 12px"><div class="row"><div class="grow"><span class="label">Group</span><div class="name">${esc(g.name)}</div></div>
    <span class="inline"><button class="link muted" id="gRename">Rename</button><span class="muted">·</span><button class="link" id="gSwitch">Switch or make a group</button></span></div>
    <button class="btn sm" id="gMove" style="width:100%;margin-top:10px">Add wallets to a group</button></div>`;
}
function wireGroupBar() {
  on('#gRename', 'click', () => { grp.renaming = true; render(); $('#gName')?.select(); });
  on('#gCancel', 'click', () => { grp.renaming = false; render(); });
  on('#gSwitch', 'click', () => openSheet('accounts'));
  on('#gMove', 'click', () => openMover());
  const save = async () => { try { st = await send({ type: 'groupRename', id: st.activeGroup, name: $('#gName').value }); grp.renaming = false; toast('Group renamed'); render(); } catch (e) { $('#gErr').textContent = e.message; } };
  on('#gSave', 'click', save); enterTo('#gName', save);
}

// ---------------- Wallets: select several and remove ----------------
function viewWalletsSelect(v, holds) {
  const n = wal.sel.size;
  const picked = st.wallets.filter(w => wal.sel.has(w.address));
  const funded = picked.filter(w => holds(w.address));
  const unknown = !portReady();
  if (wal.confirm && n) {
    v.innerHTML = `
      <button class="link muted" id="rmBack">${I.back} Back to selection</button>
      <h2 style="margin-top:8px">Remove ${plural(n, 'wallet')}?</h2>
      <div class="list">${picked.map(w => `<div class="item">${avatar(w, 'sm')}<div class="grow"><div class="name">${esc(w.name)}</div><div class="sub mono">${short(w.address)}</div></div>${holds(w.address) ? '<span class="badge warn">has funds</span>' : ''}</div>`).join('')}</div>
      ${funded.length ? `<div class="note warn"><b>${plural(funded.length, 'wallet')} still ${funded.length === 1 ? 'holds' : 'hold'} SOL or coins:</b> ${funded.map(w => esc(w.name)).join(', ')}. Removing only deletes them from Truth. Without their private keys you lose those funds.</div>`
        : unknown ? '<div class="note warn">Truth couldn\'t check balances right now. Make sure none of these hold funds, or that you saved their keys.</div>'
        : '<div class="note ok">None of these hold SOL or coins.</div>'}
      <label class="field"><span class="lbl">Truth password</span><input id="rmManyPw" type="password" autocomplete="current-password"></label>
      <p class="err" id="rmManyErr"></p>
      <div class="actions"><button class="btn" id="rmCancel2">Cancel</button><button class="btn danger" id="rmManyGo">Remove ${plural(n, 'wallet')}</button></div>`;
    on('#rmBack', 'click', () => { wal.confirm = false; render(); });
    on('#rmCancel2', 'click', () => { wal.confirm = false; render(); });
    const go = async () => {
      const b = $('#rmManyGo'); b.disabled = true;
      try {
        const r = await send({ type: 'removeWallets', addresses: [...wal.sel], password: $('#rmManyPw').value });
        st = r; toast(`Removed ${plural(r.removed, 'wallet')}`);
        wal.select = false; wal.confirm = false; wal.sel = new Set();
        trade.picked = null; split.picked = null; resetData(); render();
      } catch (e) { b.disabled = false; $('#rmManyErr').textContent = e.message; }
    };
    on('#rmManyGo', 'click', go); enterTo('#rmManyPw', go);
    setTimeout(() => $('#rmManyPw')?.focus(), 0);
    return;
  }
  const empties = portReady() ? st.wallets.filter(w => holds(w.address) === false) : [];
  v.innerHTML = `
    <div class="row" style="margin-bottom:8px"><span class="muted small">${n ? `${n} selected` : 'Pick wallets to move or remove'}</span>
      <span class="inline"><button class="link muted" id="selAll">All</button><span class="muted">·</span><button class="link muted" id="selNone">None</button><span class="muted">·</span><button class="link" id="selEmpty" ${portReady() ? '' : 'disabled'}>Empty ones (${empties.length})</button></span></div>
    <div class="list">${st.wallets.map(w => { const on = wal.sel.has(w.address), h = holds(w.address), x = portReady() ? port.wallets.find(r => r.address === w.address) : null; return `
      <label class="item ${on ? 'selected' : ''}"><input type="checkbox" data-rmsel="${w.address}" ${on ? 'checked' : ''}>${avatar(w, 'sm')}
        <div class="grow"><div class="name">${esc(w.name)}${w.address === st.selected ? '<span class="badge on">active</span>' : ''}</div><div class="sub"><span class="mono">${short(w.address)}</span>${x ? ` · ${fmtNum(x.sol, 3)} SOL${x.coinCount ? ` · ${plural(x.coinCount, 'coin')}` : ''}` : ''}</div></div>
        ${h ? '<span class="badge warn">has funds</span>' : h === false ? '<span class="badge">empty</span>' : ''}</label>`; }).join('')}</div>
    ${wal.bulkMove && n ? `<div class="card tight" style="margin-top:10px"><span class="label">Move ${plural(n, 'wallet')} to</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">${moveTo('bm')}<button class="btn sm primary" id="bmGo">Move</button><button class="btn sm ghost" id="bmCancel">Cancel</button></div><p class="err" id="bmErr"></p></div>` : ''}
    <div class="actions"><button class="btn" id="selCancel">Cancel</button><button class="btn" id="selMove" ${n ? '' : 'disabled'}>Move ${n ? plural(n, 'wallet') : ''}</button>${st.groups?.length > 1 ? `<button class="btn" id="selOut" ${n ? '' : 'disabled'}>Take out of this group</button>` : ''}<button class="btn danger" id="selRemove" ${n ? '' : 'disabled'}>Remove ${n ? plural(n, 'wallet') : ''}</button></div><p class="err" id="selErr" role="alert"></p>
    ${st.groups?.length > 1 ? '<p class="hint">Take out keeps the wallet in its other groups. Remove deletes it from Truth.</p>' : ''}`;
  if (port === null) loadPort();
  wireMoveTo('bm');
  on('#selOut', 'click', async () => {
    const k = wal.sel.size, nm = activeGroup().name, b = $('#selOut'); b.disabled = true;
    try { st = await send({ type: 'walletsUngroup', addresses: [...wal.sel], group: st.activeGroup }); afterGroupChange(); toast(`Took ${plural(k, 'wallet')} out of ${nm}`); render(); }
    catch (e) { b.disabled = false; $('#selErr').textContent = e.message; }
  });
  on('#selMove', 'click', () => { wal.bulkMove = true; render(); setTimeout(() => $('#bmTo')?.focus(), 0); });
  on('#bmCancel', 'click', () => { wal.bulkMove = false; render(); });
  on('#bmGo', 'click', async () => {
    const b = $('#bmGo'); b.disabled = true;
    try { const r = await send({ type: 'walletsMove', addresses: [...wal.sel], from: st.activeGroup, ...readMoveTo('bm') }); st = r; toast(`Moved ${plural(wal.sel.size, 'wallet')} to ${groupName(r.movedTo)}`); wal.bulkMove = false; wal.select = false; wal.sel = new Set(); afterGroupChange(); render(); }
    catch (e) { b.disabled = false; $('#bmErr').textContent = e.message; }
  });
  $$('[data-rmsel]').forEach(cb => cb.onchange = () => { cb.checked ? wal.sel.add(cb.dataset.rmsel) : wal.sel.delete(cb.dataset.rmsel); render(); });
  on('#selAll', 'click', () => { wal.sel = new Set(st.wallets.map(w => w.address)); render(); });
  on('#selNone', 'click', () => { wal.sel = new Set(); render(); });
  on('#selEmpty', 'click', () => { wal.sel = new Set(empties.map(w => w.address)); render(); });
  on('#selCancel', 'click', () => { wal.select = false; wal.bulkMove = false; wal.sel = new Set(); render(); });
  on('#selRemove', 'click', () => { wal.confirm = true; render(); });
}

// ---------------- Wallets (page) ----------------
function viewWallets() {
  const v = $('#view');
  if (wal.mover) return viewMover(v);
  if (pnl === null) loadPnl();
  if (port === null) loadPort();
  const pw = (addr) => pnlReady() ? pnl.wallets.find(x => x.address === addr) : null;
  const pnlCell = (addr) => {
    if (pnl === 'loading' || pnl === null) return '<div class="pnlcell"><span class="sk inline" style="width:48px"></span></div>';
    const w = pw(addr); if (!w || w.error) return '<div class="pnlcell"><span class="muted xs">no PnL data</span></div>';
    const t = w.realized + w.unrealized;
    return `<div class="pnlcell"><div class="v num ${tone(t)}">${signed(t)}</div><div class="sub num">${w.open ? `${w.open} open` : 'PnL'}</div></div>`;
  };
  const holds = (a) => { const x = portReady() ? port.wallets.find(r => r.address === a) : null; return x ? (x.sol > 0.0005 || x.coinCount > 0) : null; };
  wal.sel = new Set([...wal.sel].filter(a => walletOf(a)));
  if (wal.select) return viewWalletsSelect(v, holds);
  const rows = st.wallets.map(w => {
    if (wal.renaming === w.address) return `
      <div class="item col">
        <div class="row"><span class="inline">${avatar(w, 'sm')}<span class="mono muted">${short(w.address)}</span></span></div>
        <div class="with" style="display:flex;gap:8px"><input id="rn" value="${esc(w.name)}" maxlength="40" aria-label="New name"><button class="btn sm primary" id="rnSave">Save</button><button class="btn sm ghost" id="rnCancel">Cancel</button></div>
      </div>`;
    if (wal.moving === w.address) return `
      <div class="item col">
        <div class="row"><span class="inline">${avatar(w, 'sm')}<b>Move ${esc(w.name)}</b></span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${moveTo('mv')}<button class="btn sm primary" id="mvGo">Move</button><button class="btn sm ghost" id="mvCancel">Cancel</button></div>
        <p class="err" id="mvErr"></p>
      </div>`;
    if (wal.unfollowing === w.address) return `
      <div class="item col">
        <div><b>Unfollow everyone ${esc(w.name)} follows?</b><div class="sub">Truth signs in as ${esc(w.name)} on pump.fun and unfollows every account it follows, including your other wallets. Keep the pump.fun tab open.</div></div>
        <div style="display:flex;gap:8px"><button class="btn sm danger" id="unfGo">Unfollow all</button><button class="btn sm ghost" id="unfCancel">Cancel</button></div>
        <p class="err" id="unfErr"></p>
      </div>`;
    if (wal.removing === w.address) return `
      <div class="item col" style="border-color:var(--loss-line)">
        <div><b>Remove ${esc(w.name)}?</b><div class="sub">Make sure its private key is saved somewhere else. Enter your Truth password to confirm.</div></div>
        <div style="display:flex;gap:8px"><input id="rmPw" type="password" placeholder="Truth password" autocomplete="current-password"><button class="btn sm danger" id="rmGo">Remove</button><button class="btn sm ghost" id="rmCancel">Keep</button></div>
        <p class="err" id="rmErr"></p>
      </div>`;
    const x = portReady() ? port.wallets.find(r => r.address === w.address) : null;
    const active = w.address === st.selected;
    return `
      <div class="item wrow ${active ? 'selected' : ''}">${avatar(w)}
        <div class="grow"><div class="name">${esc(w.name)}${active ? '<span class="badge on">active</span>' : ''}</div><div class="sub"><span class="mono">${short(w.address)}</span>${x ? ` · ${fmtNum(x.sol, 3)} SOL` : ''}</div>
          <div class="wacts">${!active || isAll() ? `<button class="link" data-use="${w.address}">Use</button>` : ''}<button class="link muted" data-copy="${w.address}">Copy</button><button class="link muted" data-rename="${w.address}">Rename</button><button class="link muted" data-unf="${w.address}">Unfollow all</button><button class="link muted" data-move="${w.address}">Move</button><button class="link danger" data-remove="${w.address}">Remove</button></div>
        </div>
        ${pnlCell(w.address)}
      </div>`;
  }).join('');
  const T = pnlReady() ? pnl.totals : null;
  v.innerHTML = groupBar() + `
    <div class="row" style="margin-bottom:8px"><span class="muted small">${plural(st.wallets.length, 'wallet')}</span><span class="inline">${T ? `<span class="badge ${T.pnl > 0 ? 'good' : T.pnl < 0 ? 'bad' : ''} num">${signed(T.pnl)} total</span>` : ''}${st.wallets.length > 1 ? `<button class="btn sm ghost" id="sweepBtn">${I.sweep} Sweep SOL</button>` : ''}<button class="btn sm ghost" id="copyAddrs" title="Copy every wallet address in this group, one per line">${I.copy} Copy addresses</button><button class="btn sm ghost" id="selMode">Select</button><button class="btn icon ghost" id="pnlrf" title="Refresh" aria-label="Refresh">${I.refresh}</button></span></div>
    <div class="list">${rows}</div>
    <p class="hint">Friends' addresses (for sending) are in Settings. Only add wallets whose owners agreed. Keys are encrypted with your password and never leave this browser.</p>`;
  on('#pnlrf', 'click', () => { loadPnl(true); loadPort(true); });
  wireGroupBar();
  on('#copyAddrs', 'click', () => { const g = st.groups?.find(x => x.id === st.activeGroup)?.name; copy(st.wallets.map(w => w.address).join('\n'), `Copied ${plural(st.wallets.length, 'address', 'addresses')}${g ? ' from ' + g : ''}`); });
  $$('[data-move]').forEach(b => b.onclick = () => { wal.moving = b.dataset.move; wal.renaming = wal.removing = null; render(); });
  on('#mvCancel', 'click', () => { wal.moving = null; render(); });
  wireMoveTo('mv');
  on('#mvGo', 'click', async () => {
    const a = wal.moving, nm = nameOf(a);
    try { const r = await send({ type: 'walletsMove', addresses: [a], from: st.activeGroup, ...readMoveTo('mv') }); st = r; wal.moving = null; afterGroupChange(); toast(`Moved ${nm} to ${groupName(r.movedTo)}`); render(); }
    catch (e) { $('#mvErr') ? $('#mvErr').textContent = e.message : toast(e.message); }
  });
  on('#sweepBtn', 'click', () => openSweep());
  on('#selMode', 'click', () => { wal.select = true; wal.bulkMove = false; wal.sel = new Set(); wal.confirm = false; wal.renaming = wal.removing = null; render(); });
  wireFollow();
  $$('[data-copy]').forEach(b => b.onclick = () => copy(b.dataset.copy, 'Address copied'));
  $$('[data-use]').forEach(b => b.onclick = async () => { ui.all = false; store.set('all', false); await send({ type: 'select', address: b.dataset.use }); split.picked = null; split.asset = null; toast(`Using ${nameOf(b.dataset.use)}`); await refresh(); });
  $$('[data-rename]').forEach(b => b.onclick = () => { wal.renaming = b.dataset.rename; wal.removing = null; render(); $('#rn')?.select(); });
  $$('[data-remove]').forEach(b => b.onclick = () => { wal.removing = b.dataset.remove; wal.renaming = null; render(); $('#rmPw')?.focus(); });
  const rnSave = async () => {
    try { st = await send({ type: 'renameWallet', address: wal.renaming, name: $('#rn').value }); wal.renaming = null; toast('Renamed'); render(); }
    catch (e) { toast(e.message); }
  };
  on('#rnSave', 'click', rnSave); enterTo('#rn', rnSave);
  on('#rnCancel', 'click', () => { wal.renaming = null; render(); });
  const rmGo = async () => {
    const addr = wal.removing;
    try { st = await send({ type: 'removeWallet', address: addr, password: $('#rmPw').value }); wal.removing = null; trade.picked = null; split.picked = null; resetData(); toast('Wallet removed'); render(); }
    catch (e) { $('#rmErr').textContent = e.message; }
  };
  on('#rmGo', 'click', rmGo); enterTo('#rmPw', rmGo);
  on('#rmCancel', 'click', () => { wal.removing = null; render(); });
}

// ---------------- Settings (page) ----------------
function viewSettings() {
  const v = $('#view');
  const s = st.settings;
  v.innerHTML = `
    <button class="row-btn" id="toWallets"><span class="aico">${I.wallets}</span><span class="grow"><span class="name">Wallets</span><span class="sub">${plural(st.wallets.length, 'wallet')} · add, rename, remove</span></span><span class="chev">${I.right}</span></button>

    <button class="row-btn" id="toTpls" style="margin-top:8px"><span class="aico">${I.callouts}</span><span class="grow"><span class="name">Callout templates</span><span class="sub">Saved callouts for each wallet</span></span><span class="chev">${I.right}</span></button>

    ${backupHtml()}

    <h3 class="sec">Network</h3>
    <label class="field" style="margin-top:0"><span class="lbl">RPC URL</span><input id="rpc" class="${/key|token/i.test(s.rpc || '') ? 'masked' : ''}" value="${esc(s.rpc)}" spellcheck="false" autocomplete="off" placeholder="https://…"></label>
    ${/helius/i.test(s.rpc || '') ? (() => { const c = creditsToday(), top = Object.entries(c.by).sort((x, y) => y[1] - x[1])[0]; return `<p class="hint">Helius credits used from this browser today: <b>${Math.round(c.n).toLocaleString('en-US')}</b>${top ? `, mostly ${esc(top[0])}` : ''}. Estimated from Helius's price list.</p>`; })() : ''}
    <p class="hint">The public RPC is slow and rate-limited. A free Helius key (helius.dev) is faster, shows token names and turns on full PnL.</p>
    <div class="grid2">
      <label class="field"><span class="lbl">Auto-lock (minutes)</span><input id="lockm" inputmode="numeric" value="${esc(s.autoLockMinutes)}"></label>
      <label class="field"><span class="lbl">Send fee (µlam/CU)</span><input id="prio" inputmode="numeric" value="${esc(s.priorityMicroLamports)}"></label>
    </div>
    <label class="check"><input type="checkbox" id="stayR" ${s.stayForRules ? 'checked' : ''}> Stay unlocked while a stop loss or auto-sell is on</label>
    <p class="hint">Off: once Truth auto-locks, a stop loss on the coin dashboard can't sell. On: it keeps working, but anyone at this computer can use your wallets until you lock Truth.</p>
    <label class="field"><span class="lbl">RPC requests per second${s.rpcRpsUsed && s.rpcRpsUsed !== Number(s.rpcRps) ? ` (using ${s.rpcRpsUsed})` : ''}</span><input id="rps" inputmode="numeric" value="${esc(s.rpcRps ?? 8)}"></label>
    <p class="hint">How fast Truth loads all your wallets. Free Helius: 8. Helius Developer or other paid plans: 40–50. Too high and the RPC starts refusing requests.</p>
    <label class="check"><input type="checkbox" id="photo" ${s.showBackground ? 'checked' : ''}> Show the background photo</label>
    <label class="field"><span class="lbl">Background visibility · <span id="pvisv">${esc(s.photoVis ?? 60)}%</span></span><input type="range" id="pvis" min="0" max="100" step="5" value="${esc(s.photoVis ?? 60)}"></label>

    <h3 class="sec">Trading</h3>
    <label class="field" style="margin-top:0"><span class="lbl">Route</span><select id="route">
      <option value="auto" ${s.buyRoute === 'auto' ? 'selected' : ''}>Auto: Jupiter, then PumpPortal</option>
      <option value="jupiter" ${s.buyRoute === 'jupiter' ? 'selected' : ''}>Jupiter only (no extra fee)</option>
      <option value="pumpportal" ${s.buyRoute === 'pumpportal' ? 'selected' : ''}>PumpPortal only (best for brand-new coins, small fee)</option>
    </select></label>
    <div class="grid2">
      <label class="field"><span class="lbl">Slippage %</span><input id="slip" inputmode="decimal" value="${esc(s.slippagePct)}"></label>
      <label class="field"><span class="lbl">Priority fee (SOL)</span><input id="bprio" inputmode="decimal" value="${esc(s.buyPriorityFeeSol)}"></label>
    </div>
    <label class="field"><span class="lbl">Jupiter API key (optional)</span><input id="jkey" type="password" value="${esc(s.jupKey)}" autocomplete="off"></label>

    <h3 class="sec">Callouts</h3>
    <label class="field" style="margin-top:0"><span class="lbl">Template <span class="muted xs">{name} {ticker} {ca} {link}</span></span><textarea id="tpl" rows="3">${esc(s.template)}</textarea></label>
    <div class="grid2">
      <label class="field"><span class="lbl">Seconds between callouts</span><input id="tdelay" inputmode="numeric" value="${esc(s.thesisDelaySec)}"></label>
      <label class="check" style="margin-top:30px"><input type="checkbox" id="autosub" ${s.autoSubmit ? 'checked' : ''}> Quick reply posts</label>
    </div>
    <div class="card tight" style="margin-top:12px">
      <div class="row"><b>pump.fun login</b><span class="inline"><span class="badge ${st.taught.login ? 'good' : ''}">sign-in ${st.taught.login ? '✓' : '–'}</span><span class="badge ${st.taught.post ? 'good' : ''}">post ${st.taught.post ? '✓' : '–'}</span></span></div>
      ${st.taught.loginMessage ? `<pre class="msg">${esc(st.taught.loginMessage)}</pre><p class="hint">Sign-in: ${st.taught.loginSteps} request(s) via ${esc(st.taught.loginHosts.join(', '))}${st.taught.postHost ? ` · posts to ${esc(st.taught.postHost)}` : ''}</p>` : '<p class="hint">Set up from the Callouts tab the first time you use it.</p>'}
      ${st.taught.login || st.taught.post ? '<div class="actions end"><button class="btn sm" id="dump">Copy details</button><button class="btn sm" id="forget">Forget &amp; re-teach</button></div><pre class="msg" id="dumpOut" style="display:none"></pre>' : ''}
    </div>

    <p class="ok" id="saved"></p><p class="err" id="serr"></p>
    <div class="actions"><button class="btn primary" id="save">Save settings</button></div>

    <h3 class="sec">Friends' wallets</h3>
    <p class="hint" style="margin-top:0">Addresses only. Friends never share keys. They show up as people to send to.</p>
    <div class="list">${st.friends.length ? st.friends.map((f, i) => `
      <div class="item">${avatarFor(f.address, f.label, 'sm')}<div class="grow"><div class="name">${esc(f.label)}</div><div class="sub mono">${short(f.address)}</div></div>
        <button class="btn icon danger" data-del="${i}" title="Remove" aria-label="Remove ${esc(f.label)}">${I.x}</button></div>`).join('') : '<div class="empty">No friends added yet.</div>'}</div>
    <div class="grid2" style="margin-top:8px"><input id="flabel" placeholder="Name" aria-label="Friend's name"><input id="faddr" class="mono" placeholder="Wallet address" aria-label="Friend's wallet address" spellcheck="false"></div>
    <p class="err" id="ferr"></p>
    <div class="actions end"><button class="btn sm" id="fadd">Add friend</button></div>

    <h3 class="sec">Connected sites</h3>
    <div class="card tight"><div class="row"><span class="dim small">${st.connected.length ? st.connected.map(esc).join(', ') : 'None'}</span>${st.connected.length ? '<button class="btn sm" id="disc">Disconnect all</button>' : ''}</div></div>
    <p class="hint center" style="margin-top:16px">Truth v${esc(chrome.runtime.getManifest().version)}</p>`;

  wireBackup();
  on('#rpc', 'focus', (e) => e.target.classList.remove('masked'));
  on('#toWallets', 'click', () => go({ page: 'wallets' }));
  on('#toTpls', 'click', () => { tplOwner.who = 'shared'; tplEdit = null; go({ page: 'templates' }); });
  const fadd = async () => {
    const label = $('#flabel').value.trim(), address = $('#faddr').value.trim();
    if (!label) return $('#ferr').textContent = 'Give them a name';
    if (!isAddress(address)) return $('#ferr').textContent = "That isn't a valid Solana address";
    if (st.friends.some(f => f.address === address)) return $('#ferr').textContent = 'Already added';
    st = await send({ type: 'saveFriends', friends: [...st.friends, { label, address }] });
    toast('Friend added'); render();
  };
  on('#fadd', 'click', fadd); enterTo('#faddr', fadd); enterTo('#flabel', () => $('#faddr').focus());
  $$('[data-del]').forEach(b => b.onclick = async () => { st = await send({ type: 'saveFriends', friends: st.friends.filter((_, i) => i !== Number(b.dataset.del)) }); render(); });
  on('#save', 'click', async () => {
    $('#serr').textContent = ''; $('#saved').textContent = '';
    const rpc = $('#rpc').value.trim();
    let origin;
    try { const u = new URL(rpc); if (u.protocol !== 'https:') throw 0; origin = u.origin; } catch { return $('#serr').textContent = 'RPC URL must start with https://'; }
    try {
      const pattern = origin + '/*';
      const has = await chrome.permissions.contains({ origins: [pattern] });
      if (!has && !(await chrome.permissions.request({ origins: [pattern] }))) return $('#serr').textContent = 'Chrome needs permission to reach that RPC host. Allow it to use this URL.';
    } catch (e) { /* host already covered by the manifest */ }
    st = await send({ type: 'saveSettings', settings: {
      rpc, template: $('#tpl').value,
      priorityMicroLamports: Math.max(0, parseInt($('#prio').value, 10) || 0),
      stayForRules: $('#stayR').checked,
      autoLockMinutes: Math.max(1, parseInt($('#lockm').value, 10) || 15),
      rpcRps: Math.min(200, Math.max(1, parseInt($('#rps').value, 10) || 8)),
      showBackground: $('#photo').checked,
      photoVis: Math.min(100, Math.max(0, parseInt($('#pvis').value, 10) || 0)),
      autoSubmit: $('#autosub').checked,
      thesisDelaySec: Math.max(0, parseInt($('#tdelay').value, 10) || 0),
      buyRoute: $('#route').value,
      slippagePct: Math.min(100, Math.max(0.1, parseFloat($('#slip').value) || 15)),
      buyPriorityFeeSol: Math.min(0.1, Math.max(0, parseFloat($('#bprio').value) || 0)),
      jupKey: $('#jkey').value.trim(),
    } });
    resetData(); callout.autoSubmit = null;
    render(); toast('Settings saved');
  });
  // Live preview while dragging; saved with the rest of Settings.
  on('#pvis', 'input', (e) => { $('#pvisv').textContent = e.target.value + '%'; st.settings.photoVis = Number(e.target.value); applyTheme(); });
  on('#forget', 'click', async () => { st = await send({ type: 'forgetTeach' }); render(); });
  on('#dump', 'click', async () => { const d = await send({ type: 'teachDump' }); const o = $('#dumpOut'); o.textContent = d; o.style.display = 'block'; copy(d, 'Details copied. Paste them to Claude'); });
  on('#disc', 'click', async () => { st = await send({ type: 'disconnectAll' }); toast('Disconnected'); render(); });
}

// ---------------- PnL chart: realized profit (sells + creator fees) over time, in SOL ----------------
let chartRange = (() => { try { return localStorage.getItem('pnlRange') || '7d'; } catch { return '7d'; } })();
const RANGES = [['1h', '1H', 36e5], ['24h', '24H', 864e5], ['7d', '7D', 6048e5], ['30d', '30D', 2592e6], ['all', 'All', Infinity]];
// Custom periods are stored as "c<hours>", e.g. c3 = last 3 hours, c72 = last 3 days. Minimum 1 hour.
const customHours = (k) => /^c\d+$/.test(k || '') ? Math.max(1, Math.min(8760, parseInt(k.slice(1), 10))) : null;
const rangeLabel = (k) => { const h = customHours(k); if (h) return h % 24 === 0 ? (h / 24) + 'D' : h + 'H'; return (RANGES.find(r => r[0] === k) || RANGES[4])[1]; };
const rangeMs = (k) => { const h = customHours(k); return h ? h * 36e5 : (RANGES.find(r => r[0] === k)?.[2] ?? Infinity); };
const pcrCustom = { open: false };
function rangeSeg(label) {
  const custom = customHours(chartRange);
  const h = custom || 3, inDays = h % 24 === 0 && h >= 24;
  return `<div class="seg sm" role="group" aria-label="${label}">${RANGES.map(([k, l]) => `<button class="${k === chartRange ? 'active' : ''}" data-pcr="${k}" aria-pressed="${k === chartRange}">${l}</button>`).join('')}<button class="${custom ? 'active' : ''}" data-pcrc aria-pressed="${!!custom}" title="Pick your own time, at least 1 hour">${custom ? rangeLabel(chartRange) : 'Custom'}</button></div>
    ${pcrCustom.open ? `<div class="pcr-custom" style="display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap"><span class="muted xs">Last</span><input data-pcrn type="number" min="1" step="1" value="${inDays ? h / 24 : h}" style="width:72px" aria-label="How many"><select data-pcru aria-label="Unit"><option value="h" ${inDays ? '' : 'selected'}>hours</option><option value="d" ${inDays ? 'selected' : ''}>days</option></select><button class="btn sm primary" data-pcrgo>Show</button><span class="err xs" data-pcrerr></span></div>` : ''}`;
}
function chartPoints(pnl) {
  const all = pnl.series || [];
  const span = rangeMs(chartRange);
  const now = Date.now(), start = span === Infinity ? (all[0]?.[0] ?? now - 864e5) : now - span;
  let base = 0; for (const [t, v] of all) { if (t < start) base = v; else break; }
  const pts = [[start, 0], ...all.filter(([t]) => t >= start).map(([t, v]) => [t, v - base])];
  pts.push([now, pts[pts.length - 1][1]]);
  return { pts, start, now };
}
// ---------------- monthly PnL calendar ----------------
// Realized profit (sells + creator fees) per day, in your own time zone. Built from the hourly buckets the engine sends.
const pcal = { y: null, m: null, sel: null };
const calShort = (x) => x >= 1e6 ? (x / 1e6).toFixed(1) + 'M' : x >= 1e4 ? (x / 1e3).toFixed(0) + 'K' : x >= 1e3 ? (x / 1e3).toFixed(1) + 'K' : x >= 10 ? x.toFixed(0) : x.toFixed(2);
function pnlDays(pnl) {
  const days = new Map();
  for (const [h, v, n] of pnl.hours || []) {
    const d = new Date(h * 1000), k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const o = days.get(k) || { sol: 0, n: 0 }; o.sol += v; o.n += n; days.set(k, o);
  }
  return days;
}
function pnlCalHtml(pnl) {
  if (!pnl.hours) return `<div class="card glass pcal" style="margin-top:8px"><span class="muted xs">Monthly PnL</span><p class="hint" style="margin:6px 0 0">Refreshing to load your days…</p></div>`;
  const now = new Date();
  if (pcal.y == null) { pcal.y = now.getFullYear(); pcal.m = now.getMonth(); }
  const { y, m } = pcal, days = pnlDays(pnl), px = pnl.solPrice || 0;
  const first = new Date(y, m, 1), nDays = new Date(y, m + 1, 0).getDate(), lead = first.getDay();
  let tot = 0, trades = 0, win = 0, loss = 0, best = 0;
  for (let d = 1; d <= nDays; d++) { const o = days.get(`${y}-${m}-${d}`); if (!o) continue; tot += o.sol; trades += o.n; if (o.sol > 0) win++; else if (o.sol < 0) loss++; best = Math.max(best, Math.abs(o.sol)); }
  const money = (sol, compact) => px ? (sol > 0 ? '+' : sol < 0 ? '−' : '') + '$' + (compact ? calShort(Math.abs(sol * px)) : Math.abs(sol * px).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : (sol > 0 ? '+' : sol < 0 ? '−' : '') + fmtNum(Math.abs(sol), compact ? 2 : 3);
  const solTxt = (sol) => (sol > 0 ? '+' : sol < 0 ? '−' : '') + fmtNum(Math.abs(sol), 3) + ' SOL';
  const oldest = (pnl.hours[0]?.[0] || 0) * 1000, hasPrev = oldest && new Date(y, m, 1).getTime() > oldest, isNow = y === now.getFullYear() && m === now.getMonth();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<div class="pcal-c blank"></div>');
  for (let d = 1; d <= nDays; d++) {
    const k = `${y}-${m}-${d}`, o = days.get(k), today = isNow && d === now.getDate(), fut = new Date(y, m, d) > now;
    const a = o && best ? (0.14 + 0.5 * Math.abs(o.sol) / best).toFixed(2) : 0;
    const cls = o ? (o.sol > 0 ? 'pos' : o.sol < 0 ? 'neg' : 'flat') : '';
    cells.push(`<button class="pcal-c ${cls}${today ? ' today' : ''}${fut ? ' fut' : ''}${pcal.sel === k ? ' sel' : ''}" data-pcd="${k}" ${o ? `style="--a:${a}" title="${esc(solTxt(o.sol))} · ${plural(o.n, 'trade')}"` : 'tabindex="-1"'} aria-label="${new Date(y, m, d).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}${o ? ': ' + esc(money(o.sol)) : ': no trades'}"><span class="d">${d}</span>${o ? `<span class="v num">${esc(money(o.sol, true))}</span>` : ''}</button>`);
  }
  const so = pcal.sel && days.get(pcal.sel), [sy, sm, sd] = (pcal.sel || '').split('-').map(Number);
  const usdOrNull = (sol) => px ? sol * px : null;
  pnlCardData.month = { title: first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), sub: 'Monthly PnL', pnlUsd: usdOrNull(tot), pnlSol: tot, pct: null,
    stats: [['Green days', String(win)], ['Red days', String(loss)], ['Trades', String(trades)], ['Wallets', String(st.wallets.length)]], foot: 'Realized that month' };
  if (so) pnlCardData.day = { title: new Date(sy, sm, sd).toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' }), sub: 'Daily PnL', pnlUsd: usdOrNull(so.sol), pnlSol: so.sol, pct: null,
    stats: [['Trades', String(so.n)], ['Month so far', money(tot)], ['Wallets', String(st.wallets.length)]], foot: 'Realized that day' };
  const wk = [0, 1, 2, 3, 4, 5, 6].map(i => new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }));
  return `<div class="card glass pcal" style="margin-top:8px">
    <div class="row"><div><span class="muted xs">Monthly PnL · realized</span>
      <div class="num ${tone(tot)}" style="font-weight:800;font-size:18px">${trades ? esc(money(tot)) : '$0.00'}</div>
      <div class="muted xs num">${trades ? `${esc(solTxt(tot))} · ${win} green · ${loss} red · ${plural(trades, 'trade')}` : 'No sells or fee claims this month'}</div></div>
      <div class="inline pcal-nav">${trades ? '<button class="btn sm" data-pnlcard="month">PnL card</button>' : ''}<button class="btn icon ghost" id="pcalPrev" ${hasPrev ? '' : 'disabled'} aria-label="Previous month">‹</button><b>${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b><button class="btn icon ghost" id="pcalNext" ${isNow ? 'disabled' : ''} aria-label="Next month">›</button></div></div>
    <div class="pcal-g">${wk.map(w => `<div class="pcal-w">${esc(w)}</div>`).join('')}${cells.join('')}</div>
    ${so ? `<div class="pcal-det"><b>${new Date(sy, sm, sd).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</b><span class="num ${tone(so.sol)}">${esc(money(so.sol))} · ${esc(solTxt(so.sol))}</span><span class="muted xs">${plural(so.n, 'sell or fee claim', 'sells or fee claims')}</span><button class="btn sm" data-pnlcard="day" style="margin-left:auto">PnL card</button></div>` : ''}
    <p class="hint" style="margin:8px 0 0">Profit taken on each day's sells plus creator fees claimed, in your time zone.${px ? ' Dollars use today\'s SOL price.' : ''} Tap a day for its PnL card.</p>
  </div>`;
}
function wirePnlCal(pnl) {
  const card = document.querySelector('.pcal'); if (!card || !pnl.hours) return;
  const redo = () => { const html = pnlCalHtml(pnl), t = document.createElement('div'); t.innerHTML = html; card.replaceWith(t.firstElementChild); wirePnlCal(pnl); };
  card.querySelector('#pcalPrev')?.addEventListener('click', () => { pcal.m--; if (pcal.m < 0) { pcal.m = 11; pcal.y--; } pcal.sel = null; redo(); });
  card.querySelector('#pcalNext')?.addEventListener('click', () => { pcal.m++; if (pcal.m > 11) { pcal.m = 0; pcal.y++; } pcal.sel = null; redo(); });
  card.querySelectorAll('[data-pcd]').forEach(b => b.addEventListener('click', () => { if (!pnlDays(pnl).has(b.dataset.pcd)) return; pcal.sel = b.dataset.pcd; redo(); openPnlCard('day'); }));
}
function pnlChartHtml(pnl) {
  const W = 320, H = 132, PL = 4, PR = 4, PT = 10, PB = 18;
  const { pts, start, now } = chartPoints(pnl);
  const vals = pts.map(p => p[1]);
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * .12; hi += pad; lo -= pad;
  const x = (t) => PL + (t - start) / Math.max(1, now - start) * (W - PL - PR);
  const y = (v) => PT + (hi - v) / (hi - lo) * (H - PT - PB);
  // step line: profit jumps at each sell / fee claim
  let d = `M${x(pts[0][0]).toFixed(1)},${y(pts[0][1]).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) d += `H${x(pts[i][0]).toFixed(1)}V${y(pts[i][1]).toFixed(1)}`;
  const area = `${d}V${y(0).toFixed(1)}H${x(pts[0][0]).toFixed(1)}Z`;
  const last = vals[vals.length - 1];
  const fmtD = (t) => rangeMs(chartRange) <= 864e5 ? new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const empty = !(pnl.series || []).length;
  return `<div class="card glass pnlchart" style="margin-top:8px">
    <div class="row"><div><span class="muted xs">Realized profit · ${esc(rangeLabel(chartRange))}</span>
      <div class="num ${tone(last)}" style="font-weight:800;font-size:18px" id="pcVal">${last > 0 ? '+' : last < 0 ? '−' : ''}${fmtNum(Math.abs(last), 3)} SOL</div>
      <div class="muted xs" id="pcWhen">${pnl.solPrice ? signed(last * pnl.solPrice) : ''}</div></div>
      <div>${rangeSeg('Time range')}</div></div>
    ${empty ? '<p class="hint" style="margin:10px 0 0">No sells or fee claims in your history yet.</p>' : `
    <svg id="pcSvg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;margin-top:6px;touch-action:none" role="img" aria-label="Realized profit over time">
      <path d="${area}" fill="var(--accent)" fill-opacity=".14"/>
      <line x1="${PL}" x2="${W - PR}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="var(--muted)" stroke-opacity=".5" stroke-dasharray="3 3"/>
      <path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
      <line id="pcX" y1="${PT}" y2="${H - PB}" stroke="var(--text-2)" stroke-opacity=".6" visibility="hidden"/>
      <circle id="pcDot" r="4" fill="var(--accent)" stroke="var(--bg)" stroke-width="2" visibility="hidden"/>
      <text x="${PL}" y="${H - 4}" fill="var(--muted)" font-size="10">${esc(fmtD(start))}</text>
      <text x="${W - PR}" y="${H - 4}" fill="var(--muted)" font-size="10" text-anchor="end">Now</text>
      <rect x="0" y="0" width="${W}" height="${H}" fill="transparent" id="pcHit"/>
    </svg>`}
  </div>`;
}
// Figures for a custom period come from the wallet history already loaded; nothing is fetched again.
const customLoading = new Set();
async function loadCustomPeriod(k) {
  if (customLoading.has(k)) return; customLoading.add(k);
  try { const r = await send({ type: 'pnlPeriod', secs: customHours(k) * 3600 }); if (r && pnl && typeof pnl === 'object') { pnl.periods = { ...(pnl.periods || {}), [k]: r }; render(); } }
  catch (e) { console.warn('custom PnL period', e); }
  finally { customLoading.delete(k); }
}
function wirePnlChart(pnl) {
  $$('[data-pcr]').forEach(b => b.onclick = () => { chartRange = b.dataset.pcr; pcrCustom.open = false; try { localStorage.setItem('pnlRange', chartRange); } catch {} render(); });
  $$('[data-pcrc]').forEach(b => b.onclick = () => { pcrCustom.open = !pcrCustom.open; render(); setTimeout(() => $('[data-pcrn]')?.select(), 0); });
  $$('[data-pcrgo]').forEach(b => b.onclick = () => {
    const box = b.closest('.pcr-custom'), n = Number(box.querySelector('[data-pcrn]').value), u = box.querySelector('[data-pcru]').value;
    const hours = Math.round(u === 'd' ? n * 24 : n);
    if (!Number.isFinite(n) || n <= 0 || hours < 1) { box.querySelector('[data-pcrerr]').textContent = 'At least 1 hour'; return; }
    if (hours > 8760) { box.querySelector('[data-pcrerr]').textContent = 'At most 365 days'; return; }
    chartRange = 'c' + hours; pcrCustom.open = false; try { localStorage.setItem('pnlRange', chartRange); } catch {}
    render();
  });
  $$('[data-pcrn]').forEach(i => i.onkeydown = (e) => { if (e.key === 'Enter') i.closest('.pcr-custom').querySelector('[data-pcrgo]').click(); });
  const svg = $('#pcSvg'); if (!svg) return;
  const W = 320, H = 132, PL = 4, PR = 4, PT = 10, PB = 18;
  const { pts, start, now } = chartPoints(pnl);
  const vals = pts.map(p => p[1]);
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * .12; hi += pad; lo -= pad;
  const x = (t) => PL + (t - start) / Math.max(1, now - start) * (W - PL - PR);
  const y = (v) => PT + (hi - v) / (hi - lo) * (H - PT - PB);
  const valEl = $('#pcVal'), whenEl = $('#pcWhen'), line = $('#pcX'), dot = $('#pcDot');
  const last = vals[vals.length - 1];
  const show = (v, t, live) => {
    valEl.textContent = `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtNum(Math.abs(v), 3)} SOL`; valEl.className = 'num ' + tone(v);
    whenEl.textContent = live ? (pnl.solPrice ? signed(v * pnl.solPrice) : '') : new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + (pnl.solPrice ? ' · ' + signed(v * pnl.solPrice) : '');
  };
  const move = (ev) => {
    const r = svg.getBoundingClientRect(); const px = (ev.clientX - r.left) / r.width * W;
    const t = start + (px - PL) / (W - PL - PR) * (now - start);
    let v = 0; for (const p of pts) { if (p[0] <= t) v = p[1]; else break; }
    const cx = Math.max(PL, Math.min(W - PR, px));
    line.setAttribute('x1', cx); line.setAttribute('x2', cx); line.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', cx); dot.setAttribute('cy', y(v)); dot.setAttribute('visibility', 'visible');
    show(v, Math.min(now, Math.max(start, t)), false);
  };
  const leave = () => { line.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); show(last, now, true); };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move); svg.addEventListener('pointerleave', leave);
}

const dockInit = {};
const DOCK_INIT = {
  send: () => { if (split.busy) return; Object.assign(split, { asset: null, step: 'what', amount: '', results: null }); if (split.picked === null) split.picked = []; },
  swap: () => { if (swap.busy) return; Object.assign(swap, { side: 'buy', mint: callout.info?.ca || '', mode: 'sol', amount: '', sellPct: '', step: 'coin', bal: null, toks: null, toksMint: '', started: false }); },
  sweep: () => { if (sw.busy) return; Object.assign(sw, { step: 'pick', toPaste: '', picked: null, plan: null, planErr: '', results: null, asset: sw.asset || 'SOL' }); if (!sw.to || !(walletOf(sw.to) || isAddress(sw.to))) sw.to = (!isAll() && st.selected) || st.wallets[0]?.address; setTimeout(loadSweepPlan); },
};
const viewDock = (kind) => () => {
  if (!dockInit[kind]) { dockInit[kind] = true; DOCK_INIT[kind]?.(); }
  const v = $('#view'); v.innerHTML = '<div class="dock" id="dbody"></div>'; SHEETS[kind](document.getElementById('dbody'));
};
function viewReceive() {
  const v = $('#view');
  const list = isAll() ? st.wallets : [selectedWallet()];
  v.innerHTML = `<div class="rgrid">${list.map(w => `<div class="rcard">
      <div class="row">${avatar(w, 'sm')}<b class="grow trunc">${esc(w.name)}</b><button class="btn sm" data-rcopy="${w.address}">${I.copy} Copy</button></div>
      <div class="qr">${qrSvg(w.address)}</div>
      <div class="mono addr">${esc(w.address)}</div>
      <a class="link muted" href="https://solscan.io/account/${w.address}" target="_blank" rel="noopener">View on Solscan ${I.ext}</a>
    </div>`).join('')}</div>
    <p class="hint">Send SOL or any Solana token to an address above.${!isAll() && st.wallets.length > 1 ? ' Switch to All wallets in the sidebar to see every address.' : ''}</p>
    <button class="hush-row" id="toFund" style="margin-top:var(--s3)">${I.fund}<span class="grow"><b>Fund with Husher</b><span class="d">Pay with BTC, ETH, USDT or another coin and get SOL here</span></span>${I.right}</button>`;
  on('#toFund', 'click', () => go({ tab: 'fund' }));
  $$('[data-rcopy]').forEach(b => b.onclick = () => copy(b.dataset.rcopy, `${nameOf(b.dataset.rcopy)}'s address copied`));
}
// ---------------- pump.fun accounts ----------------
// Each wallet's pump.fun profile: username, bio and picture. Saving signs in as that wallet through the relay.
const prof = { data: {}, loaded: '', loading: false, err: '', edit: null, draft: null, saving: false, saveErr: '', bulk: null };
// Read by web/update.js: a step of this page is running, or a new key is on screen and not saved yet.
globalThis.__pageBusy = () => [trade, swap, split, sw, wal, hush, coin, launch].some(x => x.busy) || !!coin.conBusy || !!wal.created || prof.saving;
async function loadProfiles(force) {
  const key = st.wallets.map(w => w.address).join(',');
  if (prof.loading || (!force && prof.loaded === key)) return;
  prof.loading = true; prof.err = ''; render();
  try { for (const p of await send({ type: 'profilesGet', addresses: st.wallets.map(w => w.address) })) prof.data[p.address] = p; prof.loaded = key; }
  catch (e) { prof.err = e.message; }
  prof.loading = false; render();
}
const profPic = (p, w, size = '') => p?.profileImage ? `<img class="av ${size}" src="${esc(p.profileImage)}" alt="" style="object-fit:cover" referrerpolicy="no-referrer">` : avatar(w, size);
function viewAccounts() {
  const v = $('#view');
  if (!prof.loaded && !prof.loading && !prof.err) loadProfiles();
  if (prof.edit) return viewAccountEdit(v);
  if (prof.bulk) return viewAccountBulk(v);
  const rows = st.wallets.map(w => {
    const p = prof.data[w.address];
    const sub = !p ? (prof.loading ? '<span class="sk inline"></span>' : '') : p.error ? `<span style="color:var(--warn)">${esc(p.error)}</span>` : !p.exists ? 'No pump.fun account yet' : p.bio ? esc(p.bio.length > 70 ? p.bio.slice(0, 70) + '…' : p.bio) : 'No bio';
    return `<button class="row-btn" data-pedit="${w.address}">${profPic(p, w)}<span class="grow"><span class="name">${p?.username ? '@' + esc(p.username) : esc(w.name)}</span><span class="sub">${p?.username ? esc(w.name) + ' · ' : ''}${sub}</span></span><span class="chev">${I.edit}</span></button>`;
  }).join('');
  v.innerHTML = `
    ${prof.err ? `<div class="note bad"><b>Couldn't load profiles.</b> ${esc(prof.err)}</div>` : ''}
    <div class="row sec-row"><h3 class="sec grow">${plural(st.wallets.length, 'account')}</h3>
      ${st.wallets.length > 1 ? `<button class="btn sm" id="pBulk">${I.stack} Edit many</button>` : ''}
      <button class="btn icon ghost" id="pRf" title="Reload profiles" aria-label="Reload profiles">${I.refresh}</button></div>
    <div class="list">${rows}</div>
    <p class="hint">Tap an account to change its username, bio or picture. Saving signs in as that wallet; the key never leaves Truth.</p>`;
  on('#pRf', 'click', () => loadProfiles(true));
  on('#pBulk', 'click', () => { prof.bulk = { picked: new Set(st.wallets.map(w => w.address)), bio: '', image: '', setBio: false, setImage: false, rows: null }; render(); });
  $$('[data-pedit]').forEach(b => b.onclick = () => { const p = prof.data[b.dataset.pedit] || {}; prof.edit = b.dataset.pedit; prof.draft = { username: p.username || '', bio: p.bio || '', image: p.profileImage || '' }; prof.saveErr = ''; render(); });
}
function viewAccountEdit(v) {
  const w = walletOf(prof.edit), p = prof.data[prof.edit] || {}, d = prof.draft;
  v.innerHTML = `
    <button class="link muted" id="pBack">${I.left || '‹'} All accounts</button>
    <div class="row" style="margin:14px 0">${profPic({ profileImage: d.image }, w, 'lg')}<div class="grow"><b>${esc(w?.name || '')}</b><div class="sub mono">${short(prof.edit)}</div></div>
      <a class="link muted" href="https://pump.fun/profile/${prof.edit}" target="_blank" rel="noopener">pump.fun ${I.ext}</a></div>
    ${p.exists === false ? '<div class="note">This wallet has no pump.fun account yet, so pump.fun may refuse the save.</div>' : ''}
    <label class="field"><span class="lbl">Username</span><input id="pU" maxlength="15" spellcheck="false" placeholder="letters, numbers, _" value="${esc(d.username)}"><span class="hint">${d.username.length}/15</span></label>
    <label class="field"><span class="lbl">Bio</span><textarea id="pB" rows="3" maxlength="250" placeholder="Say something">${esc(d.bio)}</textarea><span class="hint">${d.bio.length}/250</span></label>
    <label class="field"><span class="lbl">Picture link</span><input id="pI" spellcheck="false" placeholder="https://… .png / .jpg / .gif" value="${esc(d.image)}"><span class="hint">Paste an https link to an image. Leave empty to reset to pump.fun's default.</span></label>
    <p class="err">${esc(prof.saveErr)}</p>
    <div class="actions"><button class="btn" id="pCancel">Cancel</button><button class="btn primary" id="pSave" ${prof.saving ? 'disabled' : ''}>${prof.saving ? 'Saving…' : 'Save to pump.fun'}</button></div>`;
  const back = () => { prof.edit = null; prof.draft = null; render(); };
  on('#pBack', 'click', back); on('#pCancel', 'click', back);
  on('#pU', 'input', e => { d.username = e.target.value; });
  on('#pB', 'input', e => { d.bio = e.target.value; });
  on('#pI', 'change', e => { d.image = e.target.value.trim(); render(); });
  on('#pSave', 'click', async () => {
    d.username = $('#pU').value.trim(); d.bio = $('#pB').value; d.image = $('#pI').value.trim();
    const m = { type: 'profileSave', address: prof.edit };
    if (d.username !== (p.username || '')) { if (!/^[A-Za-z0-9_]{1,15}$/.test(d.username)) { prof.saveErr = 'Username: 1–15 letters, numbers or _'; return render(); } m.username = d.username; }
    if (d.bio !== (p.bio || '')) m.bio = d.bio;
    if (d.image !== (p.profileImage || '')) { if (d.image && !/^https:\/\/\S+$/.test(d.image)) { prof.saveErr = 'The picture must be an https:// link'; return render(); } m.profileImage = d.image; }
    if (Object.keys(m).length === 2) { prof.saveErr = 'Nothing changed'; return render(); }
    prof.saving = true; prof.saveErr = ''; render();
    try { const np = await send(m); if (np) prof.data[prof.edit] = np; toast('Saved to pump.fun'); prof.edit = null; prof.draft = null; }
    catch (e) { prof.saveErr = e.message; }
    prof.saving = false; render();
  });
}
function viewAccountBulk(v) {
  const b = prof.bulk;
  if (b.rows) {
    const done = b.rows.filter(r => r.state !== 'waiting' && r.state !== 'saving').length;
    v.innerHTML = `<h3 class="sec">Saving ${done}/${b.rows.length}</h3>
      <div class="list">${b.rows.map(r => `<div class="item">${avatar(walletOf(r.address), 'sm')}<div class="grow"><div class="name">${esc(nameOf(r.address))}</div>${r.error ? `<div class="sub" style="color:var(--loss)">${esc(r.error)}</div>` : ''}</div><div class="right">${statusDot(r.state === 'ok' ? 'posted' : r.state === 'fail' ? 'failed' : r.state === 'saving' ? 'posting' : 'waiting')}</div></div>`).join('')}</div>
      ${done === b.rows.length ? '<div class="actions"><button class="btn primary" id="bkDone">Done</button></div>' : ''}`;
    on('#bkDone', 'click', () => { prof.bulk = null; render(); });
    return;
  }
  v.innerHTML = `
    <button class="link muted" id="bkBack">${I.left || '‹'} All accounts</button>
    <p class="hint">Give many accounts the same bio or picture. Usernames have to be different, so change those one at a time.</p>
    <label class="check"><input type="checkbox" id="bkSB" ${b.setBio ? 'checked' : ''}> Set the bio</label>
    ${b.setBio ? `<label class="field"><textarea id="bkB" rows="3" maxlength="250" placeholder="Bio for every ticked account">${esc(b.bio)}</textarea></label>` : ''}
    <label class="check" style="margin-top:8px"><input type="checkbox" id="bkSI" ${b.setImage ? 'checked' : ''}> Set the picture</label>
    ${b.setImage ? `<label class="field"><input id="bkI" spellcheck="false" placeholder="https://… image link" value="${esc(b.image)}"></label>` : ''}
    <div class="row sec-row" style="margin-top:12px"><h3 class="sec grow">Accounts</h3><button class="link muted" id="bkAll">${b.picked.size === st.wallets.length ? 'Untick all' : 'Tick all'}</button></div>
    <div class="list">${st.wallets.map(w => `<label class="item">${profPic(prof.data[w.address], w, 'sm')}<span class="grow">${esc(prof.data[w.address]?.username ? '@' + prof.data[w.address].username : w.name)}</span><input type="checkbox" data-bk="${w.address}" ${b.picked.has(w.address) ? 'checked' : ''}></label>`).join('')}</div>
    <p class="err" id="bkErr"></p>
    <div class="actions"><button class="btn" id="bkCancel">Cancel</button><button class="btn primary" id="bkGo">Save to ${plural(b.picked.size, 'account')}</button></div>`;
  const back = () => { prof.bulk = null; render(); };
  on('#bkBack', 'click', back); on('#bkCancel', 'click', back);
  on('#bkSB', 'change', e => { b.setBio = e.target.checked; render(); });
  on('#bkSI', 'change', e => { b.setImage = e.target.checked; render(); });
  on('#bkB', 'input', e => { b.bio = e.target.value; });
  on('#bkI', 'input', e => { b.image = e.target.value.trim(); });
  on('#bkAll', 'click', () => { b.picked = b.picked.size === st.wallets.length ? new Set() : new Set(st.wallets.map(w => w.address)); render(); });
  $$('[data-bk]').forEach(x => x.onchange = () => { x.checked ? b.picked.add(x.dataset.bk) : b.picked.delete(x.dataset.bk); render(); });
  on('#bkGo', 'click', async () => {
    const err = (t) => { $('#bkErr').textContent = t; };
    if (!b.setBio && !b.setImage) return err('Tick the bio, the picture or both');
    if (b.setImage && b.image && !/^https:\/\/\S+$/.test(b.image)) return err('The picture must be an https:// link');
    if (!b.picked.size) return err('Tick at least one account');
    b.rows = [...b.picked].map(address => ({ address, state: 'waiting', error: '' })); render();
    for (const r of b.rows) {
      r.state = 'saving'; render();
      const m = { type: 'profileSave', address: r.address };
      if (b.setBio) m.bio = b.bio;
      if (b.setImage) m.profileImage = b.image;
      try { const np = await send(m); if (np) prof.data[r.address] = np; r.state = 'ok'; }
      catch (e) { r.state = 'fail'; r.error = e.message; }
      render();
      await new Promise(res => setTimeout(res, 1200));
    }
  });
}

const VIEWS = {
  home: viewHome, wallets: viewWallets, settings: viewSettings, reply: viewReply, templates: viewTemplates, callouts: viewCallouts, like: viewLike,
  receive: viewReceive, fund: () => { $('#view').innerHTML = hushHtml(); wireHush(); }, send: viewDock('send'), swap: viewDock('swap'), sweep: viewDock('sweep'),
  bbuy: () => { if (bundle.action !== 'buy') { bundle.action = 'buy'; trade.side = 'buy'; trade.stage = 'form'; } viewBundle(); },
  bsell: () => { if (bundle.action !== 'sell') { bundle.action = 'sell'; trade.side = 'sell'; trade.stage = 'form'; } viewBundle(); },
  blaunch: () => { bundle.action = 'launch'; viewBundle(); },
  bcoin: viewCoin,
  accounts: viewAccounts,
  follow: () => { const v = $('#view'); const h = followCard(); v.innerHTML = h || '<div class="empty"><b>Add a second wallet</b>Following needs at least two wallets in this group.</div>'; wireFollow(); },
  activity: () => { act.mode = 'activity'; viewActivity(); },
  pnl: () => { act.mode = 'pnl'; viewActivity(); },
};

refresh().catch(e => { root.innerHTML = `<main class="view"><div class="note bad"><b>Couldn't start.</b> ${esc(e.message)}</div></main>`; });

// Keep PnL live while Truth is open: quietly re-check every 30s on Home and Activity (prices move even when you don't trade).
setInterval(async () => {
  if (away() || page || sheet || !pnlReady() || !['home', 'activity'].includes(tab)) return;
  try { const n = await send({ type: 'pnl' }); if (n && !n.error) { const same = JSON.stringify(n) === JSON.stringify(pnl); pnl = n; if (!same && !page && !sheet) renderWhenIdle(); } } catch {}
}, 30000);
