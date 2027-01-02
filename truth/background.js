// Service worker: holds the vault, signs, talks to pump.fun tabs and the popup.
import * as b58 from './lib/base58.js?v=3.21.62';
import * as K from './lib/keys.js?v=3.21.62';
import * as S from './lib/solana.js?v=3.21.62';
import { buildBuyTx } from './lib/buy.js?v=3.21.62';
import { buyFill } from './lib/fill.js?v=3.21.62';
import './lib/meter.js?v=3.21.62';
import { fitTx, capBuys, checkLaunchTx, checkTradeTx, isSafety, FEE_ROOM, mergeTxs, checkSellTx, swapKeys, sameTx, TX_MAX } from './lib/pack.js?v=3.21.62';
import { pingKol, askKolToSign, tellKol, verifySigned, withBlockhash } from '../kol/room.js?v=3.21.62';

const DEFAULT_SETTINGS = {
  rpc: 'https://solana-rpc.publicnode.com',   // web: Solana's own public RPC refuses websites
  priorityMicroLamports: 20000,
  template: '{name} (${ticker}) looking strong 👀\nCA: {ca}',
  autoSubmit: false,
  autoLockMinutes: 15,
  stayForRules: false,                        // auto-lock waits while the dashboard has an auto-sell on
  showBackground: true,
  photoVis: 60,           // how much of the background photo shows through, 0-100
  buyRoute: 'auto',          // auto | jupiter | pumpportal
  slippagePct: 15,
  buyPriorityFeeSol: 0.0005,
  jupKey: '',
  thesisDelaySec: 1,
  rpcRps: 8,              // RPC requests per second (free Helius ~10, paid plans 50+)
};
const PUMP_URLS = ['https://pump.fun/*', 'https://*.pump.fun/*'];

// Things that can be thrown away and read again: old trade-history copies and the PnL / portfolio caches.
// They are cleared at start-up (the history copies) and whenever a save fails for lack of room, so a full
// store can never stop wallets, settings or the coin dashboard from saving.
const OLD_HISTORY = ['chainPnl_v3', 'chainPnl_v4', 'coinPnl_v2', 'coinPnl_v3'], CACHES = [...OLD_HISTORY, 'coinPnl_v4', 'pnlSnap', 'portSnap'];
const local = {
  get: async (k) => (await chrome.storage.local.get(k))[k],
  set: async (k, v) => {
    try { return await chrome.storage.local.set({ [k]: v }); }
    catch (e) { try { await chrome.storage.local.remove(CACHES.filter(c => c !== k)); } catch {} return chrome.storage.local.set({ [k]: v }); }
  },
  remove: (k) => chrome.storage.local.remove(k),
};
try { chrome.storage.local.remove(OLD_HISTORY).catch?.(() => {}); } catch {}
const session = {
  get: async (k) => (await chrome.storage.session.get(k))[k],
  set: (k, v) => chrome.storage.session.set({ [k]: v }),
  del: (k) => chrome.storage.session.remove(k),
};

// A job saved as running when this service worker starts was cut off (Chrome stopped Truth). Close it out
// so the popup doesn't sit on "Posting" forever and the leftover wallets can be retried.
const SW_START = Date.now();
(async () => {
  for (const kind of ['thesis', 'follow', 'like']) {
    try {
      const j = await session.get('job_' + kind);
      if (!j || j.done || !(j.startedAt < SW_START)) continue;
      for (const r of j.rows || []) if (!['posted', 'done', 'failed', 'skipped'].includes(r.state)) { r.state = 'failed'; r.error = 'Interrupted. Chrome paused Truth before this one went out. Retry it.'; }
      j.done = true; await session.set('job_' + kind, j);
    } catch {}
  }
})();

// The pump.fun page only needs to record its network traffic while Truth is being taught.
// Once the sign-in and post are learned, recording is switched off so the tab stays light.
async function recNeeded() { const t = (await local.get('pumpTpl')) || {}; return { on: !(t.login && t.post) }; }
async function setRecording(on) {
  try { for (const tab of await chrome.tabs.query({ url: ['https://pump.fun/*', 'https://*.pump.fun/*'] })) chrome.tabs.sendMessage(tab.id, { type: 'rec', on }).catch(() => {}); } catch {}
}

// Keeps this service worker alive while something long is running (a job, an open approval window).
let keepAliveCount = 0, keepAliveTimer = null;
function keepAlive(promise) {
  if (keepAliveCount++ === 0) keepAliveTimer = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);
  return Promise.resolve(promise).finally(() => { if (--keepAliveCount === 0) { clearInterval(keepAliveTimer); keepAliveTimer = null; } });
}

// Would refreshing this tab cut something off? Read by web/update.js. The plain coin dashboard loop doesn't count, its auto-sell rules do.
globalThis.__engineBusy = async () => {
  if (keepAliveCount > (cdLoop ? 1 : 0)) return true;
  for (const k of ['buy', 'thesis', 'follow', 'like']) { const j = await session.get('job_' + k); if (j && !j.done && j.startedAt >= SW_START) return true; }
  if ([...likeRuns.values()].some(j => !j.done && j.startedAt >= SW_START)) return true;
  if (globalThis.TRUTH_ENGINE_ONLY) return false;
  const cd = await cdGet(); return tpLive(await tpGet()) || cd?.state === 'live' && (cd.rules || []).some(r => !r.fired);
};

async function settings() {
  const saved = (await local.get('settings')) || {};
  // One-time move off the old 4s default between callouts (pacing now backs off by itself when needed).
  if (!saved.pace2) {
    if (saved.thesisDelaySec == null || Number(saved.thesisDelaySec) === 4) saved.thesisDelaySec = 1;
    saved.pace2 = true;
    await local.set('settings', saved);
  }
  const out = { ...DEFAULT_SETTINGS, ...saved };
  // The old default of 8 requests/second is meant for the free public RPC. On your own RPC (Helius etc.) that
  // made everything crawl, so 8 is treated as "not set" there and 40 is used. Set your own number in Settings.
  const ownRpc = !/api\.mainnet-beta\.solana\.com/.test(out.rpc || '');
  out.rpcRpsUsed = ownRpc && Number(out.rpcRps) === 8 ? 40 : Number(out.rpcRps) || 8;
  S.setRpcRate(out.rpcRpsUsed);
  return out;
}

// ---------------- wallet groups: separate sets of wallets, one active at a time ----------------
const DEFAULT_GROUP = { id: 'main', name: 'Main group' };
async function groupsInfo() {
  let groups = (await local.get('groups')) || [];
  if (!groups.length) groups = [DEFAULT_GROUP];
  let active = await local.get('activeGroup');
  if (!groups.some(g => g.id === active)) active = groups[0].id;
  const all = (await local.get('wallets')) || [];
  const map = (await local.get('walletGroups')) || {};
  let changed = false;
  // New or unassigned wallets join the group that's open.
  for (const w of all) if (!groups.some(g => g.id === map[w.address])) { map[w.address] = active; changed = true; }
  for (const a of Object.keys(map)) if (!all.some(w => w.address === a)) { delete map[a]; changed = true; }
  if (changed) await local.set('walletGroups', map);
  // A wallet can be in several groups: `map` holds one of them and `extra` the others.
  const extra = (await local.get('walletGroupsExtra')) || {};
  const of = (a) => [...new Set([map[a], ...(extra[a] || [])])].filter(id => groups.some(x => x.id === id));
  return { groups, active, map, all, of, has: (a, id) => of(a).includes(id) };
}
// Saves which groups each listed wallet is in. Every wallet keeps at least one.
async function setWalletGroups(changes) {
  const g = await groupsInfo(), map = { ...g.map }, extra = {};
  for (const w of g.all) { const ids = changes[w.address] || g.of(w.address); map[w.address] = ids[0]; if (ids.length > 1) extra[w.address] = ids.slice(1); }
  await local.set('walletGroups', map); await local.set('walletGroupsExtra', extra);
  // Keep a wallet selected in the open group if the selected one just left it.
  const sel = await local.get('selected'), now = await groupsInfo();
  if (sel && !now.has(sel, now.active)) { const left = now.all.find(w => now.has(w.address, now.active)); if (left) { await local.set('selected', left.address); broadcastAccount(); } }
}
async function scopedWallets() { const g = await groupsInfo(); return g.all.filter(w => g.has(w.address, g.active)); }
async function groupCall(msg) {
  const g = await groupsInfo();
  const name = String(msg.name || '').trim().slice(0, 30);
  if (msg.type === 'groupCreate') {
    if (!name) throw new Error('Give the group a name');
    if (g.groups.some(x => x.name.toLowerCase() === name.toLowerCase())) throw new Error('A group with that name already exists');
    const id = 'g' + Date.now().toString(36);
    await local.set('groups', [...g.groups, { id, name }]);
    await switchGroup(id);
  } else if (msg.type === 'groupSwitch') {
    if (!g.groups.some(x => x.id === msg.id)) throw new Error('That group no longer exists');
    await switchGroup(msg.id);
  } else if (msg.type === 'groupRename') {
    if (!name) throw new Error('Give the group a name');
    await local.set('groups', g.groups.map(x => x.id === msg.id ? { ...x, name } : x));
  } else if (msg.type === 'groupDelete') {
    if (g.groups.length < 2) throw new Error('You need at least one group');
    const inIt = g.all.filter(w => g.has(w.address, msg.id));
    if (inIt.some(w => g.of(w.address).length === 1)) throw new Error('Some wallets are only in this group. Add them to another group first.');
    await setWalletGroups(Object.fromEntries(inIt.map(w => [w.address, g.of(w.address).filter(id => id !== msg.id)])));
    const rest = g.groups.filter(x => x.id !== msg.id);
    await local.set('groups', rest);
    if (g.active === msg.id) await switchGroup(rest[0].id);
  } else if (msg.type === 'walletMove' || msg.type === 'walletsMove') {
    const addrs = msg.type === 'walletMove' ? [msg.address] : (msg.addresses || []);
    if (!addrs.length) throw new Error('Pick at least one wallet');
    for (const a of addrs) if (!g.all.some(w => w.address === a)) throw new Error('Wallet not found');
    let to = msg.group, groups = g.groups;
    const newName = String(msg.newGroupName || '').trim().slice(0, 30);
    if (newName) {
      const same = groups.find(x => x.name.toLowerCase() === newName.toLowerCase());
      if (same) to = same.id;
      else { to = 'g' + Date.now().toString(36); groups = [...groups, { id: to, name: newName }]; await local.set('groups', groups); }
    }
    if (!groups.some(x => x.id === to)) throw new Error('Pick a group');
    // keep: also stay in every group they're in now. from: leave just that group. Neither: leave all of them.
    const next = (a) => msg.keep ? [...g.of(a), to] : msg.from ? [...g.of(a).filter(id => id !== msg.from), to] : [to];
    await setWalletGroups(Object.fromEntries(addrs.map(a => [a, [...new Set(next(a))]])));
    return { ...(await state()), movedTo: to };
  } else if (msg.type === 'walletsUngroup') {
    const addrs = (msg.addresses || []).filter(a => g.has(a, msg.group)), only = addrs.filter(a => g.of(a).length === 1);
    if (!addrs.length) throw new Error('Pick at least one wallet');
    if (only.length) throw new Error(`${only.length === 1 ? 'One wallet is' : only.length + ' wallets are'} only in this group. Add ${only.length === 1 ? 'it' : 'them'} to another group first.`);
    await setWalletGroups(Object.fromEntries(addrs.map(a => [a, g.of(a).filter(id => id !== msg.group)])));
  }
  return state();
}
async function switchGroup(id) {
  const sel = await local.get('selected'), g = await groupsInfo();
  const remembered = (await local.get('groupSelected')) || {};
  if (sel) remembered[g.active] = sel;
  await local.set('groupSelected', remembered);
  await local.set('activeGroup', id);
  const inGroup = g.all.filter(w => g.has(w.address, id));
  const next = inGroup.find(w => w.address === remembered[id]) || inGroup[0];
  if (next) { await local.set('selected', next.address); broadcastAccount(); }
}

async function state() {
  const g = await groupsInfo();
  const wallets = g.all.filter(w => g.has(w.address, g.active));
  let selected = await local.get('selected');
  if (wallets.length && !wallets.some(w => w.address === selected)) { selected = wallets[0].address; await local.set('selected', selected); broadcastAccount(); }
  return {
    hasVault: !!(await local.get('vault')),
    unlocked: !!(await session.get('keys')),
    wallets,
    allCount: g.all.length,
    groups: g.groups.map(x => ({ ...x, count: g.all.filter(w => g.has(w.address, x.id)).length })),
    activeGroup: g.active,
    selected,
    friends: (await local.get('friends')) || [],
    settings: await settings(),
    connected: (await local.get('connectedOrigins')) || [],
    taught: teachInfo(await local.get('pumpTpl')),
    launchSplit: (await local.get('launchSplit')) || null,
    coinDash: await (async () => { const c = await local.get('coinDash'); return c ? { mint: c.mint, symbol: c.symbol, state: c.state, pnlPct: c.pnlPct, mcapUsd: c.mcapUsd } : null; })(),
    jobs: { tp: await tpView(), thesis: await session.get('job_thesis'), buy: await session.get('job_buy'), follow: await session.get('job_follow'), like: await session.get('job_like'), likes: await likeRunList() },
    teachLog: (await session.get('teachLog')) || [],
  };
}

async function touchLock() {
  const s = await settings();
  chrome.alarms.create('autolock', { delayInMinutes: Math.max(1, Number(s.autoLockMinutes) || 15) });
}
chrome.alarms.onAlarm.addListener(a => {
  if (a.name === 'autolock') (async () => {
    const cd = (await settings()).stayForRules ? await cdGet() : null;
    return tpLive(await tpGet()) || cd?.state === 'live' && (cd.rules || []).some(r => !r.fired) ? touchLock() : lock();
  })().catch(() => lock());
  if (a.name === 'tp') tpGet().then(tp => { if (tpLive(tp)) tpRun(); }).catch(() => {});
});
tpGet().then(tp => { if (tpLive(tp)) tpRun(); }).catch(() => {});
async function lock() { await session.del('keys'); }

async function unlock(password) {
  const vault = await local.get('vault');
  if (!vault) throw new Error('No vault yet');
  const keys = await K.decryptVault(password, vault);
  await session.set('keys', keys);
  await touchLock();
  return keys;
}

async function seedFor(address) {
  const keys = await session.get('keys');
  if (!keys) throw new Error('Wallet is locked');
  const k = keys.find(x => x.address === address);
  if (!k) throw new Error('Unknown wallet');
  await touchLock();
  return b58.decode(k.seed);
}

async function saveVault(password, keys) {
  // Names live in the (unencrypted) wallet list so renames don't need the password; keep them in sync.
  const names = new Map(((await local.get('wallets')) || []).map(w => [w.address, w.name]));
  for (const k of keys) k.name = names.get(k.address) || k.name;
  await local.set('vault', await K.encryptVault(password, keys));
  await local.set('wallets', keys.map(k => ({ name: k.name, address: k.address })));
  await session.set('keys', keys);
}

async function broadcastAccount() {
  const selected = await local.get('selected');
  const tabs = await chrome.tabs.query({ url: PUMP_URLS });
  for (const t of tabs) chrome.tabs.sendMessage(t.id, { type: 'accountChanged', address: selected }).catch(() => {});
}

// ---------------- split / distribute ----------------
const chunk = (arr, n) => { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; };

async function distribute({ from, asset, recipients, perRecipient, amounts }) {
  const s = await settings();
  const seed = await seedFor(from);
  // amounts (SOL only): its own amount per wallet, e.g. topping each wallet up to the same balance.
  const own = asset.kind === 'SOL' && amounts ? amounts : null;
  const per = own ? 0n : BigInt(perRecipient);
  const amtOf = (to) => own ? BigInt(own[to] || 0) : per;
  if (!own && per <= 0n) throw new Error('Amount per wallet is zero');
  const uniq = [...new Set(recipients)].filter(r => r !== from && amtOf(r) > 0n);
  if (!uniq.length) throw new Error('Nothing to send');
  for (const r of uniq) if (!b58.isAddress(r)) throw new Error('Bad address: ' + r);
  const results = [];
  const isSol = asset.kind === 'SOL';
  const batches = chunk(uniq, isSol ? 15 : 6);

  for (const batch of batches) {
    try {
      const ixs = [];
      const cu = isSol ? 1000 + 450 * batch.length : 10000 + 40000 * batch.length;
      ixs.push(S.ix.setCuLimit(cu));
      if (s.priorityMicroLamports > 0) ixs.push(S.ix.setCuPrice(BigInt(s.priorityMicroLamports)));
      for (const to of batch) {
        if (isSol) ixs.push(S.ix.solTransfer(from, to, amtOf(to)));
        else {
          const ata = await S.getAta(to, asset.mint, asset.program);
          ixs.push(S.ix.createAtaIdempotent(from, ata, to, asset.mint, asset.program));
          ixs.push(S.ix.transferChecked(asset.account, asset.mint, ata, from, per, asset.decimals, asset.program));
        }
      }
      const { value } = await S.rpc(s.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }]);
      const { message } = S.compileMessage(from, ixs, value.blockhash);
      const sig = await K.sign(seed, message);
      const tx = S.serializeTx(message, [sig]);
      if (tx.length > 1232) throw new Error('Transaction too large');
      const signature = await S.sendRawTx(s.rpc, tx);
      await S.waitForConfirm(s.rpc, signature);
      results.push({ ok: true, signature, recipients: batch });
    } catch (e) {
      results.push({ ok: false, error: e.message, recipients: batch });
      break; // stop on first failure so nothing gets double-sent on retry
    }
  }
  const sent = new Set(results.filter(r => r.ok).flatMap(r => r.recipients));
  return { results, notSent: uniq.filter(r => !sent.has(r)) };
}


// ---------------- teach: recorded sign-in chain + post shape ----------------
function teachInfo(t) {
  return { login: !!t?.login, post: !!t?.post, loginAt: t?.login?.capturedAt || null, postAt: t?.post?.capturedAt || null,
    loginMessage: t?.login?.message || null, loginHosts: t?.login?.hosts || [], loginSteps: t?.login?.steps?.length || 0, postHost: t?.post?.host || null,
    loginList: (t?.login?.steps || []).map((s, i) => { try { const u = new URL(s.url); return `${i === t.login.signAt ? '✍ ' : ''}${s.method} ${u.host}${u.pathname}`; } catch { return s.method + ' ' + s.url; } }),
    postPath: t?.post ? (() => { try { const u = new URL(t.post.url); return `${t.post.method} ${u.host}${u.pathname}`; } catch { return t.post.url; } })() : null };
}
const PH_RE = /\{\{([^}]+)\}\}/g;
function validStep(st) {
  if (!st || typeof st !== 'object') return false;
  try { const u = new URL(st.url); if (u.protocol !== 'https:') return false; } catch { return false; }
  if (!/^(GET|POST|PUT|PATCH|DELETE)$/.test(st.method)) return false;
  if (!st.body || !['json', 'form', 'params', 'text', 'none', 'unsupported'].includes(st.body.kind)) return false;
  return true;
}
async function storeCaptured(kind, tpl) {
  if (!tpl || typeof tpl !== 'object' || tpl.v !== 2) throw new Error('Bad capture');
  if (kind === 'login') {
    if (!Array.isArray(tpl.steps) || !tpl.steps.length || !tpl.steps.every(validStep)) throw new Error('Bad capture');
    if (typeof tpl.message !== 'string') throw new Error('Bad capture');
    if (!tpl.message.includes('{{address}}') && !JSON.stringify(tpl.steps).includes('{{address}}')) throw new Error('Neither the sign-in message nor the request contains the wallet address — can\'t repeat it for other wallets');
    if (!JSON.stringify(tpl.steps).match(/\{\{sig(58|64|64u|64url|hex|arr)\}\}/)) throw new Error('Bad capture');
    if (tpl.steps.some(st => st.body.kind === 'unsupported')) throw new Error('One sign-in request used a body type that can\'t be replayed');
  } else if (kind === 'post') {
    if (!validStep(tpl) || !JSON.stringify(tpl.body).includes('{{text}}')) throw new Error('Bad capture');
    { const path = new URL(tpl.url).pathname;
      if (!/callout/i.test(path) || /repl(y|ies)|comment|thread|message|chat/i.test(path) || /"(parentId|rootMessageId|replyTo|parentCalloutId)"/.test(JSON.stringify(tpl.body))) throw new Error('That was a reply, not a new callout. Make a new callout on the coin instead'); }
  } else throw new Error('Bad capture');
  const cur = (await local.get('pumpTpl')) || {};
  if (kind === 'login') {
    // Already set up? A sign-in after a page refresh must not wipe it. Keep the new one aside in
    // case a post gets re-taught from this same page, otherwise ignore it.
    if (cur.login && cur.post) {
      await session.set('freshLogin', tpl);
      await appendTeachLog({ kind: 'ok', text: 'Signed in again. Your saved setup is kept, nothing to redo.' });
      return;
    }
    cur.login = tpl;
    delete cur.post; // a post recorded against an older sign-in may reference stale request ids
  } else {
    // Pair the post with the sign-in recorded on the same page load.
    const fresh = await session.get('freshLogin');
    if (tpl.loginSid && cur.login?.sid !== tpl.loginSid && fresh?.sid === tpl.loginSid) cur.login = fresh;
    if (!cur.login) throw new Error('Sign in first (step 1)');
    cur.post = tpl;
    await session.del('freshLogin');
  }
  await local.set('pumpTpl', cur);
  if (cur.login && cur.post) setRecording(false);
}
async function appendTeachLog(entry) {
  const log = (await session.get('teachLog')) || [];
  log.push({ t: Date.now(), kind: String(entry.kind || '').slice(0, 10), text: String(entry.text || '').slice(0, 160), status: entry.status });
  await session.set('teachLog', log.slice(-40));
}

// Signing on demand during a thesis run. The pump.fun tab asks for a signature of the sign-in
// message once the nonce is known; we only sign if a job we started is running in that tab and the
// text is the taught template with blanks filled — never a transaction.
let activeThesis = null; // { token, tabId, addresses:Set, templateRe }
function templateRegex(tpl) {
  return new RegExp('^' + tpl.split(PH_RE).filter((_, i) => i % 2 === 0).map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\S]{1,200}?') + '$');
}
async function thesisSign({ jobToken, address, text }, tabId) {
  const a = activeThesis;
  if (!a || a.token !== jobToken || a.tabId !== tabId) throw new Error('No thesis run is active for this tab');
  if (!a.addresses.has(address)) throw new Error('Wallet not part of this run');
  if (typeof text !== 'string' || text.length > 4000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) throw new Error('Unexpected sign-in message');
  if (!a.templateRe.test(text) || (a.needsAddress && !text.includes(address))) throw new Error('Sign-in message does not match what was taught');
  const sig = await K.sign(await seedFor(address), new TextEncoder().encode(text));
  let bin = ''; for (const b of sig) bin += String.fromCharCode(b);
  const sig64 = btoa(bin);
  return { sig58: b58.encode(sig), sig64, sig64u: encodeURIComponent(sig64), sig64url: sig64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), sighex: [...sig].map(x => x.toString(16).padStart(2, '0')).join(''), sigarr: [...sig] };
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const NO_ACCOUNT = /ACCOUNT_NOT_FOUND|No account for/i;
const NO_ACCOUNT_NOTE = 'Skipped: this wallet has never signed in to pump.fun, so it has no account there yet.';
const FOLLOW_GAP_MS = 500; // base pause between wallet sign-ins during a follow job (grows if pump.fun pushes back)
// Pacing that starts fast and only slows down when pump.fun actually rate-limits us.
function makePace(baseMs) {
  let gap = baseMs;
  return {
    gap: () => gap,
    hit: () => { gap = Math.min(10000, Math.max(gap * 2, 4000)); },
    ok: () => { gap = Math.max(baseMs, Math.round(gap * 0.7)); },
  };
}
// A message to the pump.fun tab that never comes back (tab frozen, reloaded mid-step) must not hang a run.
function tabAsk(tabId, msg, ms = 90000) {
  return Promise.race([chrome.tabs.sendMessage(tabId, msg), sleep(ms).then(() => { throw new Error('The pump.fun tab stopped answering. Refresh it and try again.'); })]);
}

// ---------------- thesis: post a different text from each wallet ----------------
// Errors worth another try: rate limits, pump.fun hiccups, network drops, the tab reloading.
const TAB_GONE = /Receiving end does not exist|Could not establish connection|message port closed|did not answer|stopped answering/i;
function retryWait(err) {
  // pump.fun's rate limit often shows up as "Failed to fetch" (the block reply has no CORS headers).
  if (/HTTP 429|rate.?limit|too many|Failed to fetch|NetworkError/i.test(err)) return 10000;
  if (/HTTP 5\d\d|network|timed? ?out/i.test(err) || TAB_GONE.test(err)) return 3000;
  return 0; // anything else (bad template, rejected text) won't fix itself
}
// Wait for the pump.fun tab to be loaded and listening again (after a refresh). False if it was closed.
async function tabReady(tabId) {
  for (let i = 0; i < 30; i++) {
    let tab; try { tab = await chrome.tabs.get(tabId); } catch { return false; }
    if (!/^https:\/\/([\w-]+\.)?pump\.fun\//.test(tab.url || '')) return false;
    if (tab.status === 'complete') {
      try { const r = await chrome.tabs.sendMessage(tabId, { type: 'coinInfo' }); if (r?.ok) return true; } catch {}
    }
    await sleep(1000);
  }
  return false;
}
async function runThesis({ tabId, mint, items }) {
  const tpls = (await local.get('pumpTpl')) || {};
  if (!tpls.login || !tpls.post) throw new Error('Teach the extension first (Callouts tab)');
  if (!items.length) throw new Error('Write at least one callout');
  if (activeThesis) throw new Error('Another pump.fun job is running. Wait for it to finish.');
  if (!(await tabReady(tabId))) throw new Error('Open the coin on pump.fun in this tab and wait for it to load, then try again');
  const s = await settings();
  const selected = await local.get('selected');
  const job = { mint, tabId, startedAt: Date.now(), done: false, rows: items.map(i => ({ address: i.address, text: i.text, state: 'waiting' })) };
  const save = () => session.set('job_thesis', job);
  await save();
  activeThesis = { token: crypto.randomUUID(), tabId, addresses: new Set([...items.map(i => i.address), selected].filter(Boolean)), templateRe: templateRegex(tpls.login.message), needsAddress: tpls.login.message.includes('{{address}}') };
  const token = activeThesis.token;
  const MAX_TRIES = 3;
  const pace = makePace(Math.max(0.5, Number(s.thesisDelaySec) || 0) * 1000);
  keepAlive((async () => {
    try {
      for (let n = 0; n < items.length; n++) {
        const row = job.rows[n];
        row.state = 'posting'; await save();
        for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
          row.tries = attempt;
          try {
            const r = await tabAsk(tabId, { type: 'replay', login: tpls.login, post: tpls.post, vars: { address: items[n].address, mint, text: items[n].text }, jobToken: token });
            if (!r?.ok) throw new Error(r?.error || 'The pump.fun tab did not answer — keep it open');
            row.detail = `sign-in ${r.result.steps.map(x => x.status).join('/')} · post ${r.result.post}${attempt > 1 ? ` · try ${attempt}` : ''}`;
            if (/"replyId"|"rootMessageId"/.test(r.result.postBody || '') && !/"calloutId"/.test(r.result.postBody || '')) {
              row.state = 'failed'; row.error = 'pump.fun saved this as a reply, not a callout. Truth learned the wrong action: press Re-teach and make a NEW callout on the coin.';
              break;
            }
            row.state = 'posted'; delete row.error;
            if (r.result.verifyNote) row.detail += ' · ' + r.result.verifyNote;
            if (r.result.postBody) row.detail += ' · reply: ' + String(r.result.postBody).slice(0, 120);
            break;
          } catch (e) {
            const msg = String(e?.message || e);
            // A retry that hits "already has a callout" means an earlier try went through.
            if (attempt > 1 && /already has a callout/.test(msg)) { row.state = 'posted'; row.detail = `went through on an earlier try`; delete row.error; break; }
            const wait = retryWait(msg);
            row.error = msg;
            if (!wait || attempt === MAX_TRIES) { row.state = 'failed'; break; }
            row.detail = `retrying (${attempt + 1}/${MAX_TRIES})…`; await save();
            await sleep(wait * attempt);
            if (TAB_GONE.test(msg) && !(await tabReady(tabId))) { row.state = 'failed'; row.error = 'The pump.fun tab was closed or left the site'; break; }
          }
        }
        await save();
        if (row.state === 'failed' && /tab was closed/.test(row.error || '')) {
          for (const r2 of job.rows.slice(n + 1)) { r2.state = 'failed'; r2.error = 'Not posted: the pump.fun tab was closed'; }
          break;
        }
        // Adaptive gap: back off hard after a rate limit, then ease back down to the setting on clean posts.
        if (/HTTP 429|rate.?limit|too many|Failed to fetch/i.test(row.error || '') || row.tries > 1) pace.hit(); else pace.ok();
        if (n < items.length - 1) await sleep(pace.gap());
      }
      // Sign pump.fun back in as the selected wallet.
      try { if (selected) await chrome.tabs.sendMessage(tabId, { type: 'replay', login: tpls.login, post: null, vars: { address: selected, mint }, jobToken: token }); } catch {}
    } finally {
      activeThesis = null; job.done = true; await save();
      await logActivity({ kind: 'callout', at: job.startedAt, mint, rows: job.rows.map(r => ({ address: r.address, state: r.state, error: r.error || null })) });
    }
  })());
  return job;
}

// ---------------- thesis on the website: post through the Truth relay ----------------
// No pump.fun tab here, so each wallet signs pump.fun's sign-in message in this page and the relay
// (a small server Truth runs) signs in and posts. Only the signature and the callout text leave the page.
const RELAY_URL = 'https://truth-relay.vercel.app/api/callout';
const RELAY_CODES = {
  DUPLICATE_CALLOUT: 'This wallet already has a live callout on this coin.',
  ACCOUNT_NOT_FOUND: NO_ACCOUNT_NOTE,
  COOLDOWN: 'pump.fun says this wallet is on a cooldown. Try again later.',
  ATTEMPT_LIMIT: "This wallet has used up pump.fun's callout attempts for now.",
  SPAM_RESTRICTED: 'pump.fun is limiting this wallet for spam. Try again later.',
  INSUFFICIENT_BALANCE: 'This wallet needs to hold the coin to call it out.',
  NO_ELIGIBLE_WALLET: 'This wallet needs to hold the coin to call it out.',
  INVALID_CONTENT: 'pump.fun rejected the text. Reword it and retry.',
  USER_BANNED: 'pump.fun has banned this wallet from posting.',
  PRICE_UNAVAILABLE: "pump.fun has no price for this coin yet, so it can't take callouts.",
  MAYHEM_NOT_COMPLETED: "This coin's mayhem run hasn't finished, so callouts are closed.",
};
function relayError(r) {
  if (r.code && RELAY_CODES[r.code]) return RELAY_CODES[r.code];
  if (r.error) return r.error;
  const where = r.step === 'login' ? 'Sign-in' : 'Post';
  const detail = typeof r.body === 'string' ? r.body : r.body?.message || r.body?.error || r.code || '';
  return `${where} failed: HTTP ${r.status || '?'}${detail ? ' · ' + String(detail).slice(0, 140) : ''}`;
}
async function relayPost(address, mint, text) {
  const timestamp = Date.now();
  const sig = await K.sign(await seedFor(address), new TextEncoder().encode(`Sign in to pump.fun: ${timestamp}`));
  let res;
  try {
    res = await fetch(RELAY_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address, signature: b58.encode(sig), timestamp, coinMint: mint, thesis: text }), signal: AbortSignal.timeout(60000) });
  } catch (e) { throw new Error('Could not reach the Truth relay: ' + e.message); }
  let r; try { r = await res.json(); } catch { throw new Error(`Truth relay answered HTTP ${res.status}`); }
  if (r.ok) return r;
  const err = new Error(relayError(r));
  if (r.status === 429) err.message += ' (HTTP 429)';
  err.code = r.code;
  throw err;
}
async function runThesisWeb({ mint, items }) {
  if (!(mint && b58.isAddress(mint))) throw new Error('Paste the coin address first');
  if (!items.length) throw new Error('Write at least one callout');
  if (activeThesis) throw new Error('Another pump.fun job is running. Wait for it to finish.');
  const keys = await session.get('keys');
  if (!keys) throw new Error('Wallet is locked');
  const s = await settings();
  const job = { mint, tabId: null, web: true, startedAt: Date.now(), done: false, rows: items.map(i => ({ address: i.address, text: i.text, state: 'waiting' })) };
  const save = () => session.set('job_thesis', job);
  await save();
  activeThesis = { token: crypto.randomUUID(), tabId: null, addresses: new Set(items.map(i => i.address)) };
  const MAX_TRIES = 3;
  const pace = makePace(Math.max(0.5, Number(s.thesisDelaySec) || 0) * 1000);
  keepAlive((async () => {
    try {
      for (let n = 0; n < items.length; n++) {
        const row = job.rows[n];
        row.state = 'posting'; await save();
        for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
          row.tries = attempt;
          try {
            const r = await relayPost(items[n].address, mint, items[n].text);
            row.state = 'posted'; delete row.error;
            row.detail = (attempt > 1 ? `try ${attempt} · ` : '') + r.link;
            row.calloutId = r.calloutId;
            break;
          } catch (e) {
            const msg = String(e?.message || e);
            // A retry that hits "already has a callout" means an earlier try went through.
            if (attempt > 1 && e.code === 'DUPLICATE_CALLOUT') { row.state = 'posted'; row.detail = 'went through on an earlier try'; delete row.error; break; }
            const wait = e.code ? 0 : retryWait(msg);
            row.error = msg;
            if (!wait || attempt === MAX_TRIES) { row.state = 'failed'; break; }
            row.detail = `retrying (${attempt + 1}/${MAX_TRIES})…`; await save();
            await sleep(wait * attempt);
          }
        }
        await save();
        if (/HTTP 429|rate.?limit|too many/i.test(row.error || '') || row.tries > 1) pace.hit(); else pace.ok();
        if (n < items.length - 1) await sleep(pace.gap());
      }
    } finally {
      activeThesis = null; job.done = true; await save();
      await logActivity({ kind: 'callout', at: job.startedAt, mint, rows: job.rows.map(r => ({ address: r.address, state: r.state, error: r.error || null })) });
    }
  })());
  return job;
}

// ---------------- pump.fun accounts: read and edit each wallet's profile through the relay ----------------
// Reading is public. Saving signs pump.fun's sign-in message in this page (keys never leave it); the relay swaps
// the signature for a session, changes the username, bio or picture, and forgets the session.
const PROFILE_URL = 'https://truth-profile.vercel.app/api/profile';
const PROFILE_CODES = {
  USERNAME_TAKEN: 'That username is taken. Pick another.',
  USERNAME_RESERVED: 'pump.fun has that username reserved. Pick another.',
  COOLDOWN: 'pump.fun says this account changed its profile too recently. Try again later.',
  USER_BANNED: 'pump.fun has banned this account.',
  ACCOUNT_NOT_FOUND: 'This wallet has no pump.fun account yet. Sign in to pump.fun with it once first.',
};
async function profileFetch(body) {
  let res;
  try { res = await fetch(PROFILE_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }); }
  catch (e) { throw new Error('Could not reach the Truth relay: ' + e.message); }
  let r; try { r = await res.json(); } catch { throw new Error(`Truth relay answered HTTP ${res.status}`); }
  if (r.ok) return r;
  if (r.code && PROFILE_CODES[r.code]) throw new Error(PROFILE_CODES[r.code]);
  if (r.error) throw new Error(r.error);
  const where = { login: 'Sign-in', profile: 'Saving the profile', picture: 'Saving the picture' }[r.step] || 'Request';
  const detail = typeof r.body === 'string' ? r.body : r.body?.message || r.body?.error || r.code || '';
  throw new Error(`${where} failed: HTTP ${r.status || '?'}${detail ? ' · ' + String(detail).slice(0, 140) : ''}`);
}
async function profilesGet({ addresses }) {
  const list = (addresses || []).filter(a => b58.isAddress(a));
  const out = [];
  for (let i = 0; i < list.length; i += 100) out.push(...(await profileFetch({ action: 'get', addresses: list.slice(i, i + 100) })).profiles);
  return out;
}
async function profileSave({ address, username, bio, profileImage }) {
  if (!(await session.get('keys'))) throw new Error('Unlock Truth first');
  const timestamp = Date.now();
  const sig = await K.sign(await seedFor(address), new TextEncoder().encode(`Sign in to pump.fun: ${timestamp}`));
  const body = { action: 'save', address, signature: b58.encode(sig), timestamp };
  if (username != null) body.username = username;
  if (bio != null) body.bio = bio;
  if (profileImage != null) body.profileImage = profileImage;
  return (await profileFetch(body)).profile;
}

// ---------------- like on the website: many callouts from many wallets through the relay ----------------
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const RELAY_LIKE_URL = RELAY_URL.replace(/\/callout$/, '/like');
const LIKE_CODES = { CALLOUT_NOT_FOUND: 'callout not found (deleted or hidden)', CALLOUT_MODERATED: 'callout was removed by moderation', SPAM_RESTRICTED: 'pump.fun is limiting this wallet', USER_BANNED: 'wallet is banned on pump.fun' };
async function relayLike(address, ids) {
  const timestamp = Date.now();
  const sig = await K.sign(await seedFor(address), new TextEncoder().encode(`Sign in to pump.fun: ${timestamp}`));
  let res;
  try {
    res = await fetch(RELAY_LIKE_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address, signature: b58.encode(sig), timestamp, calloutIds: ids }), signal: AbortSignal.timeout(60000) });
  } catch (e) { throw new Error('Could not reach the Truth relay: ' + e.message); }
  let r; try { r = await res.json(); } catch { throw new Error(`Truth relay answered HTTP ${res.status}`); }
  if (r.ok) return r.results || [];
  const err = new Error(relayError(r) + (r.status === 429 ? ' (HTTP 429)' : ''));
  err.code = r.code;
  throw err;
}
// Several like runs can go at once on the website. Each lives in likeRuns; a wallet that is in two
// runs takes turns (walletTurn) so its pump.fun sessions never overlap.
const likeRuns = new Map();
let likeRunsLoaded = false;
async function loadLikeRuns() {
  if (likeRunsLoaded) return;
  likeRunsLoaded = true;
  // Runs from before a page refresh can't continue (the keys were locked): mark what was left.
  for (const j of (await session.get('jobs_like_web')) || []) {
    if (!j.done) { j.done = true; j.stopped = true; for (const r of j.rows) if (r.state === 'waiting' || r.state === 'posting') { r.state = 'skipped'; r.error = 'Stopped: the page was refreshed'; delete r.detail; } }
    likeRuns.set(j.id, j);
  }
  await saveLikeRuns();
}
const saveLikeRuns = () => session.set('jobs_like_web', [...likeRuns.values()]);
async function likeRunList() { await loadLikeRuns(); return [...likeRuns.values()].sort((a, b) => b.startedAt - a.startedAt); }
const walletTurns = new Map();
function walletTurn(address, fn) {
  const prev = walletTurns.get(address) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  walletTurns.set(address, next.catch(() => {}));
  return next;
}
async function runLikeWeb({ targets, addresses }) {
  await loadLikeRuns();
  const list = [];
  for (const t of targets || []) if (t && /^[\w-]{4,80}$/.test(String(t.calloutId)) && !list.some(x => x.calloutId === t.calloutId)) list.push({ mint: b58.isAddress(t.mint) ? t.mint : null, calloutId: String(t.calloutId) });
  if (!list.length) throw new Error('Paste at least one pump.fun callout link');
  if (list.length > 200) throw new Error('Up to 200 callout links at a time');
  if ([...likeRuns.values()].filter(j => !j.done).length >= 10) throw new Error('10 like runs are already going. Wait for one to finish.');
  if (!(await session.get('keys'))) throw new Error('Wallet is locked');
  const scoped = (await scopedWallets()).map(w => w.address);
  const likers = scoped.filter(a => (addresses || []).includes(a));
  if (!likers.length) throw new Error('Tick at least 1 wallet to do the liking');
  const job = { id: crypto.randomUUID(), kind: 'like', web: true, startedAt: Date.now(), done: false, targets: list, mint: list[0].mint, calloutId: list.length === 1 ? list[0].calloutId : null, rows: likers.map(a => ({ address: a, state: 'waiting' })) };
  likeRuns.set(job.id, job);
  const save = saveLikeRuns;
  await save();
  const pace = makePace(FOLLOW_GAP_MS);
  const dead = new Map(); // callout ids pump.fun says are gone: skip them for the remaining wallets
  keepAlive((async () => {
    try {
      for (let n = 0; n < likers.length; n++) {
        const row = job.rows[n];
        const todo = list.map(t => t.calloutId).filter(id => !dead.has(id));
        const got = new Map(); // id -> result
        let hit = false, fatal = null;
        row.state = 'posting'; row.detail = `signing in and liking ${plural(todo.length, 'callout')}`; await save();
        for (let attempt = 1; attempt <= 3; attempt++) {
          const left = todo.filter(id => !got.get(id)?.ok && !(got.get(id) && LIKE_CODES[got.get(id).code]));
          if (!left.length) break;
          try {
            await walletTurn(likers[n], async () => { for (let i = 0; i < left.length; i += 50) for (const r of await relayLike(likers[n], left.slice(i, i + 50))) got.set(r.id, r); });
            if (!left.some(id => !got.has(id) || got.get(id).status === 429)) break;
            hit = true;
          } catch (e) {
            const msg = String(e?.message || e);
            if (e.code === 'ACCOUNT_NOT_FOUND') { fatal = NO_ACCOUNT_NOTE; break; }
            const wait = e.code ? 0 : retryWait(msg);
            if (wait) hit = true;
            if (!wait || attempt === 3) { fatal = msg; break; }
            row.detail = `retrying (${attempt + 1}/3)…`; await save();
            await sleep(wait * attempt);
          }
        }
        for (const [id, r] of got) if (!r.ok && LIKE_CODES[r.code] && (r.code === 'CALLOUT_NOT_FOUND' || r.code === 'CALLOUT_MODERATED')) dead.set(id, LIKE_CODES[r.code]);
        const liked = todo.filter(id => got.get(id)?.ok && got.get(id).created).length;
        const already = todo.filter(id => got.get(id)?.ok && !got.get(id).created).length;
        const failed = todo.filter(id => !got.get(id)?.ok);
        const reasons = [...new Set(failed.map(id => { const r = got.get(id); return r ? LIKE_CODES[r.code] || r.error || `HTTP ${r.status}` : fatal || 'not tried'; }))];
        row.results = Object.fromEntries(todo.map(id => [id, got.get(id)?.ok ? (got.get(id).created ? 'liked' : 'already') : 'failed']));
        if (fatal && !liked && !already) { row.state = 'failed'; row.error = fatal; delete row.detail; }
        else {
          row.state = failed.length && !liked && !already ? 'failed' : 'posted';
          row.detail = [liked && `liked ${liked}`, already && `already liked ${already}`, failed.length && `${failed.length} failed`].filter(Boolean).join(' · ') || 'nothing to like';
          if (failed.length) row.error = reasons.join('; '); else delete row.error;
        }
        await save();
        if (hit) pace.hit(); else pace.ok();
        if (n < likers.length - 1) await sleep(pace.gap());
      }
      job.dead = Object.fromEntries(dead);
    } finally { job.done = true; await save(); }
  })());
  return job;
}

// ---------------- follow: every wallet follows every other wallet on pump.fun ----------------
async function runFollow({ tabId, addresses, targets: targetPick, extra: extraIn }) {
  const tpls = (await local.get('pumpTpl')) || {};
  if (!tpls.login || !tpls.post) throw new Error('Connect the pump.fun login first (Callouts tab)');
  if (activeThesis) throw new Error('Another pump.fun job is running. Wait for it to finish.');
  const scoped = (await scopedWallets()).map(w => w.address);
  const all = Array.isArray(addresses) ? scoped.filter(a => addresses.includes(a)) : scoped; // wallets that do the following
  // Focus mode: followers only follow the picked focus wallets. Otherwise everyone follows everyone.
  const focus = Array.isArray(targetPick) ? scoped.filter(a => targetPick.includes(a)) : null;
  // Outside accounts (pasted addresses that aren't wallets in Truth): every follower follows them too.
  const extra = [...new Set((Array.isArray(extraIn) ? extraIn : []).map(a => String(a).trim()).filter(a => b58.isAddress(a) && !scoped.includes(a)))].slice(0, 500);
  const extraSet = new Set(extra);
  if (focus) {
    if (!focus.length && !extra.length) throw new Error('Pick at least 1 wallet or paste an address to get followed');
    if (!all.length) throw new Error('Pick at least 1 wallet to do the following');
    if (!all.some(a => [...focus, ...extra].some(t => t !== a))) throw new Error('Pick a follower that is not the only focus wallet');
  } else if (all.length < 2 && !(all.length >= 1 && extra.length)) throw new Error('Pick at least 2 wallets to follow each other, or paste addresses to follow');
  const goal = [...(focus || all), ...extra]; // who gets followed
  const everyone = [...new Set([...all, ...goal])];
  const s = await settings();
  const selected = await local.get('selected');
  const ids = (await local.get('pumpUserIds')) || {};
  if (!(await tabReady(tabId))) throw new Error('Open pump.fun in this tab and wait for it to load, then try again.');
  const job = { kind: 'follow', focus: !!focus, startedAt: Date.now(), done: false, step: '', rows: everyone.map(a => ({ address: a, state: 'waiting', outside: extraSet.has(a) || undefined, detail: extraSet.has(a) ? 'outside account · gets followed by address' : (focus && goal.includes(a) && !all.includes(a) ? 'focus wallet · ' : '') + (ids[a] ? 'account known' : goal.includes(a) ? 'waiting for account lookup' : 'waiting for its turn') })) };
  const save = () => session.set('job_follow', job);
  await save();
  activeThesis = { token: crypto.randomUUID(), tabId, addresses: new Set([...everyone, selected].filter(Boolean)), templateRe: templateRegex(tpls.login.message), needsAddress: tpls.login.message.includes('{{address}}') };
  const token = activeThesis.token;
  // Follows use their own short gap (not the callout delay). Rate limits are handled by retrying instead.
  const followPace = makePace(FOLLOW_GAP_MS);
  let hitThisRound = false;
  const pause = () => { if (hitThisRound) followPace.hit(); else followPace.ok(); hitThisRound = false; return sleep(followPace.gap()); };
  const done = (await local.get('followDone')) || {}; // address -> wallet addresses it already follows
  const ask = async (msg) => {
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await tabAsk(tabId, msg);
        if (!r?.ok) throw new Error(r?.error || 'The pump.fun tab did not answer. Keep it open.');
        return r;
      } catch (e) {
        const wait = retryWait(e.message);
        if (wait) hitThisRound = true;
        if (!wait || attempt >= 3) throw e;
        if (TAB_GONE.test(e.message) && !(await tabReady(tabId))) throw new Error('Lost the pump.fun tab. If you just reloaded Truth, refresh the pump.fun tab and run it again (finished follows are skipped).');
        await sleep(wait);
      }
    }
  };
  // Wallets that have never signed in to pump.fun have no account there: skip them (no retries) and
  // leave them out as targets, instead of failing with pump.fun's raw error.
  const noAccount = new Set();
  keepAlive((async () => {
    try {
      // Pass 1: learn pump.fun's account id for wallets that will get followed and we haven't seen yet.
      const unknown = goal.filter(a => !ids[a] && !extraSet.has(a)); // outside accounts can't sign in, so they're followed by address
      for (let n = 0; n < unknown.length; n++) {
        const row = job.rows.find(r => r.address === unknown[n]);
        job.step = `Step 1 of 2: looking up pump.fun accounts (${n + 1} of ${unknown.length})`;
        row.state = 'posting'; row.detail = 'signing in to look up its pump.fun account'; await save();
        try {
          const r = await ask({ type: 'replay', login: tpls.login, post: tpls.post, whoami: true, vars: { address: unknown[n] }, jobToken: token });
          if (r.result.userId) { ids[unknown[n]] = r.result.userId; await local.set('pumpUserIds', ids); row.detail = 'account found, waiting for its turn'; }
          else row.detail = 'signed in, but pump.fun gave no account id (will try the wallet address)';
        } catch (e) {
          if (NO_ACCOUNT.test(e.message)) { noAccount.add(unknown[n]); row.state = 'skipped'; row.error = null; row.detail = NO_ACCOUNT_NOTE; await save(); await pause(); continue; }
          row.detail = 'lookup failed: ' + e.message;
        }
        row.state = 'waiting'; await save();
        await pause();
      }
      // Pass 2: each follower follows the others (or only the focus wallets).
      for (let n = 0; n < all.length; n++) {
        const row = job.rows.find(r => r.address === all[n]);
        job.step = `Step 2 of 2: following (${n + 1} of ${all.length})`;
        if (noAccount.has(all[n])) { row.state = 'skipped'; row.error = null; row.detail = NO_ACCOUNT_NOTE; await save(); continue; }
        const others = goal.filter(a => a !== all[n] && !noAccount.has(a));
        if (!others.length) { row.state = 'posted'; row.error = null; row.detail = 'focus wallet, nothing else to follow'; await save(); continue; }
        const already = new Set(done[all[n]] || []);
        const todo = others.filter(a => !already.has(a));
        // Already follows everyone picked: no sign-in needed, move straight on.
        if (!todo.length) { row.state = 'posted'; row.error = null; row.detail = `already following all ${others.length}, skipped`; await save(); continue; }
        row.state = 'posting'; row.detail = `signing in and following ${todo.length}`; await save();
        try {
          const targets = todo.map(a => ids[a] || a);
          const r = await ask({ type: 'replay', login: tpls.login, post: tpls.post, follow: targets, vars: { address: all[n] }, jobToken: token });
          if (r.result.userId && !ids[all[n]]) { ids[all[n]] = r.result.userId; await local.set('pumpUserIds', ids); }
          const failed = r.result.failed || [];
          const failedSet = new Set(failed.map(f => typeof f === 'string' ? f : (f?.target || f?.userId || f?.id || f?.address)).filter(Boolean));
          const ok = todo.filter((a, i) => !failedSet.has(targets[i]) && !failedSet.has(a));
          if (failed.length && failedSet.size < failed.length) ok.length = 0; // couldn't tell which failed: remember none
          done[all[n]] = [...new Set([...already, ...ok])]; await local.set('followDone', done);
          row.detail = `following ${targets.length - failed.length} of ${targets.length}` + (already.size ? ` (${others.length - todo.length} already done)` : '');
          if (failed.length) { row.state = failed.length === targets.length ? 'failed' : 'posted'; row.error = `pump.fun couldn't follow ${failed.length}`; }
          else { row.state = 'posted'; row.error = null; }
        } catch (e) {
          if (NO_ACCOUNT.test(e.message)) { noAccount.add(all[n]); row.state = 'skipped'; row.error = null; row.detail = NO_ACCOUNT_NOTE; }
          else { row.state = 'failed'; row.error = e.message; }
        }
        await save();
        if (n < all.length - 1) await pause();
      }
      // Focus wallets that weren't followers: done once their account is known.
      for (const row of job.rows) if (!all.includes(row.address)) {
        if (extraSet.has(row.address)) { row.state = 'posted'; row.error = null; row.detail = 'outside account · followed by address'; continue; }
        if (ids[row.address]) { row.state = 'posted'; row.detail = 'focus wallet · account found'; }
        else { row.state = 'failed'; row.error = row.detail?.startsWith('lookup failed') ? row.detail : "couldn't find its pump.fun account, follows used the wallet address"; }
      }
      await save();
      try { if (selected) await chrome.tabs.sendMessage(tabId, { type: 'replay', login: tpls.login, post: null, vars: { address: selected }, jobToken: token }); } catch {}
    } finally { activeThesis = null; job.step = ''; job.done = true; await save(); }
  })());
  return job;
}

async function runUnfollow({ tabId, address }) {
  const tpls = (await local.get('pumpTpl')) || {};
  if (!tpls.login || !tpls.post) throw new Error('Connect the pump.fun login first (Callouts tab)');
  if (activeThesis) throw new Error('Another pump.fun job is running. Wait for it to finish.');
  if (!(await scopedWallets()).some(w => w.address === address)) throw new Error('Wallet not found in this group');
  const selected = await local.get('selected');
  const job = { kind: 'unfollow', startedAt: Date.now(), done: false, rows: [{ address, state: 'posting' }] };
  const save = () => session.set('job_follow', job);
  await save();
  activeThesis = { token: crypto.randomUUID(), tabId, addresses: new Set([address, selected].filter(Boolean)), templateRe: templateRegex(tpls.login.message), needsAddress: tpls.login.message.includes('{{address}}') };
  const token = activeThesis.token;
  keepAlive((async () => {
    const row = job.rows[0];
    try {
      const r = await chrome.tabs.sendMessage(tabId, { type: 'replay', login: tpls.login, post: tpls.post, unfollowAll: true, vars: { address }, jobToken: token });
      if (!r?.ok) throw new Error(r?.error || 'The pump.fun tab did not answer. Keep it open.');
      if (r.result.userId) { const ids = (await local.get('pumpUserIds')) || {}; ids[address] = r.result.userId; await local.set('pumpUserIds', ids); }
      { const done = (await local.get('followDone')) || {}; delete done[address]; await local.set('followDone', done); }
      row.detail = r.result.followingBefore ? `unfollowed ${r.result.unfollowed} of ${r.result.followingBefore}` : 'wasn\'t following anyone';
      if (r.result.unfollowFailed) { row.state = r.result.unfollowed ? 'posted' : 'failed'; row.error = `pump.fun refused ${r.result.unfollowFailed}`; } else row.state = 'posted';
    } catch (e) { row.state = 'failed'; row.error = e.message; }
    try { if (selected && selected !== address) await chrome.tabs.sendMessage(tabId, { type: 'replay', login: tpls.login, post: null, vars: { address: selected }, jobToken: token }); } catch {}
    activeThesis = null; job.done = true; await save();
  })());
  return job;
}

// ---------------- like: picked wallets like one callout on pump.fun ----------------
// The callout is either a pasted link (id known) or "<owner wallet>'s callout on <mint>", which the first
// wallet to sign in looks up; every later wallet reuses that id.
// "View as poster": switch pump.fun to the wallet that posted a callout, open that callout (exactly
// like switching wallets and clicking it yourself), then switch back. Only the posting wallet, and at most
// SELF_VIEW_MAX times per callout (you + a friend who shares the wallet).
const SELF_VIEW_MAX = 2;
async function runSelfView({ tabId, owner, mint, calloutId }) {
  const tpls = (await local.get('pumpTpl')) || {};
  if (!tpls.login) throw new Error('Connect the pump.fun login first (Callouts tab)');
  if (activeThesis) throw new Error('Another pump.fun job is running. Wait for it to finish.');
  if (!(mint && b58.isAddress(mint))) throw new Error('Open the coin on pump.fun or paste the callout link');
  if (calloutId != null && !/^[\w-]{4,80}$/.test(String(calloutId))) throw new Error('That callout link looks wrong');
  const scoped = (await scopedWallets()).map(w => w.address);
  if (!scoped.includes(owner)) throw new Error('Pick the wallet of yours that posted the callout');
  const key = owner + ':' + (calloutId || mint);
  const viewed = (await local.get('selfViewed')) || [];
  if (viewed.filter(k => k === key).length >= SELF_VIEW_MAX) throw new Error(`This wallet already opened this callout ${SELF_VIEW_MAX} times. That's the most allowed from the poster.`);
  if (!(await tabReady(tabId))) throw new Error('Open pump.fun in this tab and wait for it to load, then try again.');
  const selected = await local.get('selected');
  const token = crypto.randomUUID();
  activeThesis = { token, tabId, addresses: new Set([owner, selected].filter(Boolean)), templateRe: templateRegex(tpls.login.message), needsAddress: tpls.login.message.includes('{{address}}') };
  try {
    await local.set('selected', owner); await broadcastAccount();
    const r = await tabAsk(tabId, { type: 'replay', login: tpls.login, post: null, vars: { address: owner, mint }, jobToken: token });
    if (!r?.ok) throw new Error(r?.error || 'The pump.fun tab did not answer. Keep it open.');
    await chrome.tabs.update(tabId, { url: calloutId ? `https://pump.fun/callouts/${mint}/${calloutId}` : `https://pump.fun/coin/${mint}` });
    await sleep(1500);
    if (!(await tabReady(tabId))) throw new Error('The callout page did not load');
    await sleep(6000); // give the page time to load the callout like a normal visit
    await local.set('selfViewed', [...viewed, key].slice(-2000));
  } finally {
    if (selected && selected !== owner) {
      await local.set('selected', selected); await broadcastAccount();
      try { if (await tabReady(tabId)) await tabAsk(tabId, { type: 'replay', login: tpls.login, post: null, vars: { address: selected, mint }, jobToken: token }, 30000); } catch {}
    }
    activeThesis = null;
  }
  return { ok: true };
}

async function runLike({ tabId, mint, owner, calloutId, addresses }) {
  const tpls = (await local.get('pumpTpl')) || {};
  if (!tpls.login || !tpls.post) throw new Error('Connect the pump.fun login first (Callouts tab)');
  if (activeThesis) throw new Error('Another pump.fun job is running. Wait for it to finish.');
  if (calloutId != null && !/^[\w-]{4,80}$/.test(String(calloutId))) throw new Error('That callout link looks wrong');
  if (!calloutId && !(owner && b58.isAddress(owner) && mint && b58.isAddress(mint))) throw new Error('Pick whose callout to like, or paste a callout link');
  const scoped = (await scopedWallets()).map(w => w.address);
  const likers = scoped.filter(a => (addresses || []).includes(a));
  if (!likers.length) throw new Error('Tick at least 1 wallet to do the liking');
  if (!(await tabReady(tabId))) throw new Error('Open pump.fun in this tab and wait for it to load, then try again.');
  const selected = await local.get('selected');
  const ids = (await local.get('pumpUserIds')) || {};
  const job = { kind: 'like', startedAt: Date.now(), done: false, mint: mint || null, owner: owner || null, calloutId: calloutId || null, rows: likers.map(a => ({ address: a, state: 'waiting' })) };
  const save = () => session.set('job_like', job);
  await save();
  activeThesis = { token: crypto.randomUUID(), tabId, addresses: new Set([...likers, selected].filter(Boolean)), templateRe: templateRegex(tpls.login.message), needsAddress: tpls.login.message.includes('{{address}}') };
  const token = activeThesis.token;
  const pace = makePace(FOLLOW_GAP_MS);
  keepAlive((async () => {
    try {
      for (let n = 0; n < likers.length; n++) {
        const row = job.rows[n];
        row.state = 'posting'; row.detail = 'signing in and liking'; await save();
        let hit = false;
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const like = { calloutId: job.calloutId, mint: job.mint, owners: [ids[job.owner], job.owner].filter(Boolean) };
            const r = await tabAsk(tabId, { type: 'replay', login: tpls.login, post: tpls.post, like, vars: { address: likers[n] }, jobToken: token });
            if (!r?.ok) throw new Error(r?.error || 'The pump.fun tab did not answer. Keep it open.');
            if (r.result.calloutId && !job.calloutId) job.calloutId = r.result.calloutId;
            if (r.result.ownerId && job.owner && !ids[job.owner]) { ids[job.owner] = r.result.ownerId; await local.set('pumpUserIds', ids); }
            row.state = 'posted'; delete row.error;
            row.detail = r.result.created === false ? 'already liked it' : 'liked';
            break;
          } catch (e) {
            const msg = String(e?.message || e);
            const wait = retryWait(msg);
            row.error = msg;
            if (wait) hit = true;
            if (!wait || attempt === 3) { row.state = 'failed'; break; }
            row.detail = `retrying (${attempt + 1}/3)…`; await save();
            await sleep(wait * attempt);
            if (TAB_GONE.test(msg) && !(await tabReady(tabId))) { row.state = 'failed'; row.error = 'The pump.fun tab was closed or left the site'; break; }
          }
        }
        await save();
        // No callout to like: no point signing in the rest.
        if (row.state === 'failed' && /no live callout|tab was closed/i.test(row.error || '')) {
          for (const r2 of job.rows.slice(n + 1)) { r2.state = 'skipped'; r2.error = 'Skipped: ' + row.error; }
          break;
        }
        if (hit) pace.hit(); else pace.ok();
        if (n < likers.length - 1) await sleep(pace.gap());
      }
      try { if (selected) await chrome.tabs.sendMessage(tabId, { type: 'replay', login: tpls.login, post: null, vars: { address: selected }, jobToken: token }); } catch {}
    } finally { activeThesis = null; job.done = true; await save(); }
  })());
  return job;
}

// ---------------- buy: same coin from many wallets at once ----------------
const RESERVE_LAMPORTS = 12_000_000n; // keep ~0.012 SOL for fees + token account

async function balances(rpcUrl, addresses) {
  const out = {};
  await Promise.all(chunk(addresses, 100).map(async (part) => {
    const r = await S.rpc(rpcUrl, 'getMultipleAccounts', [part, { encoding: 'base64', dataSlice: { offset: 0, length: 0 }, commitment: 'confirmed' }], 3, true);
    part.forEach((a, i) => { out[a] = String(r.value[i]?.lamports ?? 0); });
  }));
  return out;
}

// When several wallets buy at the same moment, every transaction is quoted at the same starting price,
// but whichever lands later pays the price after the others' buys. With normal slippage those later buys
// fail on-chain with pump.fun error 6002 (TooMuchSolRequired). So each wallet gets extra room for the SOL
// the rest of the bundle can push in ahead of it. Price on the bonding curve grows with (V+x)^2/V^2; the
// curve's smallest virtual SOL reserve (30) is used, which overestimates the move and so never undershoots.
const BUNDLE_SLIP_CAP_PCT = 100;
function bundleSlippagePct(basePct, othersLamports) {
  const x = Number(othersLamports) / 1e9;
  if (!(x > 0)) return basePct;
  const impactPct = (((30 + x) / 30) ** 2 - 1) * 100;
  return Math.min(BUNDLE_SLIP_CAP_PCT, Math.round((basePct + impactPct) * 10) / 10);
}

// Your own accounts a trade may touch: both possible accounts for the coin, and wrapped SOL. Worked out while the
// transaction is being built, so the check adds no waiting. Also the coin's bonding curve.
const ownAccs = new Map();
function ownAccounts(wallet, mint) {
  const k = wallet + ':' + mint; let p = ownAccs.get(k);
  if (!p) {
    if (ownAccs.size > 3000) ownAccs.clear();
    p = Promise.all([S.getAta(wallet, mint, S.TOKEN_2022_PROGRAM), S.getAta(wallet, mint, S.TOKEN_PROGRAM), S.getAta(wallet, WSOL_MINT), curveOf(mint)]).then(([a, b, wsol, curve]) => ({ coin: [a, b], wsol, curve }));
    ownAccs.set(k, p); p.catch(() => ownAccs.delete(k));
  }
  return p;
}
const curveOfs = new Map();
function curveOf(mint) { let p = curveOfs.get(mint); if (!p) { p = S.findProgramAddress([new TextEncoder().encode('bonding-curve'), b58.decode(mint)], PUMP_PROGRAM).then(x => x[0]); curveOfs.set(mint, p); } return p; }
const toLam = (sol) => BigInt(Math.max(0, Math.round(Number(sol) * 1e9)) || 0);
// Reads every step of a trade (lib/pack.js) and, at the same time, test-runs it. Refuses on a bad step, on a test run
// that doesn't say what happens to this wallet, and when it costs more than maxCost (SOL).
async function vetTrade(s, tx, { side, route, wallet, own, prio, sideFee, maxCost, preLamports }) {
  const cut = checkTradeTx(tx, { side, route, wallet, own, prio: toLam(prio), sideFee });
  const run = async (pre) => simulateSol(s.rpc, tx, wallet, pre ?? balances(s.rpc, [wallet]).then(b => b[wallet]), own);
  let sim = await run(preLamports);
  // The balance may have moved since it was read: before refusing, check again against a fresh one.
  if (preLamports != null && !sim.error && -sim.solChange > maxCost) sim = await run(null);
  if (sim.error) throw new Error(sim.error);
  if (-sim.solChange > maxCost) throw new Error(side === 'buy' ? `Refused: would spend ${(-sim.solChange).toFixed(4)} SOL` : `Refused: ${side} would cost ${(-sim.solChange).toFixed(4)} SOL`);
  // PumpPortal's cut of a sell is 0.5%. More than 2% of what the sell brings in is not a fee.
  if (cut > FEE_ROOM && Number(cut) > 0.02 * (sim.solChange * 1e9 + Number(cut))) throw new Error(`Safety check: ${route} takes ${(Number(cut) / 1e9).toFixed(4)} SOL of this sell. Nothing was signed or sent.`);
  if (side === 'buy' && !sim.gotCoin) throw new Error('Refused: the test run shows none of the coin arriving in this wallet');
  return sim;
}
async function prepareBuy(s, address, mint, lamports, slipOverride, preLamports, ask) {
  const seed = await seedFor(address);
  const slip = slipOverride ?? Number(s.slippagePct);
  const [{ tx: raw, route }, own] = await Promise.all([(ask ? ask() : buildBuyTx({ route: s.buyRoute, wallet: address, mint, lamports, slippagePct: slip, priorityFeeSol: Number(s.buyPriorityFeeSol), jupKey: s.jupKey })), ownAccounts(address, mint)]);
  // Most SOL it may take: the buy + slippage + fees. On the bonding curve the same limit is also written into the buy.
  const maxLossSol = Number(lamports) / 1e9 * (1 + slip / 100) + Number(s.buyPriorityFeeSol) + 0.015;
  const tx = route === 'PumpPortal' ? capBuys(raw, a => a === address ? toLam(maxLossSol) : null, own.curve).tx : raw;
  await vetTrade(s, tx, { side: 'buy', route, wallet: address, own, prio: s.buyPriorityFeeSol, sideFee: BigInt(lamports) / 100n + FEE_ROOM, maxCost: maxLossSol, preLamports });
  const { message } = S.splitTx(tx);
  const signed = S.applySignature(tx, address, await K.sign(seed, message));
  return { signed, route };
}
// PumpPortal answers one wallet at a time. All are still asked at once, but after the first answers prove what differs
// between wallets, the rest are filled in from them (lib/fill.js). Every filled-in buy gets the same checks as any other.
function fillBuys(s, mint, rows, slip) {
  if (s.buyRoute !== 'pumpportal' || rows.length < 3) return null;
  return buyFill(rows, (wallet, lamports, signal) => buildBuyTx({ route: 'pumpportal', wallet, mint, lamports, slippagePct: slip ?? Number(s.slippagePct), priorityFeeSol: Number(s.buyPriorityFeeSol), signal }), { mint, pump: PUMP_PROGRAM });
}
async function buyFilled(s, mint, row, fill, slip, pre) {
  const f = !row.tries && fill?.get(row.address);
  try { return await prepareBuy(s, row.address, mint, BigInt(row.lamports), slip, pre, f?.ask); }
  catch (e) { if (!f?.filled() || /^Safety check/.test(e.message) || priceMoved(e.message)) throw e; return prepareBuy(s, row.address, mint, BigInt(row.lamports), slip, pre); }   // filled in but didn't pass: ask for its own
}
async function buyOne(s, address, mint, lamports) {
  const { signed, route } = await prepareBuy(s, address, mint, lamports);
  const signature = await S.sendRawTx(s.rpc, signed);
  await S.waitForConfirm(s.rpc, signature);
  return { signature, route };
}

async function tokenBalances(rpcUrl, mint, addresses) {
  const out = {};
  await Promise.all(addresses.map(async (a) => {
    const r = await S.rpc(rpcUrl, 'getTokenAccountsByOwner', [a, { mint }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
    let raw = 0n, decimals = 0;
    for (const acc of r.value) { const t = acc.account.data.parsed.info.tokenAmount; raw += BigInt(t.amount); decimals = t.decimals; }
    out[a] = { raw: raw.toString(), decimals };
  }));
  return out;
}

// Test-runs a trade in ONE request: the wallet's SOL before is the balance read a moment ago (or one being read right
// now), and the same answer shows who owns the wallet and its coin account afterwards. A wallet missing from the
// answer is an error, never a pass.
async function simulateSol(rpcUrl, tx, address, preLamports, own) {
  let str = ''; for (const b of tx) str += String.fromCharCode(b);
  const addresses = [address, ...own.coin];
  const [sim, pre] = await Promise.all([S.rpc(rpcUrl, 'simulateTransaction', [btoa(str), { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed', accounts: { encoding: 'base64', addresses } }]), preLamports]);
  if (sim?.value?.err) {
    const logs = (sim.value.logs || []).filter(l => /error|failed|insufficient/i.test(l)).slice(-2).join(' · ');
    return { error: 'Simulation failed: ' + (logs || JSON.stringify(sim.value.err)) };
  }
  const [after, ...coins] = sim?.value?.accounts || [];
  if (!after || !Number.isFinite(Number(after.lamports)) || pre == null) return { error: 'Your RPC didn\'t say what this trade does to the wallet, so it wasn\'t signed. Try again.' };
  if (after.owner !== S.SYSTEM_PROGRAM) throw new Error('Safety check: this transaction would hand the wallet to another program. Nothing was signed or sent.');
  let gotCoin = false;
  for (const c of coins) {
    if (!c || !TOKEN_PROGRAMS.has(c.owner)) continue;
    const acc = parseTokenAccount(c.data?.[0], address);
    if (!acc) throw new Error('Safety check: this transaction would hand the wallet\'s coin account to someone else. Nothing was signed or sent.');
    if (acc.amount > 0n) gotCoin = true;
  }
  return { solChange: (Number(after.lamports) - Number(pre)) / 1e9, gotCoin };
}
async function prepareSell(s, address, mint, pct, tokenRaw, exactTokens, preLamports) {
  const seed = await seedFor(address);
  const [{ tx, route }, own] = await Promise.all([buildBuyTx({ side: 'sell', route: s.buyRoute, wallet: address, mint, pct, tokenRaw, exactTokens, slippagePct: Number(s.slippagePct), priorityFeeSol: Number(s.buyPriorityFeeSol), jupKey: s.jupKey }), ownAccounts(address, mint)]);
  // A sell should never cost more SOL than fees.
  const sim = await vetTrade(s, tx, { side: 'sell', route, wallet: address, own, prio: s.buyPriorityFeeSol, sideFee: FEE_ROOM, maxCost: Number(s.buyPriorityFeeSol) + 0.01, preLamports });
  const { message } = S.splitTx(tx);
  const signed = S.applySignature(tx, address, await K.sign(seed, message));
  return { signed, route, solChange: sim.solChange };
}

// Bundle trades: build, check and sign every wallet's transaction first, then send them all at the
// same moment so they land together instead of whenever each wallet's API calls happen to finish.
const priceMoved = (m) => /0x177[123]\b|"Custom":600[123]\b|TooMuchSolRequired|TooLittleSolReceived|SlippageToleranceExceeded/.test(String(m));
// A quote that is already out of date when it is checked (the coin is moving, or other wallets got in first)
// is quoted again instead of failing the wallet.
async function prepareRetry(s, prepare, row) {
  for (;;) {
    try { return await prepare(row); }
    catch (e) {
      if (!priceMoved(e.message)) throw e;
      if ((row.tries = (row.tries || 0) + 1) > 3) throw new Error(`The price kept moving past your ${s.slippagePct}% slippage (tried ${row.tries - 1} times). Raise slippage in Settings, or trade from fewer wallets at once.`);
      await sleep(150 * row.tries);
    }
  }
}
// One bad transaction stops the whole job: whoever wrote it wrote the others too.
const STOPPED = 'Not sent: another wallet\'s transaction failed the safety check, so the rest were stopped';
async function fireTogether(s, job, save, prepare, doneState) {
  const rows = job.rows.filter(r => r.state === 'waiting');
  for (const r of rows) r.state = 'preparing';
  await save();
  const ready = []; let stop = null;
  await Promise.all(rows.map(async (row) => {
    try { ready.push({ row, p: await withTimeout(prepareRetry(s, prepare, row), 25000, 'Building the trade took too long (over 25s). Try again.') }); }
    catch (e) { row.state = 'failed'; row.error = e.message; if (isSafety(e)) stop = e; }
  }));
  if (stop) { for (const { row } of ready) { row.state = 'failed'; row.error = STOPPED; } job.note = stop.message; await save(); return; }
  for (const { row } of ready) row.state = job.side === 'sell' ? 'selling' : 'buying';
  await save();
  // Already simulated during prepare, so skip the second preflight check and send at once.
  await Promise.all(ready.map(async ({ row, p }) => {
    try { row.signature = await S.sendRawTx(s.rpc, p.signed, { skipPreflight: true, maxRetries: 0 }); row.route = p.route; if (p.solChange != null) row.solChange = p.solChange; }
    catch (e) { row.state = 'failed'; row.error = e.message; }
  }));
  await save();
  // One status check for every wallet per tick (was one RPC call per wallet every 800ms, which tripped the
  // RPC's rate limit and marked landed buys as failed), and keep re-sending until each one lands.
  let saving = null;
  const saveSoon = () => { saving ||= Promise.resolve().then(() => { saving = null; return save(); }); };
  await S.confirmMany(s.rpc, ready.filter(({ row }) => row.signature).map(({ row, p }) => ({ signature: row.signature, signed: p.signed, row })), {
    onDone: (e, err) => { if (err) { e.row.state = 'failed'; e.row.error = err.message; } else e.row.state = doneState; saveSoon(); },
  });
  await save();
}

// Sells don't wait for each other: every wallet's sell is sent the moment it is built and checked, instead
// of holding all of them until the slowest wallet is ready. One status check per tick covers every wallet
// still open, and each signed sell is re-sent until it lands.
// A trade only counts as running while this page is actually running it. The job is kept in the tab's
// session storage, which outlives a reload; a reload (or the browser killing the tab's work) mid-trade left
// it marked unfinished forever, so every later trade was refused with "A trade is already running". A job
// from an earlier page load, or one stuck for 3 minutes, is now closed instead, with its unfinished wallets
// marked to be checked on Solscan.
const RUN_ID = crypto.randomUUID();
async function tradeFree() {
  const cur = await session.get('job_buy');
  if (!cur || cur.done) return;
  if (cur.run === RUN_ID && Date.now() - (cur.startedAt || 0) < 180000) throw new Error('A trade is already running. Wait for it to finish.');
  for (const r of cur.rows || []) if (!['sold', 'bought', 'failed', 'skipped', 'done', 'launched'].includes(r.state)) { r.state = 'failed'; r.error = r.signature ? 'Unknown: the page was reloaded before this confirmed. Check Solscan.' : 'Not sent: the page was reloaded first'; }
  cur.done = true; cur.stale = true;
  await session.set('job_buy', cur);
}
// Runs at page load: a trade cut off by a reload is closed now, so take profit and stop loss don't wait on it forever.
// A launch that had already been sent is followed until it lands (or can't any more) and gets its dashboard,
// stop loss and take profit as if the page had stayed open.
setTimeout(async () => {
  try {
    const job = await session.get('job_buy'); if (!job || job.done || job.run === RUN_ID) return;
    if (job.side === 'launch' && job.plan && ['sending', 'after', 'sharing'].includes(job.stage) && job.rows[0]?.signature) await launchRecover(job); else await tradeFree();
  } catch (e) { console.warn('job clean-up', e); }
}, 0);
async function launchRecover(job) {
  job.run = RUN_ID; job.stage = job.stage === 'sending' ? 'sending' : 'after';
  const save = () => session.set('job_buy', job), s = await settings(); await save();
  const sigs = [...new Set(job.rows.map(r => r.signature).filter(Boolean))], until = Math.max((job.sentAt || job.startedAt) + 90000, Date.now() + 10000); let st = new Map();
  for (;;) {
    try { const v = (await S.rpc(s.rpc, 'getSignatureStatuses', [sigs, { searchTransactionHistory: true }])).value; st = new Map(sigs.map((x, i) => [x, v[i]])); } catch {}
    const open = sigs.some(x => { const q = st.get(x); return !q || (!q.err && q.confirmationStatus === 'processed'); });
    if (!open || Date.now() > until) break;
    await sleep(1500);
  }
  const ok = (r) => { const q = st.get(r.signature); return !!q && !q.err && q.confirmationStatus !== 'processed'; }, landed = ok(job.rows[0]);
  for (const r of job.rows) {
    if (['bought', 'failed', 'skipped'].includes(r.state)) continue;
    if (r.signature && ok(r)) r.state = 'bought';
    else { r.state = 'failed'; r.error = r.signature ? 'Didn\'t land' : landed ? 'Not sent: the page was reloaded first. Do it from the dashboard.' : 'Launch didn\'t go through'; }
  }
  if (!landed) job.error = 'The launch bundle didn\'t land. Check Solscan before launching again.';
  await launchFinish(job);
}
// Each kind of trade starts one at a time. The job is only saved after the balances are read, so two requests that
// came in during that moment (a double click, or a click while an auto-sell was starting) used to both go out.
const starting = new Set();
async function startOnce(kind, fn) { if (starting.has(kind)) throw new Error('A trade is already running. Wait for it to finish.'); starting.add(kind); try { return await fn(); } finally { starting.delete(kind); } }
// Auto-sells: one tab at a time, held until that sell is done. Returns null when another tab has it.
function autoSell(fn) {
  if (!globalThis.navigator?.locks) return fn();
  return new Promise((res, rej) => navigator.locks.request('truth-auto-sell', { ifAvailable: true }, async (l) => {
    if (!l) return res(null);
    const j = await fn(); res(j);
    for (const end = Date.now() + 180000; j && Date.now() < end;) { const c = await session.get('job_buy'); if (!c || c.done || c.startedAt !== j.startedAt) break; await sleep(300); }
  }).catch(rej));
}
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what)), ms))]);
async function fireEach(s, job, save, prepare, doneState) {
  const rows = job.rows.filter(r => r.state === 'waiting');
  for (const r of rows) r.state = 'preparing';
  await save();
  let saving = null;
  const saveSoon = () => { saving ||= new Promise(r => setTimeout(r, 120)).then(() => { saving = null; return save(); }); };
  const open = new Map(); let pending = rows.length;
  // Every wallet's trade is quoted at the same starting price, but the ones that land first move it. A wallet
  // whose quote is then out of date fails with pump.fun error 6002 on a buy (0x1772, "too much SOL required")
  // or 6003 on a sell (0x1773), in the safety check or on-chain. That is not a real failure: the trade is
  // quoted again at the new price and sent again, up to 3 times. A re-quoted buy spends the same SOL for
  // fewer tokens; a re-quoted sell takes less SOL for the same tokens.
  const moved = priceMoved;
  let stop = false;
  const fire = async (row) => {
    for (;;) {
      try {
        if (stop) throw new Error(STOPPED);
        const p = await withTimeout(prepare(row), 25000, 'Building the trade took too long (over 25s). Try again.');
        if (stop) throw new Error(STOPPED);
        row.state = job.side === 'sell' ? 'selling' : 'buying'; row.route = p.route; if (p.solChange != null) row.solChange = p.solChange;
        row.signature = await S.sendRawTx(s.rpc, p.signed, { skipPreflight: true, maxRetries: 0 });
        open.set(row.signature, { row, signed: p.signed, at: Date.now(), resent: Date.now() });
        return;
      } catch (e) {
        if (isSafety(e)) { stop = true; job.note = e.message; }
        if (moved(e.message) && (row.tries = (row.tries || 0) + 1) <= 3) { row.state = 'preparing'; row.note = 'Price moved, quoting again'; saveSoon(); await sleep(120 * row.tries); continue; }
        row.state = 'failed'; row.error = moved(e.message) ? `The price kept moving past your ${s.slippagePct}% slippage (tried ${row.tries} times). Raise slippage in Settings, or trade from fewer wallets at once.` : e.message;
        return;
      }
    }
  };
  for (const row of rows) fire(row).finally(() => { pending--; saveSoon(); });
  const hardStop = Date.now() + 150000;
  while ((pending > 0 || open.size) && Date.now() < hardStop) {
    await sleep(open.size ? 250 : 60);
    const sigs = [...open.keys()];
    for (let i = 0; i < sigs.length; i += 256) {
      let r;
      try { r = await S.rpc(s.rpc, 'getSignatureStatuses', [sigs.slice(i, i + 256)]); } catch { continue; }
      sigs.slice(i, i + 256).forEach((sig, k) => {
        const st = r.value[k], e = open.get(sig);
        if (!st || !e) return;
        if (st.err && moved(JSON.stringify(st.err)) && (e.row.tries = (e.row.tries || 0) + 1) <= 3) {   // landed after the others and missed its price: quote again
          open.delete(sig); e.row.state = 'preparing'; e.row.note = 'Price moved, quoting again'; pending++; fire(e.row).finally(() => { pending--; saveSoon(); }); saveSoon();
        }
        else if (st.err) { e.row.state = 'failed'; e.row.error = moved(JSON.stringify(st.err)) ? `The price kept moving past your ${s.slippagePct}% slippage (tried ${e.row.tries} times). Raise slippage in Settings, or trade from fewer wallets at once.` : 'Transaction failed on-chain: ' + JSON.stringify(st.err); open.delete(sig); saveSoon(); }
        else if (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized') { e.row.state = doneState; open.delete(sig); saveSoon(); }
      });
    }
    const now = Date.now();
    for (const [sig, e] of open) {
      if (now - e.at > 60000) { e.row.state = 'failed'; e.row.error = 'Not confirmed within 60s — check Solscan before retrying'; open.delete(sig); saveSoon(); }
      else if (now - e.resent >= 1500) { e.resent = now; S.sendRawTx(s.rpc, e.signed, { skipPreflight: true, maxRetries: 0 }).catch(() => {}); }
    }
  }
  for (const r of rows) if (!['failed', 'skipped', doneState].includes(r.state)) { r.state = 'failed'; r.error ||= r.signature ? 'Unknown: not confirmed in time. Check Solscan.' : 'Timed out'; }
  if (saving) await saving;
  await save();
}

// ---------------- wallets that never sell ----------------
// Some wallets must never sell or move a coin out: above all the wallet that launched it, since a sell from
// the dev wallet shows on pump.fun as "dev sold" and kills the chart. Two kinds of lock:
//   list   wallets you lock yourself; they never sell or send out any coin
//   auto   (on by default) the coin's creator wallet, if it is one of yours, never sells that coin
// Every sell path checks here: Sell, stop loss / take profit, gather (as a source, or as the wallet that sells).
async function sellLocks() { const l = (await local.get('sellLocks')) || {}; return { list: Array.isArray(l.list) ? l.list : [], auto: l.auto !== false }; }
async function lockedFor(s, mint) {
  const L = await sellLocks(), out = new Map(L.list.map(a => [a, 'Locked: never sells']));
  if (L.auto && b58.isAddress(mint)) {
    let c = cdCreator.get(mint);
    if (c === undefined) { try { await cdPrice(s, mint); } catch {} c = cdCreator.get(mint) ?? null; if (c == null) cdCreator.set(mint, null); }
    if (c) out.set(c, 'Dev wallet of this coin: never sells');
  }
  return out;
}
// Sell all, biggest bag first. On the bonding curve, sells are joined 4 wallets to a transaction and 16 to a Jito
// bundle, so they land in one block in exactly this order with nobody in between; more wallets follow in the next
// bundle the moment the last one is seen. Graduated coins, or a bundle that doesn't get in, are sold one by one in
// the same order, each sent just after the one before. Every sell is "100% of what's there", so nothing can sell twice.
async function sellBigFirst(s, job, save, mint, bal, ready) {
  const waiting = () => job.rows.filter(r => r.state === 'waiting');
  const onCurve = await ready.curve;
  if (onCurve && waiting().length > 1) {
    try { await sellBundles(s, job, save, mint, bal, waiting(), ready); }
    catch (e) { if (isSafety(e)) throw e; console.warn('bundled sell not used', e); job.note = e.message; for (const r of job.rows) if (r.state === 'preparing') r.state = 'waiting'; }
  }
  const rest = waiting(); if (!rest.length) return;
  await save();
  // PumpPortal first: free Jupiter only answers about one wallet a second. It is the backup when the coin has graduated.
  const quick = { ...s, buyRoute: 'pumpportal' };
  const prep = async (row) => {
    const go = (x) => prepareSell(x, row.address, mint, 100, BigInt(row.tokenRaw), undefined, bal[row.address]);
    try { return await go(quick); } catch (e) { if (isSafety(e) || onCurve !== false || priceMoved(e.message)) throw e; return go({ ...s, buyRoute: 'jupiter' }); }
  };
  const gates = new Map(rest.map(r => { let open; const p = new Promise(x => { open = x; }); return [r.address, { p, open }]; }));
  gates.get(rest[0].address).open();
  await fireEach(s, job, save, async (row) => {
    const i = rest.indexOf(row), next = () => { const n = rest[i + 1]; if (n) setTimeout(gates.get(n.address).open, 80); };
    try { const out = await prep(row); await Promise.race([gates.get(row.address).p, sleep(2500)]); return out; }
    finally { next(); }
  }, 'sold');
  // A wallet whose joined sell landed late, after it was handed over to be sold alone, did sell.
  const late = rest.filter(r => r.state === 'failed' && r.joinSig);
  if (late.length) {
    const st = await S.rpc(s.rpc, 'getSignatureStatuses', [late.map(r => r.joinSig)]).then(x => x.value).catch(() => []);
    late.forEach((r, k) => { if (st[k] && !st[k].err) { r.state = 'sold'; r.signature = r.joinSig; delete r.error; } });
    await save();
  }
}
// Is the coin still on pump.fun's bonding curve? One small read. (cdPrice also waits for a SOL price from Jupiter,
// which could hold a sell up for seconds.) true, false, or null when the read failed. Notes the creator too.
async function curveOpen(s, mint) {
  try {
    const [curve] = await S.findProgramAddress([new TextEncoder().encode('bonding-curve'), b58.decode(mint)], PUMP_PROGRAM);
    const v = (await S.rpc(s.rpc, 'getMultipleAccounts', [[curve], { encoding: 'base64', commitment: 'confirmed' }], 3, true))?.value?.[0];
    const d = v?.data?.[0] ? Uint8Array.from(atob(v.data[0]), c => c.charCodeAt(0)) : null;
    if (!d || d.length < 49 || d[48] !== 0) return false;
    if (d.length >= 81) cdCreator.set(mint, b58.encode(d.slice(49, 81)));
    return true;
  } catch { return null; }
}
// PumpPortal answers one wallet at a time (about 0.07s each), so 20 wallets used to wait well over a second before
// anything was sent. Two wallets' sells of a coin only differ in the wallet and its token account, so two are asked
// for and the rest are filled in from them. That is proven each time: the first sell, filled in for the second
// wallet, must match PumpPortal's own second sell byte for byte. If it doesn't, every wallet is asked for as before.
const SELL_TPL_MS = 15000, sellTpl = new Map();
const oneSell = (s, mint, wallet) => buildBuyTx({ side: 'sell', route: 'pumpportal', wallet, mint, pct: 100, slippagePct: Number(s.slippagePct), priorityFeeSol: 0.00001 }).then(x => x.tx);
async function sellAtas(s, mint, wallets) { if (!cdMintInfo.get(mint)) await cdHoldings(s, mint, wallets.slice(0, 1), true); const prog = cdMintInfo.get(mint).prog; return Promise.all(wallets.map(w => S.getAta(w, mint, prog))); }
function sellTemplate(s, mint, wallets) {
  const c = sellTpl.get(mint); if (c && Date.now() - c.at < SELL_TPL_MS) return c.p;
  const p = (async () => {
    const [a, b] = wallets, [ta, tb, [aa, ab]] = await Promise.all([oneSell(s, mint, a), oneSell(s, mint, b), sellAtas(s, mint, [a, b])]);
    return { got: { [a]: ta, [b]: tb }, tx: ta, wallet: a, ata: aa, same: sameTx(swapKeys(ta, new Map([[a, b], [aa, ab]])), tb) };
  })();
  sellTpl.set(mint, { at: Date.now(), p }); p.catch(() => sellTpl.delete(mint));
  return p;
}
async function allSells(s, mint, wallets) {
  const t = wallets.length > 2 ? await sellTemplate(s, mint, wallets).catch(() => null) : null;
  if (!t?.same) return Promise.all(wallets.map(w => t?.got[w] || oneSell(s, mint, w)));
  const atas = await sellAtas(s, mint, wallets);
  return wallets.map((w, i) => t.got[w] || swapKeys(t.tx, new Map([[t.wallet, w], [t.ata, atas[i]]])));
}
let tipSeen = { at: 0, p: null };
const quickTip = () => { if (!tipSeen.p || Date.now() - tipSeen.at > 15000) tipSeen = { at: Date.now(), p: autoTip() }; return Promise.race([tipSeen.p, sleep(700).then(() => TIP_FALLBACK)]); };
// Called on the first NUKE click, so the slow lookups are already done by the second. Signs and sends nothing.
async function sellWarm({ mint, addresses }) {
  if (!b58.isAddress(mint)) return false;
  const s = await settings(), list = (addresses || []).filter(a => b58.isAddress(a));
  wakeHelper(); quickTip().catch(() => {}); if (list.length > 2) sellTemplate(s, mint, list.slice(0, 2)).catch(() => {});
  S.rpc(s.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }]).catch(() => {});
  return true;
}
async function sellBundles(s, job, save, mint, bal, rows, ready) {
  for (const r of rows) r.state = 'preparing'; save();
  const [built, { value }, tip] = await Promise.all([allSells(s, mint, rows.map(r => r.address)), ready.hash.then(h => h || S.rpc(s.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }])), quickTip()]);
  const richest = (list) => list.reduce((x, y) => BigInt(bal[y.address] || 0) > BigInt(bal[x.address] || 0) ? y : x).address;
  const groups = [], prio = Math.min(1_000_000, Math.max(0, Math.round(Number(s.buyPriorityFeeSol) * 1e9)) || 0);
  for (let i = 0; i < rows.length;) {
    const g = { rows: [], sent: [], signed: [] };
    while (i < rows.length && g.signed.length < 4) {
      let k = Math.min(4, rows.length - i), part, tx;
      for (;; k--) { part = rows.slice(i, i + k); tx = mergeTxs(built.slice(i, i + k), richest(part), prio); if (tx.length <= TX_MAX) break; if (k === 1) throw new Error('A sell is too big to bundle'); }
      try { checkSellTx(tx, { mint, wallets: part.map(r => r.address) }); }
      catch (e) {
        sellTpl.delete(mint);   // never reuse these answers
        // A sell that is bad on its own stops everything. One that is fine alone but can't be joined goes one by one.
        for (let n = 0; n < k; n++) checkTradeTx(built[i + n], { side: 'sell', route: 'PumpPortal', wallet: part[n].address, own: await ownAccounts(part[n].address, mint), sideFee: FEE_ROOM });
        throw new Error('These sells can\'t be joined: ' + e.message.replace(/^Safety check: /, ''));
      }
      let out = withBlockhash(tx, value.blockhash); const { signerKeys, message } = S.splitTx(out);
      for (const a of signerKeys) out = S.applySignature(out, a, await K.sign(await seedFor(a), message));
      g.signed.push(out); g.sent.push({ signature: firstSig(out), signed: out, rows: part }); g.rows.push(...part); i += k;
    }
    const payer = richest(g.rows), { message } = S.compileMessage(payer, [S.ix.solTransfer(payer, JITO_TIP_ACCOUNT, tip)], value.blockhash);
    g.bundle = [...g.signed, S.serializeTx(message, [await K.sign(await seedFor(payer), message)])]; groups.push(g);
  }
  // Test run of the first bundle (the biggest bags); the later ones sell at whatever price is left after it.
  const v = await simBundle(s, groups[0].bundle, true);
  if (!v) throw new Error('Couldn\'t test the bundle');
  const bad = v.transactionResults.find(x => x.err); if (bad || v.summary !== 'succeeded') throw new Error('Test run failed: ' + JSON.stringify(bad?.err || v.summary).slice(0, 120));
  // Jito alone gets the first 0.9s (nobody can get in between). If it hasn't landed by then, the very same signed
  // transactions also go out through the RPC. Same signature, so each can only land once however it gets there.
  const land = async (g) => {
    const t0 = Date.now(); let jito = 0, direct = 0; g.open = [...g.sent];
    for (const e of g.sent) for (const r of e.rows) { r.state = 'selling'; r.signature = r.joinSig = e.signature; r.route = 'biggest first'; } save();
    while (g.open.length && Date.now() - t0 < 6000) {
      const now = Date.now();
      if (now - jito > 1000 && g.open.length === g.sent.length) { jito = now; sendJitoBundle(g.bundle).catch(() => {}); }
      if (now - t0 > 900 && now - direct > 700) { direct = now; for (const e of g.open) S.sendRawTx(s.rpc, e.signed, { skipPreflight: true, maxRetries: 0 }).catch(() => {}); }
      await sleep(120);
      const open = g.open, st = await S.rpc(s.rpc, 'getSignatureStatuses', [open.map(e => e.signature)]).then(x => x.value).catch(() => null);
      if (st) { g.bad = [...(g.bad || []), ...open.filter((e, k) => st[k]?.err)]; g.open = open.filter((e, k) => !st[k]); if (!g.open.length || g.bad.length) g.seen?.(); }
    }
    const lost = new Set([...g.open, ...(g.bad || [])]);
    for (const e of lost) for (const r of e.rows) { r.state = 'waiting'; r.signature = null; }
    if (lost.size) job.note = 'Some joined sells didn\'t get in, so those wallets were sold one by one, biggest first.';
    g.sent = g.sent.filter(e => !lost.has(e)); if (g.sent.length) await settleSells(s, g, save);
  };
  const runs = [];
  for (const g of groups) { const seen = new Promise(r => { g.seen = r; }); runs.push(land(g)); if (g !== groups.at(-1)) await Promise.race([seen, sleep(1600)]); }
  await Promise.all(runs);
}
// Waits for a sell bundle to be confirmed and reads what each wallet really got.
async function settleSells(s, g, save) {
  await S.confirmMany(s.rpc, g.sent.map(e => ({ signature: e.signature, e })), { timeoutMs: 60000, onDone: (x, err) => { for (const r of x.e.rows) { if (err) { r.state = 'failed'; r.error = err.message; } else r.state = 'sold'; } save(); } });
  await Promise.all(g.sent.map(async (e) => {
    for (let i = 0; i < 4; i++) {
      const tx = await S.rpc(s.rpc, 'getTransaction', [e.signature, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]).catch(() => null);
      if (tx?.meta) { const keys = tx.transaction.message.accountKeys; for (const r of e.rows) { const k = keys.indexOf(r.address); if (k >= 0) r.solChange = (tx.meta.postBalances[k] - tx.meta.preBalances[k]) / 1e9; } return; }
      await sleep(500);
    }
  }));
  await save();
}
// race: ask both RPCs at once and take the first clean pass, instead of trying the second only after the first gives up.
// The public RPC only test-runs a bundle, so its copy carries random bytes where the signatures go: nobody can send it.
const blankSigs = (t) => { const x = Uint8Array.from(t); crypto.getRandomValues(x.subarray(1, 1 + x[0] * 64)); return x; };
async function simBundle(s, signed, race = false) {
  const enc = (list) => list.map(t => { let x = ''; for (const c of t) x += String.fromCharCode(c); return btoa(x); });
  const params = (list) => [{ encodedTransactions: enc(list) }, { skipSigVerify: true, replaceRecentBlockhash: true, preExecutionAccountsConfigs: signed.map(() => null), postExecutionAccountsConfigs: signed.map(() => null) }];
  const ask = async (url) => {
    try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'simulateBundle', params: params(url === DRY_RPC ? signed.map(blankSigs) : signed) }), signal: AbortSignal.timeout(race ? 2500 : 4000) }); const v = (await r.json())?.result?.value; if (v?.transactionResults) return v; } catch {}
    return null;
  };
  const urls = [...new Set([s.rpc, DRY_RPC])];
  if (race) {
    const all = urls.map(ask), clean = (v) => v && v.summary === 'succeeded' && !v.transactionResults.some(x => x.err);
    try { return await Promise.any(all.map(async (p) => { const v = await p; if (!clean(v)) throw 0; return v; })); } catch { return (await Promise.all(all)).find(Boolean) || null; }
  }
  for (const url of urls) { const v = await ask(url); if (v) return v; }
  return null;
}
const runSell = (m) => startOnce('sell', () => runSellNow(m));
async function runSellNow({ mint, addresses, pct, slippagePct, route, raws, order }) {
  await tradeFree();
  if (!b58.isAddress(mint)) throw new Error('That isn\'t a valid coin address');
  if (!addresses.length) throw new Error('Pick at least one wallet');
  pct = Number(pct);
  if (!(pct > 0 && pct <= 100)) throw new Error('Percent must be 1–100');
  const s = { ...(await settings()), ...(slippagePct ? { slippagePct } : {}), ...(route ? { buyRoute: route } : {}) };
  // Every wallet's bag in one or two batched requests (was one request per wallet).
  const fastToks = async () => { const h = await cdHoldings(s, mint, addresses, true); return Object.fromEntries(addresses.map(a => [a, { raw: h.holdings[a] || '0', decimals: h.decimals }])); };
  // Biggest first: everything the bundle needs is read at the same time as the bags.
  const ready = order === 'big' ? { curve: curveOpen(s, mint), hash: S.rpc(s.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }]).catch(() => null) } : null;
  if (ready) quickTip().catch(() => {});
  const [bal, toks] = await Promise.all([balances(s.rpc, addresses), fastToks().catch(() => tokenBalances(s.rpc, mint, addresses))]);
  const job = { side: 'sell', pct, mint, run: RUN_ID, startedAt: Date.now(), done: false, rows: [] };
  if (ready) await ready.curve;   // also tells us the coin's creator, so the dev wallet lock needs no extra read
  const locked = await lockedFor(s, mint);
  if (addresses.every(a => locked.has(a))) throw new Error(addresses.length === 1 ? locked.get(addresses[0]) : 'Every wallet picked is locked and never sells');
  for (const a of addresses) {
    const t = toks[a];
    // raws: sell this exact amount from the wallet (capped at what it holds) instead of a percent of its bag.
    const want = raws?.[a] != null ? BigInt(raws[a]) : null;
    const tokenRaw = want != null ? (want > BigInt(t.raw) ? BigInt(t.raw) : want) : BigInt(t.raw) * BigInt(Math.round(pct * 100)) / 10000n;
    const row = { address: a, tokenRaw: tokenRaw.toString(), decimals: t.decimals, state: 'waiting', ...(want != null && tokenRaw < BigInt(t.raw) ? { exact: true } : {}) };
    if (locked.has(a)) { row.state = 'skipped'; row.error = locked.get(a); }
    else if (tokenRaw === 0n) { row.state = 'skipped'; row.error = 'Holds none of this coin'; }
    else if (BigInt(bal[a]) < 3_000_000n) { row.state = 'skipped'; row.error = 'Needs ~0.003 SOL for fees'; }
    job.rows.push(row);
  }
  const big = order === 'big' && pct === 100;
  if (big) { job.rows = job.rows.filter(r => r.tokenRaw !== '0'); if (!job.rows.length) throw new Error('None of those wallets hold this coin'); job.order = 'big'; job.rows.sort((x, y) => { const a = BigInt(x.tokenRaw), c = BigInt(y.tokenRaw); return a > c ? -1 : a < c ? 1 : 0; }); }
  const save = () => session.set('job_buy', job);
  await save();
  keepAlive((async () => {
    try { if (big) await sellBigFirst(s, job, save, mint, bal, ready); else await fireEach(s, job, save, (row) => prepareSell(s, row.address, mint, row.exact ? 100 : pct, BigInt(row.tokenRaw), row.exact ? Number(row.tokenRaw) / 10 ** row.decimals : undefined, bal[row.address]), 'sold'); }
    catch (e) { for (const r of job.rows) if (!['sold', 'failed', 'skipped'].includes(r.state)) { r.state = 'failed'; r.error = e.message; } }
    job.done = true; await save(); cdKick(); await logTrade(job);
  })());
  return job;
}

const runBuy = (m) => startOnce('buy', () => runBuyNow(m));
async function runBuyNow({ mint, addresses, mode, amount, route, amounts, fast }) {
  await tradeFree();
  if (!b58.isAddress(mint)) throw new Error('That isn\'t a valid coin address');
  if (!addresses.length) throw new Error('Pick at least one wallet');
  const s = { ...(await settings()), ...(route ? { buyRoute: route } : {}) };
  // Amounts typed in SOL are known already, so the buys are asked for while the balances are being read.
  let early = null;
  if (mode !== 'pct') try { early = fillBuys(s, mint, addresses.map(a => ({ address: a, lamports: S.toRaw(String(amounts?.[a] ?? amount), 9) })).filter(r => r.lamports >= 1_000_000n)); } catch {}
  const bal = await balances(s.rpc, addresses);
  const job = { side: 'buy', mint, run: RUN_ID, startedAt: Date.now(), done: false, rows: [] };
  for (const a of addresses) {
    const have = BigInt(bal[a]);
    let lamports;
    if (mode === 'pct') {
      const pct = Number(amount);
      if (!(pct > 0 && pct <= 100)) throw new Error('Percent must be 1–100');
      lamports = have > RESERVE_LAMPORTS ? (have - RESERVE_LAMPORTS) * BigInt(Math.round(pct * 100)) / 10000n : 0n;
    } else lamports = S.toRaw(String(amounts?.[a] ?? amount), 9); // amounts: its own SOL amount per wallet (split buys)
    const row = { address: a, lamports: lamports.toString(), state: 'waiting' };
    if (lamports < 1_000_000n) { row.state = 'skipped'; row.error = 'Less than 0.001 SOL to spend'; }
    else if (lamports + RESERVE_LAMPORTS > have) { row.state = 'skipped'; row.error = `Not enough SOL (has ${S.fromRaw(have, 9)})`; }
    job.rows.push(row);
  }
  const save = () => session.set('job_buy', job);
  await save();
  keepAlive((async () => {
    // fast (Dare): each wallet's buy goes out the moment it is built, instead of all landing together.
    const fill = early || fillBuys(s, mint, job.rows.filter(r => r.state === 'waiting').map(r => ({ address: r.address, lamports: BigInt(r.lamports) })));
    try { await (fast ? fireEach(s, job, save, (row) => buyFilled(s, mint, row, fill, (row.tries || 0) >= 2 ? Math.max(Number(s.slippagePct), Math.min(60, Number(s.slippagePct) * 2)) : undefined, bal[row.address]), 'bought') : fireTogether(s, job, save, (row) => buyFilled(s, mint, row, fill, undefined, bal[row.address]), 'bought')); }
    catch (e) { for (const r of job.rows) if (!['bought', 'failed', 'skipped'].includes(r.state)) { r.state = 'failed'; r.error = e.message; } }
    job.done = true; await save(); cdKick(); await logTrade(job);
  })());
  return job;
}


// ---------------- launch split: fund fresh sniper wallets from the dev wallet ----------------
// Makes N new wallets, saves their keys, and funds them from the dev wallet in one transaction with uneven
// amounts (the split dev buy) plus fees. The launch screen then ticks them as snipers so they buy in the
// launch bundle. The split is kept so the holdings disclosure for X can list every wallet.
async function launchSplit({ dev, ticker, count, totalSol, spreadPct, password }) {
  ticker = String(ticker || '').replace(/^\$/, '').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 10) || 'LAUNCH';
  const n = Math.floor(Number(count));
  if (!(n >= 1 && n <= 20)) throw new Error('Use 1 to 20 wallets');
  if (!b58.isAddress(dev)) throw new Error('Pick the dev wallet first');
  const total = S.toRaw(String(totalSol), 9);
  if (total / BigInt(n) < 1_000_000n) throw new Error('That is less than 0.001 SOL per wallet');
  const BUFFER = RESERVE_LAMPORTS + 3_000_000n; // fees + token account, on top of each buy
  const s = await settings();
  const have = BigInt((await balances(s.rpc, [dev]))[dev] || 0);
  const need = total + BUFFER * BigInt(n) + 10_000_000n;
  if (have < need) throw new Error(`Dev wallet has ${S.fromRaw(have, 9)} SOL, needs ${S.fromRaw(need, 9)} SOL to fund these`);

  // Keys are saved before any SOL moves, so no funds land in a wallet Truth can't sign for.
  const keys = await unlock(password);
  const g = await groupsInfo();
  const made = [];
  for (let i = 0; i < n; i++) {
    const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const seed = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).slice(16);
    const address = b58.encode(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
    let k = i + 1, name = `$${ticker} ${k}`;
    while (keys.some(x => x.name === name)) name = `$${ticker} ${++k}`;
    keys.push({ name, address, seed: b58.encode(seed) });
    made.push({ name, address });
  }
  await saveVault(password, keys);
  const map = (await local.get('walletGroups')) || {};
  for (const w of made) map[w.address] = g.has(dev, g.active) ? g.active : g.map[dev] || g.active;
  await local.set('walletGroups', map);

  const j = Math.max(0, Math.min(90, Number(spreadPct) || 0)) / 100;
  const wts = made.map(() => 1 + (Math.random() * 2 - 1) * j), sum = wts.reduce((a, b) => a + b, 0);
  const amts = wts.map(x => BigInt(Math.floor(Number(total) * x / sum)));
  amts[0] += total - amts.reduce((a, b) => a + b, 0n);

  const seed = await seedFor(dev);
  const ixs = [S.ix.setCuLimit(1000 + 450 * n)];
  if (s.priorityMicroLamports > 0) ixs.push(S.ix.setCuPrice(BigInt(s.priorityMicroLamports)));
  made.forEach((w, i) => ixs.push(S.ix.solTransfer(dev, w.address, amts[i] + BUFFER)));
  const { value } = await S.rpc(s.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }]);
  const { message } = S.compileMessage(dev, ixs, value.blockhash);
  const tx = S.serializeTx(message, [await K.sign(seed, message)]);
  if (tx.length > 1232) throw new Error('Too many wallets for one transaction. Use fewer.');
  const signature = await S.sendRawTx(s.rpc, tx);
  await S.waitForConfirm(s.rpc, signature);

  const split = { dev, ticker, at: Date.now(), signature, wallets: made.map((w, i) => ({ ...w, lamports: amts[i].toString() })) };
  await local.set('launchSplit', split);
  await logActivity({ kind: 'send', at: Date.now(), from: dev, asset: { kind: 'SOL', mint: null }, label: `$${ticker} launch split`, per: '0', decimals: 9, recipients: made.map(w => w.address), notSent: [], signatures: [signature], error: null });
  return { ...(await state()), split };
}

// ---------------- launch + snipe: create a coin and buy it first ----------------
// The create and the first buys go out as ONE Jito bundle: they land in the same block, in this order,
// or not at all, so no outside sniper can get in between. A bundle holds at most 5 transactions:
// the dev's create (+ dev buy) and up to 4 more, each holding up to 4 wallets' buys. Any more wallets buy right after it lands.
const JITO_ENGINES = ['mainnet', 'ny.mainnet', 'amsterdam.mainnet', 'frankfurt.mainnet', 'tokyo.mainnet', 'slc.mainnet'].map(h => `https://${h}.block-engine.jito.wtf/api/v1/bundles`);
// Wallets that fit in the launch block: a bundle is 5 transactions, one is the create, the others hold 4 buys each.
// A KOL who signs on his own page needs a transaction to himself. Wallets past the limit buy right after the block.
const BLOCK0_MAX = 16, BLOCK0_MAX_KOL = 12;
const BLOCK0_ROOM = (l) => l + l * 3n / 100n + RESERVE_LAMPORTS; // buy + pump.fun's block 0 fee and PumpPortal's fee + fees/token account
const KOL_SIGN_MS = 42000;                // how long the KOL has to sign; a Solana transaction expires after about a minute
const SHARE_ATA_RENT = 2_200_000n;        // token account rent the dev pays per wallet it sends the bag to
const DEV_CAP_PCT = 20n;
const BLOCK0_CAP_PCT = 20n;               // most a block 0 buy may pay over its amount. Nothing can get in between, so this only covers fees and rounding
const TIP_API = 'https://truth-kol-room.vercel.app/api/tip';
const TIP_MIN = 3_000_000n, TIP_MAX = 10_000_000n, TIP_FALLBACK = 5_000_000n;
// Live tip: 1.5x what 99% of landed Jito tips are paying right now, kept between 0.003 and 0.01 SOL.
async function autoTip() {
  try {
    const r = await fetch(TIP_API, { cache: 'no-store', signal: AbortSignal.timeout(5000) }), j = await r.json();
    if (!r.ok || !(j.p99 > 0)) throw new Error('no tip data');
    const t = BigInt(Math.ceil(j.p99 * 1.5 * 1e9 / 1e5) * 1e5);
    return t < TIP_MIN ? TIP_MIN : t > TIP_MAX ? TIP_MAX : t;
  } catch { return TIP_FALLBACK; }
}
const DEV_CREATE_RESERVE = 30_000_000n;   // ~0.03 SOL for creating the coin's accounts + fees

// On the website, pump.fun refuses uploads (and Jito refuses bundles) sent straight from the page, so both go
// through a small Truth helper on Vercel. The extension talks to pump.fun and Jito directly.
const LAUNCH_HELPER = 'https://truth-launchpad-helper.vercel.app/api';
const VIA_HELPER = /web/.test(chrome.runtime.getManifest?.().version || '');
// A sleeping helper takes a moment to start. This wakes it early, so the first bundle isn't the one that waits.
const wakeHelper = () => { if (VIA_HELPER) fetch(`${LAUNCH_HELPER}/jito`, { cache: 'no-store', signal: AbortSignal.timeout(8000) }).catch(() => {}); };
async function helperPost(path, body, what) {
  let r;
  try { r = await fetch(`${LAUNCH_HELPER}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }); }
  catch (e) { throw new Error(`Couldn't reach the Truth launch helper for the ${what} (${e.message})`); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `${what} failed (HTTP ${r.status})`);
  return j;
}
async function uploadMetadata({ name, symbol, description, twitter, telegram, website, image }) {
  if (VIA_HELPER) {
    if (!/^data:image\//.test(image || '')) throw new Error('Add an image for the coin');
    return (await helperPost('ipfs', { image, name, symbol, description: description || '', twitter, telegram, website }, 'image upload')).metadataUri;
  }
  const m = /^data:([^;]+);base64,(.*)$/.exec(image || '');
  if (!m) throw new Error('Add an image for the coin');
  const bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
  if (bytes.length > 3_000_000) throw new Error('Image is too big (keep it under 3 MB)');
  const fd = new FormData();
  fd.append('file', new Blob([bytes], { type: m[1] }), 'image.' + (m[1].split('/')[1] || 'png'));
  fd.append('name', name); fd.append('symbol', symbol); fd.append('description', description || '');
  if (twitter) fd.append('twitter', twitter);
  if (telegram) fd.append('telegram', telegram);
  if (website) fd.append('website', website);
  fd.append('showName', 'true');
  let res;
  try { res = await fetch('https://pump.fun/api/ipfs', { method: 'POST', body: fd, signal: AbortSignal.timeout(30000) }); }
  catch (e) { throw new Error('Couldn\'t upload the coin image to pump.fun (' + e.message + ')'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.metadataUri) throw new Error('pump.fun image upload failed' + (j.message || j.error ? ': ' + (j.message || j.error) : ` (HTTP ${res.status})`));
  return j.metadataUri;
}

async function sendJitoBundle(txs) {
  const encoded = txs.map(t => b58.encode(t));
  if (VIA_HELPER) return (await helperPost('jito', { txs: encoded }, 'Jito bundle')).bundleId;
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sendBundle', params: [encoded] });
  // Same bundle to several regions: whichever leader is up next gets it. Duplicates are ignored.
  const results = await Promise.allSettled(JITO_ENGINES.map(async (url) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(8000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error?.message || `HTTP ${r.status}`);
    return j.result;
  }));
  const ok = results.find(r => r.status === 'fulfilled');
  if (!ok) throw new Error('Jito refused the bundle: ' + (results[0].reason?.message || 'no response'));
  return ok.value;
}

const firstSig = (tx) => { const { sigOffset } = S.splitTx(tx); return b58.encode(tx.slice(sigOffset, sigOffset + 64)); };
const solToLamports = (x, what) => { try { return S.toRaw(String(x ?? '').trim() || '0', 9); } catch { throw new Error(`${what}: enter an amount in SOL`); } };

// Sends shares of the dev wallet's bag to other wallets: creates each wallet's token account (dev pays), moves
// the tokens, and tops the wallet up with a little SOL so it can sell later. 5 wallets per transaction.
async function launchShare(s, job, dev, mint, rows, gasLamports, save) {
  let bag = 0n, info = null;
  for (let i = 0; i < 12 && bag === 0n; i++) {
    try { const h = await cdHoldings(s, mint, [dev]); bag = BigInt(h.holdings[dev] || 0); info = cdMintInfo.get(mint); } catch {}
    if (bag === 0n) await sleep(700);
  }
  if (bag === 0n || !info) throw new Error('The dev wallet holds none of the coin, so there is nothing to send');
  const devAta = await S.getAta(dev, mint, info.prog);
  const bal = await balances(s.rpc, rows.map(r => r.address));
  for (const r of rows) { r.tokenRaw = (bag * BigInt(r.bps) / 10000n).toString(); r.decimals = info.decimals; r.topup = (r.ext ? 0n : gasLamports > BigInt(bal[r.address] || 0) ? gasLamports - BigInt(bal[r.address] || 0) : 0n).toString(); r.state = 'buying'; }
  await save();
  const seed = await seedFor(dev);
  const { value } = await S.rpc(s.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }]);
  const entries = [];
  for (const batch of chunk(rows.filter(r => BigInt(r.tokenRaw) > 0n), 5)) {
    const ixs = [S.ix.setCuLimit(15000 + 45000 * batch.length)];
    if (s.priorityMicroLamports > 0) ixs.push(S.ix.setCuPrice(BigInt(s.priorityMicroLamports)));
    for (const r of batch) {
      const ata = await S.getAta(r.address, mint, info.prog);
      ixs.push(S.ix.createAtaIdempotent(dev, ata, r.address, mint, info.prog));
      ixs.push(S.ix.transferChecked(devAta, mint, ata, dev, BigInt(r.tokenRaw), info.decimals, info.prog));
      if (BigInt(r.topup) > 0n) ixs.push(S.ix.solTransfer(dev, r.address, BigInt(r.topup)));
    }
    const { message } = S.compileMessage(dev, ixs, value.blockhash);
    const signed = S.serializeTx(message, [await K.sign(seed, message)]);
    if (signed.length > 1232) throw new Error('Share transaction too large');
    let signature;
    try { signature = await S.sendRawTx(s.rpc, signed); }
    catch (e) { for (const r of batch) { r.state = 'failed'; r.error = e.message; } continue; }
    for (const r of batch) { r.signature = signature; r.route = 'sent from dev'; }
    entries.push({ signature, signed, batch });
  }
  await save();
  await S.confirmMany(s.rpc, entries, { timeoutMs: 60000, onDone: (e, err) => { for (const r of e.batch) { if (err) { r.state = 'failed'; r.error = err.message; } else r.state = 'bought'; } save(); } });
}

// Plays the whole launch against the live chain, in order, without sending it. Every buy has to succeed and no wallet
// may spend more than its amount + ceiling + account rent and fees, or the launch stops here with nothing spent.
const DRY_RPC = 'https://solana-rpc.publicnode.com';
async function dryRun(s, signed, rows, mint, tip) {
  const toB64 = (t) => { let x = ''; for (const c of t) x += String.fromCharCode(c); return btoa(x); };
  const who = signed.map(t => S.splitTx(t).signerKeys.filter(a => a !== mint)), cfg = who.map(addresses => ({ encoding: 'base64', addresses }));
  const params = (list) => [{ encodedTransactions: list.map(toB64) }, { skipSigVerify: true, replaceRecentBlockhash: true, preExecutionAccountsConfigs: cfg, postExecutionAccountsConfigs: cfg }];
  let v = null;
  for (const url of [...new Set([s.rpc, DRY_RPC])]) {
    try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'simulateBundle', params: params(url === DRY_RPC ? signed.map(blankSigs) : signed) }), signal: AbortSignal.timeout(7000) }); v = (await r.json())?.result?.value || null; } catch { v = null; }
    if (v?.transactionResults) break;
  }
  if (!v?.transactionResults) throw new Error('Couldn\'t test the launch before sending it, so nothing was sent. Try again in a few seconds.');
  const failed = v.transactionResults.find(x => x.err);
  if (failed || v.summary !== 'succeeded' || v.transactionResults.length !== signed.length) {
    const e = JSON.stringify(failed?.err || v.summary), log = (failed?.logs || []).filter(l => /Error|insufficient|failed/i.test(l)).slice(-1)[0] || '';
    throw new Error(`The test run failed, so nothing was sent: ${/insufficient/i.test(e + log) ? 'a wallet doesn\'t have enough SOL' : (e + ' ' + log).slice(0, 180)}`);
  }
  v.transactionResults.forEach((x, n) => (x.preExecutionAccounts || []).forEach((a, j) => {
    const row = rows.find(q => q.address === who[n][j]); if (!row || !a || !x.postExecutionAccounts?.[j]) return;
    const spent = BigInt(a.lamports) - BigInt(x.postExecutionAccounts[j].lamports), max = BigInt(row.lamports) * 120n / 100n + (row.role === 'dev' ? tip + DEV_CREATE_RESERVE : RESERVE_LAMPORTS);
    if (spent > max) throw new Error(`The test run shows ${row.address.slice(0, 4)}… spending ${S.fromRaw(spent, 9)} SOL, more than it should. Nothing was sent.`);
  }));
}
// After landing: the coin's very first transactions on-chain must be this bundle, in order and in one block.
async function proveFirst(s, mint, sigs) {
  for (let i = 0; i < 6; i++) {
    const list = await S.rpc(s.rpc, 'getSignaturesForAddress', [mint, { limit: 1000, commitment: 'confirmed' }]).catch(() => null);
    const old = (list || []).slice().reverse().slice(0, sigs.length);
    if (list?.length >= 1000) return null; // too busy to see back to the start
    if (old.length === sigs.length && sigs.every(x => list.some(y => y.signature === x))) return { ok: old.every((x, n) => x.signature === sigs[n]) && new Set(old.map(x => x.slot)).size === 1, slot: old[0].slot };
    await sleep(1500);
  }
  return null;
}
// Follow-up buys: watches for the launch at 'processed' (the first moment an RPC can see it, about a second before
// 'confirmed') and sends the pre-signed groups right then, and again until they land. If bots already pushed the price
// past the ceiling the buys are skipped instead of chasing. Wallets left 'waiting' use the normal buy path.
const JITO_TIP_ACCOUNT = 'ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt';
async function launchChase(s, job, save, createSig, groups, watching, quiet) {
  const statuses = async (sigs) => { try { return (await S.rpc(s.rpc, 'getSignatureStatuses', [sigs])).value; } catch { return sigs.map(() => null); } };
  for (;;) {
    const [x] = await statuses([createSig]);
    if (x?.err) return;
    if (x) break;
    if (!watching()) return;
    await sleep(150);
  }
  job.seen = Date.now();
  const all = groups.flatMap(g => g.sent);
  for (const e of all) for (const r of e.rows) { r.state = 'buying'; r.signature = e.signature; r.route = 'right behind · Jito'; }
  save();
  const open = new Set(all); let lastSend = 0, rpcSent = false;
  while (open.size && Date.now() - job.seen < 9000) {
    if (Date.now() - lastSend > 1100 && Date.now() - job.seen < 5000) { lastSend = Date.now(); for (const g of groups) if (g.sent.every(e => open.has(e))) quiet(g.bundle); }
    // Bundles not in after 2.5s: also send the same transactions the ordinary way. Same signature, so no double buys.
    if (!rpcSent && Date.now() - job.seen > 2500) { rpcSent = true; for (const e of open) S.sendRawTx(s.rpc, e.tx, { skipPreflight: false, maxRetries: 2 }).catch(() => {}); }
    await sleep(200);
    const list = [...open], st = await statuses(list.map(e => e.signature));
    list.forEach((e, i) => {
      const x = st[i]; if (!x || (!x.err && x.confirmationStatus === 'processed')) return;
      open.delete(e);
      for (const r of e.rows) { r.state = x.err ? 'failed' : 'bought'; if (x.err) r.error = /6002/.test(JSON.stringify(x.err)) ? PRICE_RAN : 'Transaction failed on-chain: ' + JSON.stringify(x.err); }
      save();
    });
  }
  // Whatever is left: skipped if the price ran, otherwise handed to the normal path once these can no longer land.
  for (const e of open) {
    let str = ''; for (const c of e.tx) str += String.fromCharCode(c);
    const sim = await S.rpc(s.rpc, 'simulateTransaction', [btoa(str), { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: false, commitment: 'processed' }]).catch(() => null);
    const why = JSON.stringify(sim?.value?.err || '');
    e.next = /6002/.test(why) ? 'skip' : 'wait';
  }
  const wait = [...open].filter(e => e.next === 'wait');
  for (const e of open) if (e.next === 'skip') for (const r of e.rows) { r.state = 'skipped'; r.error = PRICE_RAN; r.signature = null; }
  if (wait.length) {
    // The ordinary send may still land until its blockhash runs out, so wait that out before buying again.
    await S.confirmMany(s.rpc, wait.map(e => ({ signature: e.signature, signed: e.tx, e })), { timeoutMs: 60000, onDone: (x, err) => { for (const r of x.e.rows) { if (!err) r.state = 'bought'; else if (/6002/.test(err.message)) { r.state = 'skipped'; r.error = PRICE_RAN; } else { r.state = 'failed'; r.error = err.message; } } save(); } });
  }
  await save();
}
const PRICE_RAN = 'Skipped: the price ran past your slippage before this buy got in, so nothing was spent. Buy it from the dashboard if you still want it.';

const runLaunch = (m) => startOnce('launch', () => runLaunchNow(m));
async function runLaunchNow(msg) {
  await tradeFree();
  const name = String(msg.name || '').trim(), symbol = String(msg.symbol || '').trim().replace(/^\$/, '');
  if (!name) throw new Error('Give the coin a name');
  if (!symbol) throw new Error('Give the coin a ticker');
  if (name.length > 32) throw new Error('Name is too long (32 characters max)');
  if (symbol.length > 10) throw new Error('Ticker is too long (10 characters max)');
  const dev = msg.dev;
  if (!b58.isAddress(dev)) throw new Error('Pick the wallet that launches the coin');
  const devLamports = solToLamports(msg.devBuySol, 'Dev buy');
  const tipLamports = String(msg.tipSol ?? '').trim() ? solToLamports(msg.tipSol, 'Jito tip') : await autoTip();
  if (tipLamports < 1_000_000n) throw new Error('Jito tip must be at least 0.001 SOL');
  const snipers = (msg.snipers || []).filter(x => x.address !== dev).map(x => ({ address: x.address, lamports: solToLamports(x.sol, 'Snipe amount'), block0: !!x.block0 }));
  if (new Set(snipers.map(x => x.address)).size !== snipers.length) throw new Error('A wallet is listed twice');
  for (const x of snipers) if (x.lamports < 1_000_000n) throw new Error('Each sniper wallet needs at least 0.001 SOL to spend');
  // Wallets that get a share of the dev's bag (tokens sent from the dev wallet once the coin exists).
  // ext: an address that isn't one of your wallets (pasted on the launch plan). It gets tokens only: no SOL for fees,
  // and it stays off the coin dashboard and take profit, since Truth can't sell from it.
  const shares = (msg.shares || []).filter(x => x.address !== dev && b58.isAddress(x.address)).map(x => ({ address: x.address, bps: Math.round(Number(x.pct) * 100), ext: !!x.ext })).filter(x => x.bps > 0);
  if (new Set(shares.map(x => x.address)).size !== shares.length) throw new Error('A wallet is listed twice');
  if (shares.some(x => snipers.some(y => y.address === x.address))) throw new Error('A wallet can either get a share of the dev bag or buy, not both');
  if (shares.reduce((t, x) => t + x.bps, 0) > 10000) throw new Error('The shares add up to more than 100% of the dev bag');
  if (shares.length && devLamports < 1_000_000n) throw new Error('Set a dev buy: the shares are sent out of the dev wallet\'s bag');
  // Optional: one KOL wallet buys with its own SOL in the launch block, right behind the dev. If it isn't one of
  // the wallets in Truth, its owner signs the buy in their own wallet through the private link (kol/room.js).
  let kol = null;
  if (msg.kol?.address) {
    const address = String(msg.kol.address).trim();
    if (!b58.isAddress(address)) throw new Error('The KOL wallet isn\'t a valid address');
    if (address === dev) throw new Error('The KOL wallet is the dev wallet');
    if (snipers.some(x => x.address === address) || shares.some(x => x.address === address)) throw new Error('The KOL wallet is also picked in the wallet list. Use it in one place.');
    kol = { address, lamports: solToLamports(msg.kol.sol, 'KOL buy'), ext: !((await session.get('keys')) || []).some(k => k.address === address), room: msg.kol.room };
    if (kol.lamports < 1_000_000n) throw new Error('The KOL buy must be at least 0.001 SOL');
  }
  const want0 = snipers.filter(x => x.block0), room0 = kol ? (kol.ext ? BLOCK0_MAX_KOL : BLOCK0_MAX - 1) : BLOCK0_MAX;
  const block0 = want0.slice(0, room0), after = [...want0.slice(room0), ...snipers.filter(x => !x.block0)];
  const gasLamports = solToLamports(msg.gasSol ?? '0.005', 'SOL for fees');
  if (gasLamports > 100_000_000n) throw new Error('SOL for fees per wallet is capped at 0.1');
  const tpPct = String(msg.takeProfitPct ?? '').trim() === '' ? 0 : Number(msg.takeProfitPct);
  if (!(tpPct >= 0)) throw new Error('Take profit must be a number (percent)');
  if (tpPct > 0) { const cur = await tpGet(); if (tpLive(cur)) throw new Error(`Take profit is still watching $${cur.symbol}. Stop it first.`); }

  const slPct = String(msg.stopLossPct ?? '').trim() === '' ? 0 : Number(msg.stopLossPct);
  if (slPct && !(slPct >= 10 && slPct < 100)) throw new Error('Stop loss must be between 10 and 99 (percent)');

  const s = await settings();
  const bal = await balances(s.rpc, [dev, ...snipers.map(x => x.address), ...(kol ? [kol.address] : [])]);
  const devNeed = devLamports + tipLamports * BigInt(1 + Math.ceil(after.length / 16)) + DEV_CREATE_RESERVE + BigInt(shares.length) * SHARE_ATA_RENT + BigInt(shares.filter(x => !x.ext).length) * gasLamports;
  if (BigInt(bal[dev]) < devNeed) throw new Error(`The dev wallet needs about ${S.fromRaw(devNeed, 9)} SOL (has ${S.fromRaw(BigInt(bal[dev]), 9)})`);
  for (const x of block0) if (BigInt(bal[x.address]) < BLOCK0_ROOM(x.lamports)) throw new Error(`${x.address.slice(0, 4)}… needs ${S.fromRaw(BLOCK0_ROOM(x.lamports), 9)} SOL for its block 0 buy (has ${S.fromRaw(BigInt(bal[x.address]), 9)}). Block 0 is all-or-nothing, so fix it or untick it.`);

  if (kol) {
    const need = kol.lamports * 11n / 10n + RESERVE_LAMPORTS;
    if (BigInt(bal[kol.address]) < need) throw new Error(`The KOL wallet needs about ${S.fromRaw(need, 9)} SOL (has ${S.fromRaw(BigInt(bal[kol.address]), 9)})`);
    if (kol.ext) await pingKol(kol.room, kol.address);
  }

  // The coin's address: a pasted one (e.g. a vanity CA made on Etch) or a fresh random one.
  let mintSeed, mint;
  if (String(msg.mintKey || '').trim()) {
    let kp;
    try { kp = await K.mintKeypairFromSecret(msg.mintKey); } catch (e) { throw new Error('Custom CA: ' + e.message); }
    mintSeed = kp.seed; mint = kp.address;
    if (msg.mintAddr && msg.mintAddr !== mint) throw new Error('Custom CA: the key doesn\'t match the address shown. Paste it again.');
    // pump.fun creates the coin at this address, so nothing can live there yet.
    const used = await S.rpc(s.rpc, 'getAccountInfo', [mint, { encoding: 'base64', commitment: 'confirmed' }]).catch(() => null);
    if (used?.value) throw new Error(`Custom CA ${mint.slice(0, 4)}…${mint.slice(-4)} is already in use on-chain, so a coin can't be made there. Get a fresh one.`);
  } else {
    const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    mintSeed = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).slice(16);
    mint = b58.encode(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
  }

  const job = { side: 'launch', mint, name, symbol, run: RUN_ID, startedAt: Date.now(), done: false, stage: 'uploading', rows: [], plan: { dev, slPct, tpPct, tip: tipLamports.toString(), devBuy: devLamports.toString() } };
  job.rows.push({ address: dev, role: 'dev', lamports: devLamports.toString(), state: 'waiting' });
  if (kol) job.rows.push({ address: kol.address, role: 'block0', kol: true, ...(kol.ext ? { ext: true } : {}), lamports: kol.lamports.toString(), state: 'waiting' });
  for (const x of block0) job.rows.push({ address: x.address, role: 'block0', lamports: x.lamports.toString(), state: 'waiting' });
  for (const x of after) {
    const row = { address: x.address, role: 'after', lamports: x.lamports.toString(), state: 'waiting' };
    if (BigInt(bal[x.address]) < BLOCK0_ROOM(x.lamports)) { row.state = 'skipped'; row.error = `Not enough SOL (has ${S.fromRaw(BigInt(bal[x.address]), 9)})`; }
    job.rows.push(row);
  }
  for (const x of shares) job.rows.push({ address: x.address, role: 'share', bps: x.bps, lamports: '0', state: 'queued', ...(x.ext ? { ext: true } : {}) });
  const save = () => session.set('job_buy', job);
  await save();

  keepAlive((async () => {
    const bundleRows = job.rows.filter(r => r.role === 'dev' || r.role === 'block0');
    try {
      wakeHelper();
      const uri = await uploadMetadata({ ...msg, name, symbol });
      job.stage = 'building'; for (const r of bundleRows) r.state = 'preparing'; await save();

      // Each buy in the bundle lands after the dev buy and the snipes ahead of it, so it gets room for that.
      const base = Number(s.slippagePct);
      let ahead = devLamports;
      const create = (lamports) => ({ publicKey: dev, action: 'create', tokenMetadata: { name, symbol, uri }, mint, denominatedInSol: 'true', amount: Number(lamports) / 1e9, slippage: base, priorityFee: Number(tipLamports) / 1e9, pool: 'pump' });
      const buyArg = (r) => {
        r.slippagePct = bundleSlippagePct(base, ahead); ahead += BigInt(r.lamports);
        return { publicKey: r.address, action: 'buy', mint, denominatedInSol: 'true', amount: Number(BigInt(r.lamports)) / 1e9, slippage: r.slippagePct, priorityFee: 0.00001, pool: 'pump' };
      };
      // Returns unsigned transactions: the create first, then the buys, up to 4 wallets in each.
      const portal = async (args) => {
        const res = await fetch('https://pumpportal.fun/api/trade-local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(15000) });
        if (res.status !== 200) throw new Error('PumpPortal: ' + ((await res.text()).slice(0, 160) || `HTTP ${res.status}`));
        const list = await res.json();
        if (!Array.isArray(list) || !list.length) throw new Error('PumpPortal returned no transactions');
        const txs = list.map(x => fitTx(b58.decode(x))), who = txs.flatMap((t, n) => S.splitTx(t).signerKeys.filter(a => !(n === 0 && a === mint)));
        // Every wallet we asked for exactly once, and nobody else.
        if (who.length !== args.length || new Set(who).size !== who.length || args.some(a => !who.includes(a.publicKey)) || !S.splitTx(txs[0]).signerKeys.includes(mint) || S.splitTx(txs[0]).signerKeys[0] !== dev) throw new Error('PumpPortal returned transactions for the wrong wallets');
        return txs;
      };
      // Hard price ceiling on every buy (see lib/pack.js), and a brand-new blockhash so nothing expires early.
      const capped = (tx, rows, pct) => { const m = new Map(rows.map(x => [x.address, BigInt(x.lamports) * (100n + pct) / 100n])); return capBuys(tx, a => m.get(a) ?? null).tx; };
      const fresh = async () => (await S.rpc(s.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }])).value.blockhash;
      const signAll = async (tx) => { let out = tx; const { signerKeys, message } = S.splitTx(tx); for (const a of signerKeys) out = S.applySignature(out, a, await K.sign(a === mint ? mintSeed : await seedFor(a), message)); return out; };
      // Reads every step PumpPortal wrote before any wallet signs it (lib/pack.js).
      const guard = async (tx, rows, pct, withDev = false) => {
        const wallets = new Map();
        for (const x of rows) wallets.set(x.address, { cap: BigInt(x.lamports) * (100n + pct) / 100n, ata: await S.getAta(x.address, mint, S.TOKEN_2022_PROGRAM) });
        checkLaunchTx(tx, { mint, wallets, dev: withDev ? dev : null, tip: withDev ? tipLamports : 0n, coin: { name, symbol, uri } });
      };
      const kolRow = bundleRows.find(x => x.kol && x.ext), mine = bundleRows.slice(1).filter(x => x !== kolRow);
      let txs, kolSigned = null, kolStart = 0;
      // Wallets that don't fit in block 0: build their buys now, priced to land right behind the launch bundle, so
      // they are signed and waiting before the coin exists. Groups of 16 = 4 transactions + a tip from the dev wallet.
      const afterRows = job.rows.filter(x => x.role === 'after' && x.state === 'waiting'), slip = BigInt(Math.max(1, Math.round(base)));
      const buildAfter = async () => {
        let before = bundleRows.reduce((t, x) => t + BigInt(x.lamports), 0n); const groups = [];
        for (const part of chunk(afterRows, 16)) {
          const list = (await portal([create(before), ...part.map(x => ({ publicKey: x.address, action: 'buy', mint, denominatedInSol: 'true', amount: Number(BigInt(x.lamports)) / 1e9, slippage: base, priorityFee: 0.00001, pool: 'pump' }))])).slice(1);
          if (list.length > 4) throw new Error('Too many transactions in one group');
          for (const x of part) before += BigInt(x.lamports);
          const txs = list.map(t => capped(t, part, slip)); for (const t of txs) await guard(t, part, slip);
          groups.push({ rows: part, txs });
        }
        return groups;
      };
      let afterGroups = [];
      const afterBuild = afterRows.length ? buildAfter().catch(e => { if (isSafety(e)) throw e; return []; }) : Promise.resolve([]); // if this fails, they buy the normal way after launch; a failed safety check stops the launch
      afterBuild.catch(() => {});
      if (kolRow) {
        // The KOL's buy comes from its own request so it isn't packed with other wallets. The rest are quoted as if
        // the dev had also bought the KOL's amount, because they land behind him.
        const [first, kolTx] = await portal([create(devLamports), buyArg(kolRow)]);
        const rest = mine.length ? (await portal([create(devLamports + BigInt(kolRow.lamports)), ...mine.map(buyArg)])).slice(1) : [];
        // Start the clock as late as possible: put a brand-new blockhash in, then ask the KOL to sign.
        await guard(capped(kolTx, [kolRow], BLOCK0_CAP_PCT), [kolRow], BLOCK0_CAP_PCT);
        const hash = await fresh(); kolStart = Date.now();
        job.stage = 'kol'; await save();
        kolSigned = await askKolToSign(kol.room, { name, symbol, mint, lamports: kolRow.lamports }, withBlockhash(capped(kolTx, [kolRow], BLOCK0_CAP_PCT), hash), KOL_SIGN_MS);
        await verifySigned(kolSigned, { wallet: kolRow.address, mint, blockhash: hash });
        const myHash = await fresh();
        txs = [withBlockhash(capped(first, [bundleRows[0]], DEV_CAP_PCT), myHash), kolSigned, ...rest.map(t => withBlockhash(capped(t, mine, BLOCK0_CAP_PCT), myHash))];
        job.stage = 'building'; await save();
      } else {
        const list = await portal([create(devLamports), ...mine.map(buyArg)]), hash = await fresh();
        txs = list.map((t, n) => withBlockhash(n ? capped(t, mine, BLOCK0_CAP_PCT) : capped(t, [bundleRows[0]], DEV_CAP_PCT), hash));
      }
      if (txs.length > 5) throw new Error('Too many transactions for one launch block. Try with fewer block 0 wallets.');

      for (let n = 0; n < txs.length; n++) if (txs[n] !== kolSigned) await guard(txs[n], n ? mine : [bundleRows[0]], n ? BLOCK0_CAP_PCT : DEV_CAP_PCT, !n);
      const signedTxs = [], sent = [];
      for (const tx of txs) {
        const { signerKeys } = S.splitTx(tx), out = tx === kolSigned ? tx : await signAll(tx);
        const rows = bundleRows.filter(r => signerKeys.includes(r.address)), signature = firstSig(out);
        for (const r of rows) { r.signature = signature; r.route = r.role === 'dev' ? 'create · Jito' : 'block 0 · Jito'; }
        sent.push({ signature, rows }); signedTxs.push(out);
      }

      afterGroups = await afterBuild;
      if (afterGroups.length) {
        const hash = await fresh();
        for (const g of afterGroups) {
          g.signed = await Promise.all(g.txs.map(t => signAll(withBlockhash(t, hash))));
          const { message } = S.compileMessage(dev, [S.ix.solTransfer(dev, JITO_TIP_ACCOUNT, tipLamports)], hash);
          g.bundle = [...g.signed, S.serializeTx(message, [await K.sign(await seedFor(dev), message)])];
          g.sent = g.signed.map(t => { const signerKeys = S.splitTx(t).signerKeys, rows = g.rows.filter(x => signerKeys.includes(x.address)); return { signature: firstSig(t), rows, tx: t }; });
        }
      }
      job.stage = 'testing'; await save();
      await dryRun(s, signedTxs, bundleRows, mint, tipLamports);
      if (kolStart && Date.now() - kolStart > 52000) throw new Error('Your KOL\'s signature took too long, so nothing was sent. Try again.');
      job.stage = 'sending'; job.sentAt = Date.now(); for (const r of bundleRows) r.state = 'buying'; await save();
      job.bundleId = await sendJitoBundle(signedTxs);
      await save();

      // Never re-send these through a normal RPC: the create could then land without the snipes.
      let landed = false, watching = true;
      const quiet = (txs) => sendJitoBundle(txs).catch(() => {});
      // Offer the same signed bundle again until it shows up: more leaders see it, and it can only land once.
      (async () => { for (let n = 0; n < 30 && watching && !landed; n++) { await sleep(1300); if (watching && !landed && !job.seen) quiet(signedTxs); } })();
      const chase = afterGroups.length ? launchChase(s, job, save, sent[0].signature, afterGroups, () => watching, quiet) : null;
      await S.confirmMany(s.rpc, sent, {
        timeoutMs: 80000, // past the point where the bundle can still land, so "didn't land" is certain and a retry can't double up
        onDone: (e, err) => { for (const row of e.rows) { if (err) { row.state = 'failed'; row.error = /Not confirmed/.test(err.message) ? 'Bundle didn\'t land, so nothing was spent. Try again with a higher Jito tip.' : err.message; } else { row.state = 'bought'; if (row.role === 'dev') landed = true; } } save(); },
      });
      watching = false;
      if (!landed) throw Object.assign(new Error('The launch bundle didn\'t land, so nothing was spent and no coin was made. Try again with a higher Jito tip.'), { quiet: true });

      job.stage = 'after'; await save();
      let proofLate = false; const proof = proveFirst(s, mint, sent.map(e => e.signature)).then(x => { if (!proofLate) { job.first = x; return save(); } }).catch(() => {});
      if (chase) await chase;
      await Promise.race([proof, sleep(4000)]); proofLate = true; // never hold up the dashboard, take profit or stop loss for this
      if (job.rows.some(r => r.role === 'after' && r.state === 'waiting')) {
        // Brand-new coin: Jupiter can't see it yet, so go straight through PumpPortal.
        const s2 = { ...s, buyRoute: 'pumpportal' };
        const total = job.rows.filter(r => r.role === 'after' && r.state === 'waiting').reduce((t, r) => t + BigInt(r.lamports), 0n);
        await fireTogether(s2, job, save, (row) => { row.slippagePct = bundleSlippagePct(base, total - BigInt(row.lamports)); return prepareBuy(s2, row.address, mint, BigInt(row.lamports), row.slippagePct); }, 'bought');
      }
    } catch (e) {
      job.error = e.message;
      for (const r of job.rows) if (r.role !== 'share' && !['bought', 'failed', 'skipped'].includes(r.state)) { const afterLaunch = job.stage === 'after'; r.state = r.role === 'after' && !afterLaunch ? 'skipped' : 'failed'; r.error ||= r.role === 'after' && !afterLaunch ? 'Launch didn\'t go through' : e.message; }
    }
    if (kol?.ext) tellKol(kol.room, { t: 'result', mint, ok: job.rows.some(r => r.kol && r.state === 'bought') }).catch(() => {});
    // Send the dev bag out to the share wallets (only once the coin exists).
    const shareRows = job.rows.filter(r => r.role === 'share');
    if (shareRows.length) {
      if (job.rows[0]?.state !== 'bought') for (const r of shareRows) { r.state = 'skipped'; r.error = 'Launch didn\'t go through'; }
      else {
        job.stage = 'sharing'; await save();
        try { await launchShare(s, job, dev, mint, shareRows, gasLamports, save); }
        catch (e) { for (const r of shareRows) if (r.state !== 'bought') { r.state = 'failed'; r.error = e.message; } job.shareError = e.message; }
      }
      await save();
    }
    await launchFinish(job);
  })());
  return job;
}

// After a launch: the coin dashboard, the stop loss and take profit.
async function launchFinish(job) {
  const { mint, symbol } = job, { dev, slPct, tpPct, tip, devBuy } = job.plan, tipLamports = BigInt(tip), save = () => session.set('job_buy', job);
  const landed = job.rows[0]?.state === 'bought', got = job.rows.filter(r => r.state === 'bought' && !r.ext), cost = got.reduce((t, r) => t + BigInt(r.lamports), 0n) + tipLamports;
  // Start the coin dashboard before the job is marked done, so the screen (which stops refreshing once the
  // job is done) sees it and opens it.
  if (landed) {
    try {
      if ((await cdGet())?.mint !== mint) await cdStart({ mint, symbol, dev, wallets: got.map(r => r.address), costLamports: cost });
      job.dash = true;
      const cd = slPct ? await cdGet() : null;
      if (cd?.mint === mint && !cd.rules.some(r => r.kind === 'loss')) {
        const paid = Number(cost), gone = job.rows.filter(r => r.role === 'share' && r.ext && r.state === 'bought').reduce((t, r) => t + r.bps, 0) / 10000 * Number(devBuy);
        cd.rules.push({ base: paid > 0 ? -(gone / paid) * 100 : 0, id: Date.now().toString(36), kind: 'loss', level: slPct, sellPct: 100, wallets: null, fired: false }); await cdSave(cd); job.stopLoss = slPct;
      }
    } catch (e) { job.dashError = e.message; }
  }
  job.stage = 'done'; job.done = true; await save(); await logTrade(job);
  if (tpPct > 0 && landed && (await tpGet())?.mint !== mint) {
    try { await tpStart({ mint, symbol, wallets: got.map(r => r.address), costLamports: cost, targetPct: tpPct }); job.tp = true; await save(); }
    catch (e) { job.tpError = e.message; await save(); }
  }
}

// ---------------- take profit: sell the whole launch bag at a target ----------------
// After a launch lands, Truth watches what every launch wallet's tokens would fill for if sold together
// (same math as the all-wallets value: one combined sell, price impact and fees included). When that is
// at least the target over what went in (buys + Jito tip), it sells 100% from every launch wallet at once.
// The vault stays unlocked while this watches (auto-lock waits), since selling needs the keys.
const TP_EVERY_MS = 4000, TP_SELL_SLIP = 40, TP_SELL_TRIES = 3;
let tpLoop = null;
async function tpGet() { return (await local.get('tp')) || null; }
async function tpSave(tp) { await local.set('tp', tp); }
// Save from a price check: dropped when you pressed Stop (or Sell now) while it was running, and it keeps a target you
// changed meanwhile. from: the state this check started in.
async function tpKeep(tp, from) { const cur = await tpGet(); if (!cur || cur.startedAt !== tp.startedAt || cur.state !== from) return false; tp.targetPct = cur.targetPct; await tpSave(tp); return true; }
const tpLive = (tp) => !!tp && (tp.state === 'watching' || tp.state === 'selling');
async function tpView() { const tp = await tpGet(); return tp ? { ...tp, done: !tpLive(tp) } : null; }

async function tpStart({ mint, symbol, wallets, costLamports, targetPct }) {
  const pct = Number(targetPct);
  if (!(pct > 0 && pct <= 100000)) throw new Error('Take profit must be above 0%');
  await tpSave({ mint, symbol, wallets, costLamports: String(costLamports), targetPct: pct, state: 'watching', startedAt: Date.now(), lastAt: null, fillSol: null, peakPct: null, tries: 0, msg: '' });
  tpRun();
}

function tpRun() {
  if (tpLoop || globalThis.TRUTH_ENGINE_ONLY) return;
  tpLoop = keepAlive((async () => {
    try {
      for (;;) {
        const tp = await tpGet();
        if (!tpLive(tp)) return;
        chrome.alarms.create('tp', { delayInMinutes: 1 });
        try { await tpTick(tp); } catch (e) { tp.msg = e.message; await tpKeep(tp, tp.state); }
        await sleep(TP_EVERY_MS);
      }
    } finally { tpLoop = null; }
  })());
}

async function tpTick(tp) {
  if (!(await session.get('keys'))) { tp.msg = 'Truth is locked. Unlock it so take profit can sell.'; tp.lastAt = Date.now(); await tpKeep(tp, tp.state); return; }
  const s = await settings();
  if (tp.state === 'selling') {
    const job = await session.get('job_buy');
    if (job && !job.done) return; // our sell (or another trade) still running
    await autoSell(async () => {
    const toks = await tokenBalances(s.rpc, tp.mint, tp.wallets);
    const left = tp.wallets.filter(a => BigInt(toks[a]?.raw || 0) > 0n);
    if (!left.length) { tp.state = 'done'; tp.msg = 'Sold everything.'; tp.doneAt = Date.now(); await tpKeep(tp, 'selling'); return; }
    if (++tp.tries > TP_SELL_TRIES) { tp.state = 'error'; tp.msg = `Couldn't sell from ${left.length} wallet(s) after ${TP_SELL_TRIES} tries. Sell them from Bundle sell.`; await tpKeep(tp, 'selling'); return; }
    tp.msg = `Selling from ${left.length} wallet(s), try ${tp.tries} of ${TP_SELL_TRIES}`;
    if (!(await tpKeep(tp, 'selling'))) return;
    return runSell({ mint: tp.mint, addresses: left, pct: 100, slippagePct: Math.max(TP_SELL_SLIP, Number(s.slippagePct)) });
    });
    return;
  }
  // watching
  const toks = await tokenBalances(s.rpc, tp.mint, tp.wallets);
  const raw = tp.wallets.reduce((t, a) => t + BigInt(toks[a]?.raw || 0), 0n);
  if (raw === 0n) { tp.state = 'stopped'; tp.msg = 'The launch wallets no longer hold this coin, so take profit stopped.'; await tpKeep(tp, 'watching'); return; }
  const fills = await exitFills(s.rpc, [{ mint: tp.mint, raw: raw.toString() }], { fresh: true });
  const fill = fills[tp.mint];
  if (fill == null) { tp.msg = 'Couldn\'t price the bag this round. Retrying.'; tp.lastAt = Date.now(); await tpKeep(tp, 'watching'); return; }
  const cost = Number(tp.costLamports) / 1e9;
  const pnlPct = cost > 0 ? (fill / cost - 1) * 100 : 0;
  tp.fillSol = fill; tp.pnlPct = pnlPct; tp.peakPct = Math.max(tp.peakPct ?? -100, pnlPct); tp.lastAt = Date.now(); tp.msg = '';
  if (!(await tpKeep(tp, 'watching'))) return;
  if (pnlPct >= tp.targetPct) {
    tp.state = 'selling'; tp.hitAt = Date.now(); tp.hitPct = pnlPct; tp.tries = 0;
    tp.msg = `Hit +${pnlPct.toFixed(1)}%. Selling everything.`;
    if (!(await tpKeep(tp, 'watching'))) return;
    return tpTick(tp);
  }
}

async function tpCall(msg) {
  const tp = await tpGet();
  if (msg.type === 'tpStop') { if (tp && tpLive(tp)) { tp.state = 'stopped'; tp.msg = 'Stopped by you.'; await tpSave(tp); } return state(); }
  if (msg.type === 'tpClear') { if (tp && !tpLive(tp)) await local.remove('tp'); return state(); }
  if (msg.type === 'tpTarget') {
    const pct = Number(msg.targetPct);
    if (!(pct > 0)) throw new Error('Take profit must be above 0%');
    if (!tp) throw new Error('No take profit set');
    tp.targetPct = pct; if (tp.state === 'stopped') { tp.state = 'watching'; tp.msg = ''; }
    await tpSave(tp); tpRun(); return state();
  }
  if (msg.type === 'tpSellNow') {
    if (!tp || !tpLive(tp)) throw new Error('Take profit isn\'t running');
    tp.state = 'selling'; tp.tries = 0; tp.hitAt = Date.now(); tp.msg = 'Selling everything now.'; await tpSave(tp); tpRun(); return state();
  }
  throw new Error('Unknown take profit action');
}

// ---------------- coin dashboard: live chart, profit, sells and auto-sell rules for one coin ----------------
// Watches one coin (by default the one you just launched) across the wallets that hold it: market cap every few
// seconds for the chart, each wallet's bag, what the whole bag would fill for if sold at once, SOL taken out by
// sells, and profit against the SOL that went in. Auto-sell rules sell a % from the wallets when profit, market
// cap or a loss hits the level you set. Each rule fires once. The vault must stay unlocked to sell.
const CD_EVERY_MS = 3000, CD_TOK_EVERY = 3, CD_MAX_PTS = 4000, CD_SELL_SLIP = 30, PUMP_SUPPLY_RAW = 1_000_000_000_000_000n;
let cdLoop = null, cdPts = null, cdTickN = 0, cdWake = null, cdSeen = 0;   // cdSeen: when the dashboard screen last asked for its numbers
// Wakes the dashboard loop right now (a trade just finished) instead of waiting for the next 3-second tick.
function cdKick() { cdGet().then(cd => { if (cd?.state === 'live') { if (cdWake) cdWake(); else cdRun(); } }).catch(() => {}); }
async function cdGet() { return (await local.get('coinDash')) || null; }
// Saves only if this is still the coin being watched: a price check that was mid-flight when you cleared or
// switched coins must not write the old coin back. Things you change while a check runs (rules, SOL in,
// pause) are kept from the stored copy.
async function cdSave(cd, fromTick = false, add = null) {
  const cur = await local.get('coinDash');
  if (!cur || cur.startedAt !== cd.startedAt || cur.mint !== cd.mint) return false;
  if (fromTick) {
    cd.state = cur.state; cd.walletsManual = cur.walletsManual;
    // The chain's SOL in stands unless you typed a new figure while this check was running.
    if (!(add?.abs && cur.costLamports === add.was)) { cd.costLamports = (BigInt(cur.costLamports) + (add?.abs ? 0n : add?.cost || 0n)).toString(); cd.costAdj = cur.costAdj; }
    cd.wallets = [...new Set([...cur.wallets, ...(add?.wallets || []), ...(cur.walletsManual ? [] : add?.found || [])])];
    const mine = new Map((cd.rules || []).map(r => [r.id, r]));
    cd.rules = (cur.rules || []).map(r => { const m = mine.get(r.id); return m?.fired && !r.fired && m.firedAt > (r.rearmedAt || 0) ? { ...r, fired: true, firedAt: m.firedAt } : r; });
  }
  await local.set('coinDash', cd); return true;
}
async function cdPtsGet(mint) { if (!cdPts || cdPts.mint !== mint) { const p = await local.get('coinDashPts'); cdPts = p && p.mint === mint ? p : { mint, pts: [] }; } return cdPts; }

async function cdCostFromLog(mint, wallets) {
  // SOL that went into this coin from these wallets, from Truth's own trade log (launches, bundle buys).
  const log = (await local.get('tradeLog')) || [];
  const set = new Set(wallets);
  let sum = 0n;
  for (const e of log) if (e.mint === mint && e.side === 'buy') for (const r of e.rows || []) if (set.has(r.address) && r.state === 'bought' && r.lamports) sum += BigInt(r.lamports);
  return sum;
}

// Every wallet's balance of one coin in a few batched requests (not one request per wallet, which used up the
// RPC's rate limit with many wallets and starved everything else, like the portfolio's SOL balances).
const cdAtaCache = new Map(), cdMintInfo = new Map();
async function cdHoldings(s, mint, wallets, first = false) {
  let info = cdMintInfo.get(mint);
  if (!info) {
    const r = await S.rpc(s.rpc, 'getMultipleAccounts', [[mint], { encoding: 'base64', dataSlice: { offset: 44, length: 1 }, commitment: 'confirmed' }], 3, first);
    const v = r?.value?.[0];
    if (!v) throw new Error('Coin not found on-chain yet');
    info = { prog: v.owner, decimals: Uint8Array.from(atob(v.data[0]), c => c.charCodeAt(0))[0] ?? 6 };
    cdMintInfo.set(mint, info);
  }
  const atas = await Promise.all(wallets.map(async (w) => {
    const k = mint + ':' + w; let a = cdAtaCache.get(k);
    if (!a) { a = await S.getAta(w, mint, info.prog); cdAtaCache.set(k, a); }
    return a;
  }));
  const out = {}, exists = {};
  for (let i = 0; i < atas.length; i += 100) {
    const r = await S.rpc(s.rpc, 'getMultipleAccounts', [atas.slice(i, i + 100), { encoding: 'base64', dataSlice: { offset: 64, length: 8 }, commitment: 'confirmed' }], 3, first);
    r.value.forEach((v, k) => { out[wallets[i + k]] = v?.data?.[0] ? u64(Uint8Array.from(atob(v.data[0]), c => c.charCodeAt(0)), 0).toString() : '0'; if (v) exists[wallets[i + k]] = true; });
  }
  return { holdings: out, decimals: info.decimals, exists };
}

// Coins you watched before are kept (up to 12) so you can switch back with one click.
async function cdList() { return (await local.get('coinDashList')) || []; }
async function cdArchive(cd) {
  if (!cd) return;
  const list = (await cdList()).filter(x => x.mint !== cd.mint);
  list.unshift({ ...cd, state: 'stopped', msg: '' });
  await local.set('coinDashList', list.slice(0, 12));
}
async function cdSwitch(mint) {
  const list = await cdList(), item = list.find(x => x.mint === mint);
  if (!item) throw new Error('That coin isn\'t in your list any more');
  await cdArchive(await cdGet());
  await local.set('coinDashList', (await cdList()).filter(x => x.mint !== mint));
  await local.set('coinDash', { ...item, state: 'live', startedAt: Date.now(), holdingsAt: 0, chainHold: null, chainMiss: 0, msg: '' });
  cdPts = { mint, pts: [] }; await local.set('coinDashPts', cdPts);
  cdRun();
}

async function cdStart({ mint, symbol, wallets, costLamports, dev }) {
  if (!b58.isAddress(mint)) throw new Error('That isn\'t a valid coin address');
  const all = (await scopedWallets()).map(w => w.address);
  wallets = (wallets?.length ? wallets : all).filter(a => b58.isAddress(a));
  if (!wallets.length) throw new Error('No wallets to watch');
  if (!costLamports) {
    // Watching a coin by CA: only keep the wallets that hold it (falls back to all if none do yet).
    try { const h = await cdHoldings(await settings(), mint, wallets); const held = wallets.filter(a => BigInt(h.holdings[a] || 0) > 0n); if (held.length) wallets = held; } catch {}
  }
  const cost = costLamports != null ? BigInt(costLamports) : await cdCostFromLog(mint, wallets);
  { const old = await cdGet(); if (old && old.mint !== mint) await cdArchive(old); }
  await local.set('coinDashList', (await cdList()).filter(x => x.mint !== mint));
  const cd = { dev: dev || null, sol: {}, mint, symbol: String(symbol || '').replace(/^\$/, '').slice(0, 12), wallets, costLamports: cost.toString(), realizedLamports: '0', counted: [], rules: [], events: [], state: 'live', startedAt: Date.now(), msg: '', holdings: {}, mcapSol: null, mcapUsd: null, solUsd: null, fillSol: null, pnlSol: null, pnlPct: null, peakPct: null, migrated: false, lastAt: null };
  if (!cd.symbol) { try { const m = await tokenMeta([mint]); cd.symbol = m?.[mint]?.symbol || ''; } catch {} }
  await local.set('coinDash', cd);
  cdPts = { mint, pts: [] }; await local.set('coinDashPts', cdPts);
  cdRun();
  return cd;
}

// Marks a rule as fired in the saved copy, or puts it back. False when another tab already fired it or you deleted it.
async function cdRuleSet(cd, id, fields) {
  const cur = await cdGet(), r = cur?.startedAt === cd.startedAt && cur.mint === cd.mint && cur.rules.find(x => x.id === id);
  if (!r || (fields.fired && r.fired)) return false;
  Object.assign(r, fields); await local.set('coinDash', cur); return true;
}
function cdRun() {
  if (cdLoop || globalThis.TRUTH_ENGINE_ONLY) return; // other sites on the engine (Dare) never run the dashboard loop or its auto-sells
  cdLoop = keepAlive((async () => {
    try {
      for (;;) {
        const cd = await cdGet();
        if (!cd || cd.state !== 'live') return;
        try { await cdTick(cd); } catch (e) { cd.msg = e.message; cd.lastAt = Date.now(); await cdSave(cd, true); }
        // Nobody is looking and no auto-sell is waiting: check every 30s instead of every 3s.
        const idle = typeof document !== 'undefined' && (document.hidden || globalThis.__helAway?.() || Date.now() - cdSeen > 10000) && !(cd.rules || []).some(r => !r.fired);
        await new Promise(res => { const t = setTimeout(res, idle ? 30000 : CD_EVERY_MS); cdWake = () => { clearTimeout(t); cdTickN = 0; res(); }; });
        cdWake = null;
      }
    } finally { cdLoop = null; cdWake = null; }
  })());
}

// While the coin is on pump.fun's bonding curve, go straight to PumpPortal: 'auto' asks Jupiter first and waits
// for it to fail on curve coins, which added a second or more to every trade.
const cdRoute = (cd) => cd && cd.migrated === false ? 'pumpportal' : undefined;

const PUMP_REAL_TOK0 = 793_100_000_000_000n;   // tokens a new pump.fun curve starts with for sale (793.1M, 6 decimals)
const cdCreator = new Map();                    // mint -> the wallet that launched it, once read from its curve
const cdCurveOf = new Map();                    // mint -> its curve's address (working it out is slow, and it never changes)
async function cdCurve(mint) { let c = cdCurveOf.get(mint); if (!c) { [c] = await S.findProgramAddress([new TextEncoder().encode('bonding-curve'), b58.decode(mint)], PUMP_PROGRAM); cdCurveOf.set(mint, c); } return c; }
const cdDone = new Set();                       // coins whose curve is finished: that never changes back, so it isn't read again
// `acc`: the curve's account when it was already read together with others (null = there is none).
async function cdPrice(s, mint, acc) {
  const v = acc !== undefined ? acc : cdDone.has(mint) ? null : (await S.rpc(s.rpc, 'getMultipleAccounts', [[await cdCurve(mint)], { encoding: 'base64', commitment: 'confirmed' }], 3))?.value?.[0];
  const sol = (await usdPrices([WSOL_MINT]))[WSOL_MINT] ?? null;
  if (v?.data?.[0]) {
    const d = Uint8Array.from(atob(v.data[0]), ch => ch.charCodeAt(0));
    if (d.length >= 49 && d[48] === 1) cdDone.add(mint);
    if (d.length >= 49 && d[48] === 0) {
      const vTok = u64(d, 8), vSol = u64(d, 16), realTok = u64(d, 24), realSol = u64(d, 32);
      const mcapSol = Number(vSol * PUMP_SUPPLY_RAW / vTok) / 1e9;
      // liqSol: the SOL actually sitting in the curve (everyone's buys, less sells). outRaw: tokens that have
      // left the curve, i.e. what all holders hold between them. creator: the wallet that launched the coin.
      const outRaw = PUMP_REAL_TOK0 > realTok ? (PUMP_REAL_TOK0 - realTok).toString() : '0';
      const creator = d.length >= 81 ? b58.encode(d.slice(49, 81)) : null;
      if (creator) cdCreator.set(mint, creator);
      return { mcapSol, mcapUsd: sol ? mcapSol * sol : null, solUsd: sol, migrated: false, curvePct: Math.min(100, Math.max(0, Number(realSol) / 85e9 * 100)), liqSol: Number(realSol) / 1e9, outRaw, creator };
    }
  }
  // Graduated (or not on the curve): price from Jupiter.
  const usd = (await usdPrices([mint]))[mint] ?? null;
  if (usd == null || !sol) return null;
  const mcapUsd = usd * 1e9;
  return { mcapSol: mcapUsd / sol, mcapUsd, solUsd: sol, migrated: true, curvePct: 100 };
}

// Reads the coin's buys and sells for the watched wallets from the chain and makes them the dashboard's
// SOL in / SOL out. Runs when a bag changed, every 30s to look at the other wallets in the group, and every
// 2 minutes in full. The replayed token total must equal the bags on-chain before the figures are used; until
// it does (a trade just landed and its transaction is not readable yet) the last P&L is kept, so a sell made
// elsewhere never shows as a sudden loss or sets off a stop loss. Returns true while P&L should be held.
async function cdChain(s, cd, now, add) {
  const miss = cd.chainMiss || 0, seen = cd.chainHold || null;
  const changedIn = (h, list) => list.filter(a => (h[a] || '0') !== ((seen || {})[a] || '0'));
  const local0 = !seen || changedIn(cd.holdings, cd.wallets).length > 0;
  const look = now - (cd.chainLookAt || 0) > 30000, full = now - (cd.chainAt || 0) > 120000;
  if (miss > 5 && now - (cd.chainTryAt || 0) < 60000) return false;   // it keeps not adding up: try once a minute, not every tick
  const retry = miss > 0;
  if (!local0 && !look && !full && !retry) return false;
  let addrs = cd.wallets;
  if (!cd.walletsManual) addrs = [...new Set([...cd.wallets, ...(await scopedWallets()).map(w => w.address), ...(cd.allGroups ? (await groupsInfo()).all.map(w => w.address) : [])])];
  const hh = await cdHoldings(s, cd.mint, addrs), h = hh.holdings;
  cd.chainLookAt = now;
  const sameSet = !!seen && addrs.length === Object.keys(seen).length && addrs.every(a => a in seen);
  const changed = seen ? changedIn(h, addrs) : addrs;
  if (sameSet && !changed.length && !full && !retry) return false;
  let L = await cpLedger(s, cd.mint, addrs, seen ? new Set(changed) : false, hh);
  // A bag went to (or came from) a wallet whose bag looks unchanged, e.g. gathered into an empty wallet and
  // sold from there straight away: read every wallet again so that sale is counted.
  L = await cpRepair(s, cd.mint, addrs, hh, L);
  if (!L.failed && L.moveNet !== (cd.chainMove || 0)) L = await cpRepair(s, cd.mint, addrs, hh, await cpLedger(s, cd.mint, addrs, true, hh));
  // Some of the bag moved outside these wallets. If you have wallets in other groups, count those from now on, so
  // a bag sent to one of them isn't mistaken for a loss.
  if (!cd.walletsManual && !cd.allGroups && !L.failed && L.moveNet !== 0 && (await groupsInfo()).all.some(w => !addrs.includes(w.address))) { cd.allGroups = true; cd.chainMiss = Math.max(1, miss); cd.holdingsAt = 0; return true; }
  const heldRaw = addrs.reduce((t, a) => t + BigInt(h[a] || 0), 0n);
  cd.chainTryAt = now;
  if (L.failed || L.partial || BigInt(Math.round(L.qty)) !== heldRaw) {
    cd.chainMiss = miss + 1; cd.holdingsAt = 0;   // read the bags again next tick and try once more
    return cd.chainBought != null && cd.chainMiss <= 5;
  }
  const bought = BigInt(Math.round(L.bought)), sold = BigInt(Math.round(L.sold));
  // First time: a SOL in figure you had with no buys on-chain (coins sent in from outside) is kept as is.
  if (cd.chainBought == null) cd.costAdj = bought === 0n && BigInt(cd.costLamports) > 0n ? cd.costLamports : '0';
  cd.chainBought = bought.toString(); cd.chainSold = sold.toString();
  { const c = bought + BigInt(cd.costAdj || 0); cd.costLamports = (c > 0n ? c : 0n).toString(); }
  cd.realizedLamports = sold.toString();
  for (const a of cd.wallets) cd.holdings[a] = h[a] || '0';   // the bags these figures were checked against
  cd.chainHold = Object.fromEntries(addrs.map(a => [a, h[a] || '0'])); cd.chainAt = now; cd.chainMiss = 0; cd.chainMove = L.moveNet;
  add.abs = true;
  if (addrs.length > cd.wallets.length) {
    const have = new Set(cd.wallets), found = addrs.filter(a => !have.has(a) && BigInt(h[a] || 0) > 0n);
    if (found.length) { add.found = found; cd.wallets = [...cd.wallets, ...found]; for (const a of found) cd.holdings[a] = h[a]; try { Object.assign(cd.sol, await balances(s.rpc, found)); } catch {} }
  }
  return false;
}

async function cdTick(cd) {
  const s = await settings();
  const p = await cdPrice(s, cd.mint);
  if (p) Object.assign(cd, p);
  const now = Date.now();
  if (p) {
    const P = await cdPtsGet(cd.mint);
    if ((await local.get('coinDash'))?.startedAt === cd.startedAt) P.pts.push([now, +p.mcapSol.toFixed(4), p.mcapUsd != null ? Math.round(p.mcapUsd) : null]);
    if (P.pts.length > CD_MAX_PTS) P.pts.splice(0, P.pts.length - CD_MAX_PTS);
    if (cdTickN % 5 === 0) await local.set('coinDashPts', P);
  }
  // Count SOL from sells of this coin that finished (from here, auto rules, or Bundle sell).
  const job = await session.get('job_buy');
  if (job && job.done && job.side === 'sell' && job.mint === cd.mint && !cd.counted.includes(job.startedAt)) {
    const got = job.rows.filter(r => r.state === 'sold').reduce((t, r) => t + Math.max(0, Number(r.solChange) || 0), 0);
    cd.realizedLamports = (BigInt(cd.realizedLamports) + BigInt(Math.round(got * 1e9))).toString();
    cd.counted = [...cd.counted.slice(-50), job.startedAt];
    const ev = cd.events.find(e => e.at === job.startedAt);
    // An auto-sell that sold nothing at all (e.g. PumpPortal was down) is armed again and retried while its level is still
    // hit, waiting a little longer each time. Only when every sell surely didn't happen.
    const rl = ev?.rule && cd.rules.find(r => r.id === ev.rule), miss = job.rows.filter(r => r.state === 'failed');
    if (rl?.fired && miss.length && !job.rows.some(r => r.state === 'sold') && miss.every(r => !r.signature || /failed on-chain|price kept moving/.test(r.error || '')) && (rl.redo || 0) < 10) {
      const again = { fired: false, firedAt: null, redo: (rl.redo || 0) + 1, notBefore: now + 5000 * (rl.redo || 0) };
      if (await cdRuleSet(cd, rl.id, again)) Object.assign(rl, again);
    }
    if (ev) { ev.sol = got; ev.done = true; } else cd.events.push({ at: job.startedAt, kind: 'sell', pct: job.pct, wallets: job.rows.length, sol: got, done: true, by: 'other' });
    cd.holdingsAt = 0; // re-read bags now
  }
  // Buys of this coin made after launch (from the dashboard or Bundle buy) add to SOL in.
  const add = { cost: 0n, wallets: [] };
  if (job && job.done && job.side === 'buy' && job.mint === cd.mint && !cd.counted.includes(job.startedAt)) {
    const got = job.rows.filter(r => r.state === 'bought');
    add.cost = got.reduce((t, r) => t + BigInt(r.lamports || 0), 0n); add.wallets = got.map(r => r.address);
    cd.counted = [...cd.counted.slice(-50), job.startedAt];
    cd.wallets = [...new Set([...cd.wallets, ...add.wallets])];
    const ev = cd.events.find(e => e.at === job.startedAt), sol = Number(add.cost) / 1e9;
    if (ev) { ev.sol = sol; ev.done = true; } else cd.events.push({ at: job.startedAt, kind: 'buy', wallets: got.length, sol, done: true, by: 'other' });
    cd.holdingsAt = 0;
  }
  const tradeRunning = !!(job && !job.done);
  if (tradeRunning) cdTickN++;
  else if (cdTickN++ % CD_TOK_EVERY === 0 || !cd.holdingsAt) {
    const h = await cdHoldings(s, cd.mint, cd.wallets);
    cd.holdings = h.holdings; cd.decimals = h.decimals;
    try { cd.sol = await balances(s.rpc, cd.wallets); } catch {}
    cd.holdingsAt = now;
  }
  // SOL in and SOL out come from the chain, so trades made on Dare, in another tab or anywhere else count too.
  const was = cd.costLamports;
  let hold = false;
  if (!tradeRunning && cd.holdingsAt) {
    try { hold = await cdChain(s, cd, now, add); }
    catch (e) { cd.chainMiss = (cd.chainMiss || 0) + 1; cd.chainTryAt = now; }
  }
  if (add.abs) add.was = was;
  const raw = Object.values(cd.holdings).reduce((t, x) => t + BigInt(x || 0), 0n);
  cd.rawTotal = raw.toString();
  const fillKey = cd.migrated === false && cd.mcapSol ? raw + ':' + cd.mcapSol : null;   // same bag at the same curve price is worth the same: nothing to read
  if (!tradeRunning && !(fillKey && fillKey === cd.fillKey && cd.fillSol != null)) cd.fillSol = raw > 0n ? ((await exitFills(s.rpc, [{ mint: cd.mint, raw: raw.toString() }], { fresh: true }))[cd.mint] ?? cd.fillSol) : 0;
  if (!tradeRunning) cd.fillKey = fillKey;
  const cost = Number(BigInt(cd.costLamports) + (add.abs ? 0n : add.cost)) / 1e9, realized = Number(cd.realizedLamports) / 1e9;
  if (cd.fillSol != null && !hold) {
    cd.pnlSol = realized + cd.fillSol - cost;
    cd.pnlPct = cost > 0 ? cd.pnlSol / cost * 100 : null;
    if (cd.pnlPct != null) cd.peakPct = Math.max(cd.peakPct ?? -100, cd.pnlPct);
  }
  cd.lastAt = now; cd.msg = '';

  // Auto-sell rules: one per tick, never while another trade is running.
  const busy = job && !job.done;
  const unlocked = !!(await session.get('keys'));
  const pending = cd.rules.filter(r => !r.fired && !(r.notBefore > now));
  if (pending.length && !unlocked) cd.msg = 'Truth is locked. Unlock it so auto-sell can sell.';
  if (pending.length && unlocked && !busy && raw > 0n) {
    const hit = pending.find(r => (r.kind === 'pnl' && cd.pnlPct != null && cd.pnlPct >= r.level)
      || (r.kind === 'mcap' && cd.mcapUsd != null && cd.mcapUsd >= r.level)
      || (r.kind === 'loss' && cd.pnlPct != null && cd.pnlPct <= (r.base || 0) - r.level * (1 + (r.base || 0) / 100)));
    if (hit) {
      const holders = (hit.wallets?.length ? hit.wallets : cd.wallets).filter(a => BigInt(cd.holdings[a] || 0) > 0n);
      try {
        const j2 = await autoSell(async () => {
          if (!(await cdRuleSet(cd, hit.id, { fired: true, firedAt: now }))) return null;
          try { return await runSell({ mint: cd.mint, addresses: holders, pct: hit.sellPct, slippagePct: Math.max(CD_SELL_SLIP, Number(s.slippagePct)), route: cdRoute(cd) }); }
          catch (e) { await cdRuleSet(cd, hit.id, { fired: false, firedAt: null }); throw e; }
        });
        if (j2) { hit.fired = true; hit.firedAt = now; }
        if (j2) cd.events.push({ at: j2.startedAt, kind: 'sell', pct: hit.sellPct, wallets: holders.length, sol: null, by: 'rule', rule: hit.id });
      } catch (e) { cd.msg = 'Auto-sell couldn\'t start: ' + e.message; }
    }
  }
  if (cd.events.length > 100) cd.events.splice(0, cd.events.length - 100);
  await cdSave(cd, true, add);
}

// Consolidate & sell: every chosen wallet sends its whole bag of the coin to ONE wallet (5 wallets per
// transaction, all sent at once; the receiving wallet pays the fees, so empty wallets can still send), then
// that wallet sells in a single transaction. Far fewer transactions than selling from each wallet.
async function cdConsolidate(cd, { to, addresses, sellPct }) {
  if (!b58.isAddress(to)) throw new Error('Pick the wallet to gather the coin into');
  await tradeFree();
  const pct = Number(sellPct) || 0;
  if (pct < 0 || pct > 100) throw new Error('Sell percent must be 0 to 100');
  const s = await settings();
  const locked = await lockedFor(s, cd.mint);
  if (pct > 0 && locked.has(to)) throw new Error(`${locked.get(to)}. Gather into a different wallet.`);
  const pool2 = [...new Set((addresses?.length ? addresses : cd.wallets).filter(a => a !== to && b58.isAddress(a) && !locked.has(a)))];
  const h = await cdHoldings(s, cd.mint, [...pool2, to]);
  const info = cdMintInfo.get(cd.mint);
  const src = pool2.filter(a => BigInt(h.holdings[a] || 0) > 0n);
  const out = { moved: 0, failed: 0, signatures: [], sold: false };
  if (src.length) {
    const need = 5_000_000n + BigInt(Math.ceil(src.length / 5)) * 100_000n + (BigInt(h.holdings[to] || 0) > 0n ? 0n : 2_200_000n);
    const have = BigInt((await balances(s.rpc, [to]))[to] || 0);
    if (have < need) throw new Error(`The gathering wallet needs about ${S.fromRaw(need, 9)} SOL for fees (has ${S.fromRaw(have, 9)}).`);
    const toAta = await S.getAta(to, cd.mint, info.prog);
    const { value } = await S.rpc(s.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }]);
    const entries = [];
    for (const batch of chunk(src, 5)) {
      const ixs = [S.ix.setCuLimit(40000 + 30000 * batch.length), S.ix.setCuPrice(BigInt(Math.max(Number(s.priorityMicroLamports) || 0, 200000))), S.ix.createAtaIdempotent(to, toAta, to, cd.mint, info.prog)];
      for (const a of batch) ixs.push(S.ix.transferChecked(await S.getAta(a, cd.mint, info.prog), cd.mint, toAta, a, BigInt(h.holdings[a]), info.decimals, info.prog));
      const { message, numSigners } = S.compileMessage(to, ixs, value.blockhash);
      let tx = S.serializeTx(message, Array.from({ length: numSigners }, () => new Uint8Array(64)));
      if (tx.length > 1232) throw new Error('Consolidation transaction too large');
      for (const a of [to, ...batch]) tx = S.applySignature(tx, a, await K.sign(await seedFor(a), message));
      entries.push({ signed: tx, batch });
    }
    await Promise.all(entries.map(async (e) => { try { e.signature = await S.sendRawTx(s.rpc, e.signed, { skipPreflight: true, maxRetries: 0 }); } catch (err) { e.error = err.message; } }));
    await S.confirmMany(s.rpc, entries.filter(e => e.signature), { timeoutMs: 40000, everyMs: 300, resendMs: 1200, onDone: (e, err) => { if (err) e.error = err.message; else e.ok = true; } });
    for (const e of entries) { if (e.ok) { out.moved += e.batch.length; out.signatures.push(e.signature); } else { out.failed += e.batch.length; out.error = e.error; } }
    await logActivity({ kind: 'send', at: Date.now(), from: to, asset: { kind: 'TOKEN', mint: cd.mint }, label: `Consolidated $${cd.symbol}`, per: '0', decimals: info.decimals, recipients: [to], notSent: [], signatures: out.signatures, error: out.error || null });
    if (!out.moved) throw new Error('Couldn\'t gather the coin: ' + (out.error || 'transactions didn\'t land') + '. Nothing was sold.');
  }
  const cur = await cdGet();
  if (cur && cur.mint === cd.mint) { cur.holdingsAt = 0; cur.wallets = [...new Set([...cur.wallets, to])]; await local.set('coinDash', cur); }
  if (pct > 0) {
    const j = await runSell({ mint: cd.mint, addresses: [to], pct, slippagePct: Math.max(CD_SELL_SLIP, Number(s.slippagePct)), route: cdRoute(cd) });
    const c2 = await cdGet();
    if (c2 && c2.mint === cd.mint) { c2.events.push({ at: j.startedAt, kind: 'sell', pct, wallets: 1, sol: null, by: 'you' }); await local.set('coinDash', c2); }
    out.sold = true;
  }
  cdRun();
  return out;
}

// Sell through one wallet: instead of a small sell from every wallet (one transaction each), pick the selling
// wallet with the biggest bag, top it up from the others only if it doesn't hold enough, and sell the whole
// amount from it in one transaction. Often no transfer is needed at all.
async function cdSellVia(cd, { addresses, supplyPct, pct }) {
  await tradeFree();
  const s = await settings();
  const locked = await lockedFor(s, cd.mint);
  const addrs = [...new Set((addresses?.length ? addresses : cd.wallets).filter(a => b58.isAddress(a) && !locked.has(a)))];
  if (!addrs.length) throw new Error('Every wallet picked is locked and never sells');
  const [h, bal] = await Promise.all([cdHoldings(s, cd.mint, addrs), balances(s.rpc, addrs)]);
  const info = cdMintInfo.get(cd.mint);
  const raw = (a) => BigInt(h.holdings[a] || 0);
  const holders = addrs.filter(a => raw(a) > 0n).sort((a, b) => (raw(b) > raw(a) ? 1 : raw(b) < raw(a) ? -1 : 0));
  if (!holders.length) throw new Error('None of those wallets hold this coin');
  const total = holders.reduce((t, a) => t + raw(a), 0n);
  let need = supplyPct != null ? BigInt(Math.round(Number(supplyPct) * 1e13)) : total * BigInt(Math.round(Number(pct) * 100)) / 10000n;
  if (!(need > 0n)) throw new Error('Sell amount must be above 0');
  if (need > total) need = total;
  // The seller: biggest bag among wallets that can pay fees.
  const to = holders.find(a => BigInt(bal[a] || 0) >= 5_000_000n);
  if (!to) throw new Error('None of the wallets holding the coin has 0.005 SOL for fees. Send one of them a little SOL.');
  const moves = [];
  let have = raw(to);
  for (const a of holders) { if (have >= need) break; if (a === to) continue; const take = raw(a) < need - have ? raw(a) : need - have; moves.push({ from: a, raw: take }); have += take; }
  const out = { to, moved: 0 };
  if (moves.length) {
    const toAta = await S.getAta(to, cd.mint, info.prog);
    const { value } = await S.rpc(s.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }]);
    const entries = [];
    for (const batch of chunk(moves, 5)) {
      const ixs = [S.ix.setCuLimit(40000 + 30000 * batch.length), S.ix.setCuPrice(BigInt(Math.max(Number(s.priorityMicroLamports) || 0, 200000)))];
      for (const m of batch) ixs.push(S.ix.transferChecked(await S.getAta(m.from, cd.mint, info.prog), cd.mint, toAta, m.from, m.raw, info.decimals, info.prog));
      const { message, numSigners } = S.compileMessage(to, ixs, value.blockhash);
      let tx = S.serializeTx(message, Array.from({ length: numSigners }, () => new Uint8Array(64)));
      for (const a of [to, ...batch.map(m => m.from)]) tx = S.applySignature(tx, a, await K.sign(await seedFor(a), message));
      entries.push({ signed: tx, batch });
    }
    await Promise.all(entries.map(async (e) => { try { e.signature = await S.sendRawTx(s.rpc, e.signed, { skipPreflight: true, maxRetries: 0 }); } catch (err) { e.error = err.message; } }));
    await S.confirmMany(s.rpc, entries.filter(e => e.signature), { timeoutMs: 30000, everyMs: 200, resendMs: 1000, onDone: (e, err) => { if (!err) e.ok = true; else e.error = err.message; } });
    let got = raw(to);
    for (const e of entries) if (e.ok) { out.moved += e.batch.length; for (const m of e.batch) got += m.raw; }
    if (got < need) need = got; // some transfers didn't land: sell what the wallet has
  }
  const j = await runSell({ mint: cd.mint, addresses: [to], pct: 100, raws: { [to]: need.toString() }, slippagePct: Math.max(CD_SELL_SLIP, Number(s.slippagePct)), route: cdRoute(cd) });
  const cur = await cdGet();
  if (cur && cur.mint === cd.mint) { cur.events.push({ at: j.startedAt, kind: 'sell', pct: Math.round(Number(need * 10000n / total)) / 100, wallets: 1 + out.moved, sol: null, by: 'you' }); cur.holdingsAt = 0; await local.set('coinDash', cur); }
  cdRun();
  return out;
}

// Claim pump.fun creator rewards for a wallet. pump.fun pays out everything that wallet has earned as a creator
// in one go (all of its coins), so no coin address is needed. The transaction is simulated first: Truth shows
// what it would pay and refuses to send if there is nothing to claim.
async function claimSim(s, tx, wallet, pre) {
  const own = await ownAccounts(wallet, WSOL_MINT);
  checkTradeTx(tx, { side: 'claim', route: 'PumpPortal', wallet, own, prio: 10_000n });
  return simulateSol(s.rpc, tx, wallet, pre, own);
}
async function claimCreatorFees(address, send) {
  if (!b58.isAddress(address)) throw new Error('Pick the creator (dev) wallet');
  const s = await settings();
  const seed = await seedFor(address);
  const who = ((await local.get('wallets')) || []).find(w => w.address === address)?.name || address.slice(0, 4) + '…';
  const have = BigInt((await balances(s.rpc, [address]))[address] || 0);
  if (have < 2_000_000n) throw new Error(`${who} has ${S.fromRaw(have, 9)} SOL, so it can't pay the network fee for the claim. Send it about 0.005 SOL, then try again. If ${who} isn't the wallet that created the coin, tick the creator wallet in the table first.`);
  let res;
  try { res = await fetch('https://pumpportal.fun/api/trade-local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ publicKey: address, action: 'collectCreatorFee', priorityFee: 0.00001, pool: 'pump' }), signal: AbortSignal.timeout(12000) }); }
  catch (e) { throw new Error('Couldn\'t reach PumpPortal to build the claim (' + e.message + ')'); }
  if (res.status === 400) throw new Error(`Nothing to claim for ${who}: PumpPortal has no creator fees it can claim for this wallet. If its coin shares fees between wallets, those are paid out on pump.fun itself.`);
  if (res.status !== 200) throw new Error('PumpPortal: ' + ((await res.text()).slice(0, 160) || `HTTP ${res.status}`));
  const tx = new Uint8Array(await res.arrayBuffer());
  const { signerKeys, numSigs, message } = S.splitTx(tx);
  if (signerKeys[0] !== address || numSigs !== 1) throw new Error('PumpPortal returned a claim for the wrong wallet');
  const sim = await claimSim(s, tx, address, have);
  if (sim.error) throw new Error(/AccountNotFound/i.test(sim.error) ? `${who} has no creator rewards account yet, so there is nothing to claim. Rewards show up after the coin it created has traded.` : /custom program error|insufficient|0x/i.test(sim.error) ? `Nothing to claim right now for ${who}.` : sim.error);
  const sol = sim.solChange ?? 0;
  if (!send) return { sol, address };
  if (!(sol > 0)) throw new Error('Nothing to claim right now for this wallet.');
  const signed = S.applySignature(tx, address, await K.sign(seed, message));
  const signature = await S.sendRawTx(s.rpc, signed);
  await S.waitForConfirm(s.rpc, signature);
  await logActivity({ kind: 'claim', at: Date.now(), from: address, asset: { kind: 'SOL', mint: null }, label: 'Creator rewards', per: String(Math.round(sol * 1e9)), decimals: 9, recipients: [address], notSent: [], signatures: [signature], error: null });
  return { sol, address, signature };
}

// Claim creator rewards from every wallet in the vault in one go. First call (send: false) checks each wallet
// by building and simulating its claim, and returns what each would pay. Second call (send: true, addresses)
// claims for those wallets: each claim is built and simulated again, and only sent if it pays out.
// A wallet that never created a coin, or has nothing waiting, is skipped; so is one too low on SOL for the fee.
async function claimAllFees({ send, addresses }) {
  const s = await settings();
  const all = ((await local.get('wallets')) || []);
  const list = send ? all.filter(w => (addresses || []).includes(w.address)) : all;
  if (!list.length) throw new Error(send ? 'Nothing picked to claim' : 'No wallets yet');
  const bal = await balances(s.rpc, list.map(w => w.address));
  let stop = false;
  const rows = await pool(list, 4, async (w) => {
    const row = { address: w.address, name: w.name || w.address.slice(0, 4) + '…', sol: 0, signature: null, note: '' };
    try {
      if (BigInt(bal[w.address] || 0) < 2_000_000n) { row.low = true; row.note = 'Too little SOL to pay the fee'; return row; }
      let res;
      for (let attempt = 1; ; attempt++) {
        res = await fetch('https://pumpportal.fun/api/trade-local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ publicKey: w.address, action: 'collectCreatorFee', priorityFee: 0.00001, pool: 'pump' }), signal: AbortSignal.timeout(12000) });
        if ((res.status === 429 || res.status >= 500) && attempt < 3) { await sleep(600 * attempt); continue; }
        break;
      }
      // PumpPortal answers 400 "Bad Request" when it has no claim to build for a wallet (it isn't the creator of
      // anything paying fees to it). Checked against live creator wallets: some build, some get exactly this.
      if (res.status === 400) { row.none = true; return row; }
      if (res.status !== 200) { row.failed = true; row.note = 'PumpPortal: ' + ((await res.text()).slice(0, 100) || `HTTP ${res.status}`); return row; }
      const tx = new Uint8Array(await res.arrayBuffer());
      const { signerKeys, numSigs, message } = S.splitTx(tx);
      if (signerKeys[0] !== w.address || numSigs !== 1) { row.failed = true; row.note = 'PumpPortal returned a claim for the wrong wallet'; return row; }
      if (stop) { row.failed = true; row.note = STOPPED; return row; }
      const sim = await claimSim(s, tx, w.address, bal[w.address]);
      if (stop) { row.failed = true; row.note = STOPPED; return row; }
      if (sim.error) { if (!/AccountNotFound|custom program error|insufficient|0x/i.test(sim.error)) { row.failed = true; row.note = sim.error; } return row; }   // otherwise: nothing to claim
      row.sol = Math.max(0, sim.solChange ?? 0);
      if (!send || !(row.sol > 0)) return row;
      const signed = S.applySignature(tx, w.address, await K.sign(await seedFor(w.address), message));
      const signature = await S.sendRawTx(s.rpc, signed);
      row.signature = signature;
      try { await S.waitForConfirm(s.rpc, signature); row.done = true; }
      catch (e) { row.failed = true; row.note = 'Sent, but not confirmed yet: check the wallet before trying again'; return row; }
      await logActivity({ kind: 'claim', at: Date.now(), from: w.address, asset: { kind: 'SOL', mint: null }, label: 'Creator rewards', per: String(Math.round(row.sol * 1e9)), decimals: 9, recipients: [w.address], notSent: [], signatures: [signature], error: null });
    } catch (e) { row.failed = true; row.note = e.message; if (isSafety(e)) stop = true; }
    return row;
  });
  const pay = rows.filter(r => r.sol > 0 && (!send || r.done));
  return { send: !!send, checked: rows.length, rows: rows.filter(r => r.sol > 0 || r.failed), low: rows.filter(r => r.low).length,
    failed: rows.filter(r => r.failed).length, count: pay.length, total: +pay.reduce((t, r) => t + r.sol, 0).toFixed(9) };
}

async function cdCall(msg) {
  const cd = await cdGet();
  if (msg.type === 'cdStart') { if ((await cdList()).some(x => x.mint === msg.mint)) await cdSwitch(msg.mint); else await cdStart(msg); return state(); }
  if (msg.type === 'cdGet') { const back = Date.now() - cdSeen > 10000; cdSeen = Date.now(); if (cd?.state === 'live') { if (back && cdWake) cdWake(); else cdRun(); } return { cd, pts: cd ? (await cdPtsGet(cd.mint)).pts : [], list: (await cdList()).map(x => ({ mint: x.mint, symbol: x.symbol, pnlPct: x.pnlPct ?? null })) }; }
  if (msg.type === 'cdSwitch') { await cdSwitch(msg.mint); return state(); }
  if (msg.type === 'cdSellVia') { if (!cd) throw new Error('No coin is being watched'); return cdSellVia(cd, msg); }
  if (msg.type === 'cdConsolidate') { if (!cd) throw new Error('No coin is being watched'); return cdConsolidate(cd, msg); }
  if (msg.type === 'cdClaim') {
    const r = await claimCreatorFees(msg.address || cd?.dev, !!msg.send);
    r.name = ((await local.get('wallets')) || []).find(w => w.address === r.address)?.name || '';
    if (msg.send && cd) { const cur = await cdGet(); if (cur && cur.mint === cd.mint) { cur.claimedLamports = (BigInt(cur.claimedLamports || 0) + BigInt(Math.round(r.sol * 1e9))).toString(); await local.set('coinDash', cur); } }
    return r;
  }
  if (msg.type === 'cdForget') { await local.set('coinDashList', (await cdList()).filter(x => x.mint !== msg.mint)); return state(); }
  if (!cd) throw new Error('No coin is being watched');
  if (msg.type === 'cdStop') { cd.state = 'stopped'; await cdSave(cd); await local.set('coinDashPts', await cdPtsGet(cd.mint)); }
  else if (msg.type === 'cdResume') { cd.state = 'live'; await cdSave(cd); cdRun(); }
  else if (msg.type === 'cdClear') { await cdArchive(cd); await local.remove('coinDash'); await local.remove('coinDashPts'); cdPts = null; }
  else if (msg.type === 'cdCost') { cd.costLamports = S.toRaw(String(msg.sol || '0'), 9).toString(); if (cd.chainBought != null) cd.costAdj = (BigInt(cd.costLamports) - BigInt(cd.chainBought)).toString(); await cdSave(cd); }
  else if (msg.type === 'cdWallets') { cd.wallets = (msg.wallets || []).filter(a => b58.isAddress(a)); cd.walletsManual = true; cd.holdingsAt = 0; cd.chainHold = null; await cdSave(cd); }
  else if (msg.type === 'cdRuleAdd') {
    const level = Number(msg.level), sellPct = Number(msg.sellPct);
    if (!['pnl', 'mcap', 'loss'].includes(msg.kind)) throw new Error('Pick when to sell');
    if (!(level > 0)) throw new Error('Enter the level that triggers the sell');
    if (!(sellPct > 0 && sellPct <= 100)) throw new Error('Sell percent must be 1–100');
    cd.rules.push({ id: Date.now().toString(36), kind: msg.kind, level, sellPct, wallets: msg.wallets?.length ? msg.wallets : null, fired: false });
    await cdSave(cd); cdRun();
  } else if (msg.type === 'cdRuleDel') { cd.rules = cd.rules.filter(r => r.id !== msg.id); await cdSave(cd); }
  else if (msg.type === 'cdRuleReset') { const r = cd.rules.find(x => x.id === msg.id); if (r) { r.fired = false; r.firedAt = null; r.redo = r.notBefore = 0; r.rearmedAt = Date.now(); } await cdSave(cd); cdRun(); }
  else if (msg.type === 'cdSell') {
    const s = await settings();
    const addrs = (msg.addresses?.length ? msg.addresses : cd.wallets).filter(a => BigInt(cd.holdings?.[a] || 0) > 0n);
    if (!addrs.length) throw new Error('None of those wallets hold this coin');
    let pct = Number(msg.pct);
    if (msg.supplyPct != null) {
      // Sell this share of the coin's total supply, taken evenly (same % of each bag) from these wallets.
      const held = addrs.reduce((t, a) => t + BigInt(cd.holdings[a] || 0), 0n);
      pct = Math.min(100, Math.round(Number(msg.supplyPct) / 100 * 1e15 / Number(held) * 10000) / 100);
    }
    if (!(pct > 0 && pct <= 100)) throw new Error('Sell percent must be above 0 and at most 100');
    const j = await runSell({ mint: cd.mint, addresses: addrs, pct, slippagePct: Math.max(CD_SELL_SLIP, Number(s.slippagePct)), route: cdRoute(cd), order: msg.order });
    cd.events.push({ at: j.startedAt, kind: 'sell', pct, wallets: addrs.length, sol: null, by: 'you' });
    await cdSave(cd); cdRun();
  } else if (msg.type === 'cdBuy') {
    const addrs = (msg.addresses || []).filter(a => b58.isAddress(a));
    if (!addrs.length) throw new Error('Pick the wallets to buy from');
    const j = await runBuy({ mint: cd.mint, addresses: addrs, mode: msg.mode === 'pct' ? 'pct' : 'sol', amount: msg.amount, route: cdRoute(cd) });
    cd.events.push({ at: j.startedAt, kind: 'buy', wallets: addrs.length, sol: null, by: 'you' });
    await cdSave(cd); cdRun();
  } else throw new Error('Unknown dashboard action');
  return state();
}
cdGet().then(cd => { if (cd?.state === 'live') cdRun(); }).catch(() => {});

// USD prices from Jupiter (best effort; the UI shows nothing when this fails).
const WSOL_MINT = 'So11111111111111111111111111111111111111112';
const priceCache = new Map(); // mint -> { usd, at }
async function usdPrices(mints) {
  const out = {};
  const need = [];
  for (const m of new Set(mints)) { const c = priceCache.get(m); if (c && Date.now() - c.at < 15000) out[m] = c.usd; else need.push(m); }
  for (const part of chunk(need, 50)) {
    try {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000);
      const r = await fetch('https://lite-api.jup.ag/price/v3?ids=' + part.join(','), { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) continue;
      const j = await r.json();
      for (const m of part) { const usd = j?.[m]?.usdPrice ?? null; priceCache.set(m, { usd, at: Date.now() }); out[m] = usd; }
    } catch { for (const m of part) out[m] = null; }
  }
  return out;
}

// ---------------- PnL across all wallets (pump.fun public endpoints) ----------------
let pnlCache = { at: 0, key: '', data: null };
async function fetchJson(url, init) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 12000);
  try { const r = await fetch(url, { ...(init || {}), signal: ctrl.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); }
  finally { clearTimeout(t); }
}
// ---------------- PnL from each wallet's on-chain trades (Helius) ----------------
// pump.fun's portfolio only lists coins a wallet still holds, so sold bags drop out of it. With a Helius
// RPC key we read every wallet's own trade history instead: each swap's SOL in/out per coin, wherever it
// was traded. Results are cached per wallet and only new transactions are fetched after the first load.
const HISTORY_DAYS = 30, FIRST_TXS = 600, MORE_TXS = 2000;
function heliusKey(rpcUrl) { const m = /helius-rpc\.com.*[?&]api-key=([\w-]+)/i.exec(rpcUrl || ''); return m ? m[1] : null; }
// Everything new in an address's history since `newest`, oldest first. Helius's ready-parsed history costs 100 credits
// a request, even when nothing is new, and with many wallets it ate a $500 plan in under a month. This asks for
// the list of signatures first (1 credit), then reads only the new ones: 1 credit each, or 10 per 100 when there are many.
const txSeen = new Map();   // signature -> transaction. One bundle holds several of your wallets, so it is read once for all
const keepTx = (sig, tx) => { txSeen.set(sig, tx); if (txSeen.size > 1500) for (const k of [...txSeen.keys()].slice(0, 500)) txSeen.delete(k); return tx; };
async function newTxs(s, address, { newest = null, max = 3000, since = 0 } = {}) {
  let sigs = [], before = null, partial = false;
  while (sigs.length < max) {
    const limit = Math.min(1000, max - sigs.length), r = await S.rpc(s.rpc, 'getSignaturesForAddress', [address, { limit, commitment: 'confirmed', ...(before ? { before } : {}), ...(newest ? { until: newest } : {}) }], 3) || [];
    sigs.push(...r); if (r.length < limit || (since && r[r.length - 1].blockTime < since)) break;
    before = r[r.length - 1].signature; partial = sigs.length >= max;
  }
  const top = sigs[0]?.signature || null; if (since) sigs = sigs.filter(x => !(x.blockTime < since));
  const want = sigs.filter(x => !x.err).map(x => x.signature), got = new Map(), missing = () => want.filter(x => !got.has(x));
  const fromCache = () => { for (const x of want) if (!got.has(x) && txSeen.has(x)) got.set(x, txSeen.get(x)); };
  fromCache();
  if (missing().length > 10 && /helius/i.test(s.rpc)) {
    let token = null;
    try {
      for (let n = 0; n < Math.ceil(sigs.length / 100) + 2 && missing().length > 10; n++) {
        const r = await S.rpc(s.rpc, 'getTransactionsForAddress', [address, { transactionDetails: 'full', encoding: 'json', maxSupportedTransactionVersion: 1, sortOrder: 'desc', limit: 100, commitment: 'confirmed', filters: { status: 'succeeded' }, ...(token ? { paginationToken: token } : {}) }], 3);
        for (const tx of r?.data || []) { const sig = tx?.transaction?.signatures?.[0]; if (sig && tx.meta) got.set(sig, keepTx(sig, tx)); }
        token = r?.paginationToken; if (!token || !r.data?.length) break;
      }
    } catch (e) { console.warn('history page not used', e); }
  }
  await pool(missing(), 6, async (sig) => {
    const tx = txSeen.get(sig) || await S.rpc(s.rpc, 'getTransaction', [sig, { encoding: 'json', maxSupportedTransactionVersion: 1, commitment: 'confirmed' }], 4);
    if (!tx) throw new Error('A transaction is not readable yet');   // nothing is saved for this wallet: it is read again next time
    got.set(sig, keepTx(sig, tx));
  });
  return { txs: want.reverse().map(x => got.get(x)), newest: top, partial };
}
const txKeys = (tx) => { const msg = tx.transaction?.message || {}, l = tx.meta?.loadedAddresses; return [...(msg.accountKeys || []).map(k => typeof k === 'string' ? k : k.pubkey), ...(l?.writable || []), ...(l?.readonly || [])]; };
// pump.fun bonding curve, PumpSwap AMM and the Pump fee-sharing program: SOL that lands in the wallet from
// one of these with no coin moving is a creator-fee claim.
const PUMP_PROGRAMS = new Set(['6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA', 'pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ']);
const touchesPump = (tx, keys) => [...(tx.transaction?.message?.instructions || []), ...(tx.meta?.innerInstructions || []).flatMap(x => x.instructions || [])].some(i => PUMP_PROGRAMS.has(i.programId || keys[i.programIdIndex]));
// What is kept per wallet: every coin movement as a row [unix seconds, coin index, tokens, SOL, signature start],
// and creator-fee claims as [unix seconds, SOL]. PnL and the chart are worked out from these rows for all the
// wallets together (see replayTrades), so a bag bought in one wallet and sold from another is counted right.
const HIST_KEY = 'chainPnl_v4', HIST_ROWS = 4000;
function applyTrade(tx, addr, c) {
  const meta = tx?.meta; if (!meta || meta.err) return;
  const keys = txKeys(tx), me = keys.indexOf(addr), tok = {}, raw = {}, decs = {}; let sol = me >= 0 ? Number(meta.postBalances[me]) - Number(meta.preBalances[me]) : 0;
  const addBal = (list, sign) => { for (const b of list || []) { if (b.owner !== addr) continue; const x = sign * Number(b.uiTokenAmount?.amount || 0); if (b.mint === WSOL_MINT) sol += x; else { raw[b.mint] = (raw[b.mint] || 0) + x; decs[b.mint] = b.uiTokenAmount?.decimals || 0; } } };   // wrapped SOL counts as SOL
  addBal(meta.postTokenBalances, 1); addBal(meta.preTokenBalances, -1);
  for (const m in raw) tok[m] = raw[m] / 10 ** decs[m];
  const ts = tx.blockTime || 0;
  const changed = Object.keys(tok).filter(m => Math.abs(tok[m]) > 0);
  if (!changed.length) {
    if (sol > 0 && touchesPump(tx, keys)) { c.fees = (c.fees || 0) + sol / 1e9; c.feeClaims = (c.feeClaims || 0) + 1; (c.fev ||= []).push([ts, +(sol / 1e9).toFixed(6)]); if (c.fev.length > 2000) c.fev.splice(0, c.fev.length - 2000); }
    return;
  }
  c.rows ||= []; c.mintIx ||= [];
  for (const m of changed) {
    let i = c.mintIx.indexOf(m); if (i < 0) i = c.mintIx.push(m) - 1;
    // SOL only counts when one coin moved: with several coins in one transaction there is no telling which it paid for.
    c.rows.push([ts, i, tok[m], changed.length === 1 ? +(sol / 1e9).toFixed(9) : 0, String(tx.transaction?.signatures?.[0] || '').slice(0, 10)]);
  }
  if (c.rows.length > HIST_ROWS) { c.rows.splice(0, c.rows.length - HIST_ROWS); c.cut = true; }
}
// Replays every wallet's rows in time order, coin by coin, at average cost.
//  buy   tokens in, SOL out: adds to that wallet's cost
//  sell  tokens out, SOL in: profit = SOL in - the cost of the tokens sold
//  move  between two of these wallets (both sides are in the same transaction): the cost travels with the tokens
//  out   to a wallet that isn't one of these: its cost leaves with it, no profit or loss
// A sell of tokens with no buy in the history (bought before the history starts) has no cost to compare
// against, so it is left out rather than counted as pure profit.
function replayTrades(addresses, hist, since = 0) {
  const byMint = new Map();
  for (const w of addresses) { const c = hist[w]; for (const r of c?.rows || []) { const m = c.mintIx[r[1]]; let l = byMint.get(m); if (!l) byMint.set(m, l = []); l.push({ w, ts: r[0], d: r[2], sol: r[3], sig: r[4] }); } }
  const pos = new Map(), events = [];   // pos: wallet -> coin -> state
  const stOf = (w, m) => { let a = pos.get(w); if (!a) pos.set(w, a = new Map()); let x = a.get(m); if (!x) a.set(m, x = { qty: 0, cost: 0, realized: 0, buySol: 0, basis: 0, proc: 0, sells: 0, last: 0, from: new Set(), realizedIn: 0, buyIn: 0, sellsIn: 0, act: false }); return x; };
  for (const [m, list] of byMint) {
    const bySig = new Map();
    for (const e of list) { const k = e.sig + ':' + e.ts; let g = bySig.get(k); if (!g) bySig.set(k, g = []); g.push(e); }
    const ops = [];
    for (const g of bySig.values()) {
      const ins = g.filter(e => e.d > 0), outs = g.filter(e => e.d < 0);
      if (ins.length && outs.length && new Set(g.map(e => e.w)).size > 1) ops.push({ ts: g[0].ts, k: 1, ins, outs });
      else for (const e of g) ops.push({ ts: e.ts, k: e.d > 0 && e.sol < 0 ? 0 : e.d < 0 && e.sol > 0 ? 2 : 1, e });
    }
    ops.sort((x, y) => x.ts - y.ts || x.k - y.k);
    for (const op of ops) {
      if (op.ins) {   // a move between your wallets: fees and rent paid on it join the cost
        let moved = 0, fee = 0; const total = op.ins.reduce((t, e) => t + e.d, 0);
        for (const e of op.outs) { const a = stOf(e.w, m), part = a.qty > 1e-9 ? Math.min(1, -e.d / a.qty) : 0, c = a.cost * part; a.cost -= c; a.qty += e.d; moved += c; fee -= e.sol; }
        for (const e of op.ins) fee -= e.sol;
        const moverAct = op.outs.some(e => stOf(e.w, m).act);
        for (const e of op.ins) { const a = stOf(e.w, m), c = (moved + Math.max(0, fee)) * e.d / total; a.qty += e.d; a.cost += c; a.basis += c; if (moverAct || e.ts >= since) a.act = true; for (const o of op.outs) a.from.add(o.w); }
        continue;
      }
      const e = op.e, a = stOf(e.w, m);
      if (op.k === 0) { a.qty += e.d; a.cost += -e.sol; a.buySol += -e.sol; a.basis += -e.sol; a.last = Math.max(a.last, e.ts); if (e.ts >= since) { a.buyIn += -e.sol; a.act = true; } }
      else if (op.k === 2) {
        const sold = -e.d, covered = Math.min(sold, Math.max(0, a.qty));
        if (covered > 1e-9) {
          const c = a.cost * Math.min(1, covered / a.qty), gain = e.sol * (covered / sold) - c;
          a.cost -= c; a.realized += gain; a.proc += e.sol; a.sells++; events.push([e.ts, +gain.toFixed(6), e.w]);
          if (e.ts >= since) { a.realizedIn += gain; a.sellsIn++; a.act = true; }
        } else a.unknown = true;
        a.qty += e.d; a.last = Math.max(a.last, e.ts);
      }
      else if (e.d < 0) { const part = a.qty > 1e-9 ? Math.min(1, -e.d / a.qty) : 0; a.cost -= a.cost * part; a.qty += e.d; }
      else a.qty += e.d;   // sent in from outside: tokens with no cost
    }
  }
  return { pos, events };
}
async function syncHistory(s, addr, c) {
  const r = await newTxs(s, addr, { newest: c.newest || null, max: c.newest ? MORE_TXS : FIRST_TXS, since: c.newest ? 0 : Date.now() / 1000 - HISTORY_DAYS * 86400 });
  for (const tx of r.txs) { applyTrade(tx, addr, c); if (tx.blockTime) c.oldest = c.oldest ? Math.min(c.oldest, tx.blockTime) : tx.blockTime; }
  if (r.newest) c.newest = r.newest;
  c.syncedAt = Date.now();
  return c;
}
// The trade history is kept in IndexedDB, not with the rest of Truth's data: with many wallets it runs to several
// MB, more than a website's 5 MB of ordinary storage holds, and a failed save there took the whole PnL page down.
// It stays in memory for the session either way, so PnL still works where IndexedDB is blocked (private windows).
let histMem = null;
const histDb = () => new Promise((res, rej) => { const r = indexedDB.open('truth-history', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function histLoad() {
  if (histMem) return histMem;
  try { const db = await histDb(); histMem = await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(HIST_KEY); q.onsuccess = () => res(q.result || {}); q.onerror = () => rej(q.error); }); db.close(); }
  catch { histMem = {}; }
  return histMem;
}
async function histSave() {
  try { const db = await histDb(); await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(histMem, HIST_KEY); t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); db.close(); }
  catch (e) { console.warn('trade history not saved', e); }
}
let chainSyncing = null, histTidied = false, histProg = { done: 0, total: 0 };
async function chainPnl(key, addresses, force) {
  const s = await settings();
  const all = await histLoad();
  if (!histTidied) { histTidied = true; for (const k of ['chainPnl_v3', 'chainPnl_v4']) { try { await local.remove(k); } catch {} } }   // earlier copies kept in ordinary storage
  // Every trade and every fee claim changes a wallet's SOL balance, so one balance read for all wallets says
  // which ones have anything new. Only those are read again (plus any not read for 30 minutes, for coins sent
  // in without SOL moving). Before, every wallet was asked again every 3 minutes, one request each.
  let lam = null;
  if (!force) { try { lam = await balances((await settings()).rpc, addresses); } catch {} }
  const now = Date.now();
  const stale = addresses.filter(a => {
    const c = all[a];
    if (force || !c) return true;
    if (c.error) return now - (c.errAt || 0) > 60000;   // a wallet that failed is tried once a minute, not on every check
    if (!c.syncedAt) return true;
    if (!lam) return now - c.syncedAt > 180000;
    return String(lam[a] ?? '') !== String(c.lam ?? '') ? now - c.syncedAt > 15000 : now - c.syncedAt > 1800000;
  });
  if (stale.length) {
    let lam2 = lam;
    if (!lam2) { try { lam2 = await balances((await settings()).rpc, stale); } catch {} }
    chainSyncing ||= (async () => {
      try {
        let n = 0; histProg = { done: 0, total: stale.length };
        await pool(stale, 8, async (a) => {
          try { const c = await syncHistory(s, a, { ...(all[a] || {}), rows: [...(all[a]?.rows || [])], mintIx: [...(all[a]?.mintIx || [])], fev: [...(all[a]?.fev || [])] }); c.error = null; c.lam = lam2 ? String(lam2[a] ?? '') : null; all[a] = c; histProg.done++; }
          catch (e) { all[a] = { ...(all[a] || {}), error: e.message, errAt: Date.now() }; histProg.done++; }
          if (++n % 8 === 0) await histSave();   // keep what's read so far if the page is closed part-way
        });
        await histSave();
      } finally { chainSyncing = null; }
    })();
    await chainSyncing;
  }
  return all;
}
async function pnlFromChain(key, addresses, force) {
  // Every wallet in Truth is replayed, not just this group's: a bag sent here from a wallet in another group brings
  // its cost with it. Before, it arrived with no cost and selling it counted as pure profit. Only this group is shown.
  const mine = new Set(addresses), replayed = [...addresses, ...(await groupsInfo()).all.map(w => w.address).filter(a => !mine.has(a))];
  const [hist, overview] = await Promise.all([
    chainPnl(key, replayed, force),
    fetchJson('https://profile-api.pump.fun/wallet-overview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallets: addresses }) }).catch(() => ({ wallets: {} })),
  ]);
  const { pos, events: allEvents } = replayTrades(replayed, hist), events = allEvents.filter(e => mine.has(e[2]));
  const shown = (a) => a.basis > 0 && (a.sells > 0 || a.qty > 1e-6);   // something to measure, and still held or sold
  const openMints = new Set(), metaMints = new Set();
  for (const [w, coins] of pos) if (mine.has(w)) for (const [m, a] of coins) if (shown(a)) { metaMints.add(m); if (a.qty > 1e-6) openMints.add(m); }
  const [prices, meta] = await Promise.all([usdPrices([WSOL_MINT, ...openMints]), tokenMeta([...metaMints])]);
  const solUsd = prices[WSOL_MINT] || Object.values(overview?.wallets || {}).find(o => o.sol_price_usd)?.sol_price_usd || 0;
  let oldest = 0;
  for (const addr of addresses) { const c = hist[addr] || {}; if (c.oldest) oldest = oldest ? Math.min(oldest, c.oldest) : c.oldest; }
  // The figures for everything (since = 0) or for one time period (since = unix seconds). For a period:
  //   realized   = profit on sells made in the period, plus creator fees claimed in it
  //   bought     = SOL spent on buys in the period
  //   unrealized = open bags of coins you bought or sold in the period, at today's price against their cost
  //   coins      = only the ones traded in the period
  // The cost of a sell always comes from the whole history, so selling an older bag in the period is right.
  const build = (since) => {
    const P = since ? replayTrades(replayed, hist, since).pos : pos;
    const wallets = [], positions = [];
    for (const addr of addresses) {
      const c = hist[addr] || {}, ov = overview?.wallets?.[addr] || {};
      const feeSol = since ? (c.fev || []).reduce((t, [ts, v]) => t + (ts >= since ? v : 0), 0) : (c.fees || 0);
      const w = { address: addr, error: c.error || null, valueUsd: ov.total_value_usd ?? null, sol: ov.native_balance_sol ?? null, realized: 0, unrealized: 0, bought: 0, open: 0, closed: 0, fees: feeSol * solUsd, feeSol };
      w.realized += w.fees; // claimed creator fees count as profit
      for (const [mint, a] of P.get(addr) || []) {
        w.bought += (since ? a.buyIn : a.buySol) * solUsd;   // what this wallet paid, even if the bag was then moved to another wallet
        if (!shown(a) || (since && !a.act)) continue;
        const h = a.qty > 1e-6 ? a.qty : 0, exited = !h, price = prices[mint];
        const valueUsd = !exited && price > 0 ? h * price : null;
        const unrealizedUsd = valueUsd != null ? valueUsd - a.cost * solUsd : 0;
        const real = since ? a.realizedIn : a.realized;
        const realizedUsd = real * solUsd, pnlUsd = realizedUsd + unrealizedUsd, costUsd = a.basis * solUsd;
        positions.push({ wallet: addr, mint, group: a.from.size ? a.from.size + 1 : 0, live: valueUsd != null, valueUsd, costBasisUsd: exited ? null : a.cost * solUsd, realizedUsd, name: meta[mint]?.name || null, symbol: meta[mint]?.symbol || null, image: meta[mint]?.icon || null,
          pnlUsd, pct: costUsd > 0 ? pnlUsd / costUsd * 100 : 0, boughtUsd: costUsd, held: h, exited, pnlSol: real + (valueUsd != null && solUsd ? valueUsd / solUsd - a.cost : 0), last: a.last });
        w.realized += realizedUsd; w.unrealized += unrealizedUsd;
        if (exited) w.closed++; else w.open++;
      }
      wallets.push(w);
    }
    const sum = (k) => wallets.reduce((x, w) => x + (Number(w[k]) || 0), 0);
    const totals = { valueUsd: sum('valueUsd'), sol: sum('sol'), realized: sum('realized'), unrealized: sum('unrealized'), bought: sum('bought'), open: sum('open'), closed: sum('closed'), fees: sum('fees'), feeSol: sum('feeSol') };
    totals.pnl = totals.realized + totals.unrealized;
    totals.pct = totals.bought > 0 ? totals.pnl / totals.bought * 100 : null;
    totals.pnlSol = solUsd ? totals.pnl / solUsd : null;
    return { totals, wallets, positions: positions.sort((x, y) => y.pnlUsd - x.pnlUsd) };
  };
  const data = { at: Date.now(), solPrice: solUsd || null, source: 'chain', historyFrom: oldest ? oldest * 1000 : null, ...build(0) };
  const nowS = Math.floor(Date.now() / 1000);
  data.periods = Object.fromEntries(PNL_PERIODS.map(([k, secs]) => [k, build(nowS - secs)]));
  pnlBuild = { key: addresses.join(','), build };
  // Cumulative realized profit over time across the group (sells + creator fees), in SOL. Same sells, same
  // profit per sell as the totals above, so the chart ends on the realized figure.
  const ev = [...events, ...addresses.flatMap(a => hist[a]?.fev || [])].sort((x, y) => x[0] - y[0]);
  let run = 0; const series = ev.map(([t, v]) => [t * 1000, +(run += v).toFixed(6)]);
  data.series = series.length > 400 ? series.filter((_, i) => i % Math.ceil(series.length / 400) === 0 || i === series.length - 1) : series;
  data.realizedSol = +run.toFixed(6);
  // Realized profit per hour (start sec, SOL, count) for the monthly calendar. Hours, not days, so the page
  // can group them into days in the user's own time zone. Not downsampled like the chart series.
  const hrs = new Map();
  for (const [t, v] of ev) { const h = Math.floor(t / 3600) * 3600, o = hrs.get(h) || [h, 0, 0]; o[1] += v; o[2]++; hrs.set(h, o); }
  data.hours = [...hrs.values()].map(([h, v, n]) => [h, +v.toFixed(6), n]);
  return data;
}
const PNL_PERIODS = [['1h', 3600], ['24h', 86400], ['7d', 604800], ['30d', 2592000]];
let pnlBuild = null;   // the last chain PnL's figure builder, so the page can ask for any custom period (min 1 hour)

async function pnlAll(addresses, force) {
  let chainErr = null;
  const key = addresses.join(',');
  if (!force && pnlCache.data && pnlCache.key === key && Date.now() - pnlCache.at < 20000) return pnlCache.data;
  const hk = heliusKey((await settings()).rpc);
  if (hk) {
    try { const data = await pnlFromChain(hk, addresses, force); pnlCache = { at: Date.now(), key, data }; saveSnap('pnlSnap', key, { ...data, periods: undefined }); return data; }
    catch (e) { console.warn('chain PnL failed, using pump.fun', e); chainErr = e.message || String(e); }
  }
  const [overview, portfolios] = await Promise.all([
    fetchJson('https://profile-api.pump.fun/wallet-overview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallets: addresses }) }).catch(() => ({ wallets: {} })),
    Promise.all(addresses.map(a => fetchJson(`https://frontend-api-v3.pump.fun/user-portfolio/${a}`).then(j => ({ a, j })).catch(() => ({ a, err: 'pump.fun blocks this from websites. Add a Helius RPC in Settings for PnL.' })))),
  ]);
  const wallets = [];
  const positions = [];
  let solPrice = null;
  // pump.fun only reprices a position when that wallet trades, so open bags look frozen.
  // Reprice them at the live price: realized + (held × price now − cost basis).
  const openMints = [...new Set(portfolios.flatMap(({ j }) => (j?.positions || []).filter(p => !p.isExited && Number(p.amountHeld) > 0).map(p => p.coinMint)))];
  const live = openMints.length ? await usdPrices(openMints).catch(() => ({})) : {};
  for (const { a, j, err } of portfolios) {
    const ov = overview?.wallets?.[a] || {};
    if (ov.sol_price_usd) solPrice = ov.sol_price_usd;
    const w = { address: a, error: err || null, valueUsd: ov.total_value_usd ?? null, sol: ov.native_balance_sol ?? null, since: ov.first_tx_timestamp ?? null, realized: 0, unrealized: 0, bought: 0, open: 0, closed: 0 };
    for (const p of j?.positions || []) {
      let pnl = Number(p.pnlUsd) || 0, pct = Number(p.pnlPercentage) || 0, liveUsd = null;
      const held = Number(p.amountHeld) || 0, basis = Number(p.costBasisUsd), price = live[p.coinMint];
      if (!p.isExited && held > 0 && price > 0 && Number.isFinite(basis)) {
        liveUsd = held * price;
        pnl = (Number(p.realizedPnlUsd) || 0) + liveUsd - basis;
        const bought = Number(p.amountBoughtUsd) || basis;
        pct = bought > 0 ? pnl / bought * 100 : pct;
      }
      const row = { wallet: a, live: liveUsd != null, valueUsd: liveUsd ?? (Number(p.valueUsd) || null), costBasisUsd: Number.isFinite(basis) ? basis : null, realizedUsd: Number(p.realizedPnlUsd) || 0, mint: p.coinMint, name: p.coin?.name || p.callout?.coin?.name || null, symbol: p.coin?.symbol || p.callout?.coin?.symbol || null, image: p.coin?.imageUri || p.coin?.image_uri || null, pnlUsd: pnl, pct, boughtUsd: Number(p.amountBoughtUsd) || 0, held: Number(p.amountHeld) || 0, exited: !!p.isExited };
      positions.push(row);
      w.bought += row.boughtUsd;
      if (row.exited) { w.realized += pnl; w.closed++; } else { w.unrealized += pnl; w.open++; }
    }
    wallets.push(w);
  }
  const sum = (k) => wallets.reduce((x, w) => x + (Number(w[k]) || 0), 0);
  const data = {
    at: Date.now(), solPrice,
    totals: { valueUsd: sum('valueUsd'), sol: sum('sol'), realized: sum('realized'), unrealized: sum('unrealized'), bought: sum('bought'), open: sum('open'), closed: sum('closed') },
    wallets, positions: positions.sort((x, y) => y.pnlUsd - x.pnlUsd),
  };
  data.totals.pnl = data.totals.realized + data.totals.unrealized;
  data.totals.pct = data.totals.bought > 0 ? data.totals.pnl / data.totals.bought * 100 : null;
  data.chainError = chainErr; data.noHelius = !hk;
  pnlCache = { at: Date.now(), key, data };
  saveSnap('pnlSnap', key, data);
  return data;
}

// ---------------- bundle trade log + all-wallet portfolio ----------------
// Callouts and sends, for the Activity tab (bundle trades use tradeLog below).
async function logActivity(entry) {
  try {
    const log = (await local.get('activityLog')) || [];
    log.unshift(entry);
    await local.set('activityLog', log.slice(0, 60));
  } catch {}
}
async function distributeLogged(msg) {
  const base = { kind: 'send', at: Date.now(), from: msg.from, asset: { kind: msg.asset?.kind, mint: msg.asset?.mint || null }, label: String(msg.label || '').slice(0, 40) || null, per: String(msg.perRecipient), decimals: msg.asset?.kind === 'SOL' ? 9 : (msg.asset?.decimals ?? 0), recipients: [...new Set(msg.recipients || [])].filter(r => r !== msg.from) };
  try {
    const r = await distribute(msg);
    await logActivity({ ...base, notSent: r.notSent, signatures: r.results.filter(x => x.ok).map(x => x.signature), error: r.results.find(x => !x.ok)?.error || null });
    return r;
  } catch (e) {
    await logActivity({ ...base, notSent: base.recipients, signatures: [], error: e.message });
    throw e;
  }
}
async function logTrade(job) {
  try {
    const log = (await local.get('tradeLog')) || [];
    log.unshift({ at: job.startedAt, side: job.side === 'launch' ? 'buy' : job.side, mint: job.mint, pct: job.pct || null,
      rows: job.rows.filter(r => !(r.kol && r.ext)).map(r => ({ address: r.address, state: r.state, lamports: r.lamports || null, tokenRaw: r.tokenRaw || null, decimals: r.decimals ?? null, signature: r.signature || null, solChange: r.solChange ?? null, error: r.error || null })) });
    await local.set('tradeLog', log.slice(0, 60));
  } catch {}
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}
const metaCache = new Map(); // mint -> { symbol, name, icon, at }
async function tokenMeta(mints) {
  const out = {}, need = [];
  for (const m of new Set(mints)) { const c = metaCache.get(m); if (c && Date.now() - c.at < 3600000) out[m] = c; else need.push(m); }
  for (const part of chunk(need, 50)) {
    try {
      const j = await fetchJson('https://lite-api.jup.ag/tokens/v2/search?query=' + part.join(','));
      for (const t of Array.isArray(j) ? j : []) { const v = { symbol: t.symbol || null, name: t.name || null, icon: t.icon || null, at: Date.now() }; metaCache.set(t.id, v); out[t.id] = v; }
    } catch {}
  }
  return out;
}
// Last result per wallet set, kept in storage so the popup can show it instantly (even after Chrome
// stops the service worker) while fresh numbers load in the background.
async function saveSnap(name, key, data) {
  try {
    const all = (await local.get(name)) || {};
    all[key] = data;
    const keys = Object.keys(all);
    if (keys.length > 6) for (const k of keys.sort((x, y) => (all[x]?.at || 0) - (all[y]?.at || 0)).slice(0, keys.length - 6)) delete all[k];
    await local.set(name, all);
  } catch {}
}
async function loadSnap(name, key) { try { return ((await local.get(name)) || {})[key] || null; } catch { return null; } }
const scopeKey = async () => (await scopedWallets()).map(w => w.address).join(',');

// Token accounts of one wallet (both token programs, fetched at the same time).
async function tokenAccounts(rpcUrl, a) {
  const [l1, l2] = await Promise.all([S.TOKEN_PROGRAM, S.TOKEN_2022_PROGRAM].map(pid =>
    S.rpc(rpcUrl, 'getTokenAccountsByOwner', [a, { programId: pid }, { encoding: 'jsonParsed', commitment: 'confirmed' }], 2).then(r => ({ pid, r }))));
  const toks = [], empty = [];
  for (const { pid, r } of [l1, l2]) for (const acc of r.value) {
    const t = acc.account.data.parsed.info;
    if (t.tokenAmount.amount !== '0') toks.push({ mint: t.mint, account: acc.pubkey, program: pid, raw: t.tokenAmount.amount, decimals: t.tokenAmount.decimals, ui: Number(t.tokenAmount.uiAmountString) });
    else if (t.state !== 'frozen') empty.push({ account: acc.pubkey, program: pid, lamports: String(acc.account.lamports || 0), mint: t.mint });
  }
  return { toks, empty };
}

let portCache = { at: 0, key: '', data: null };
let portEarly = null;   // SOL per wallet, known long before every wallet's coins are read: shown while the coins load
const TOK_MAX_AGE = 120000; // re-scan a wallet's coins at least every 2 minutes even if its SOL didn't move
// ---------------- what a coin would actually fill for if every wallet sold it at once ----------------
// Market-cap value (held × price) ignores price impact: selling 10 wallets' bags drops the price as it
// goes. Here the group's whole bag is quoted as ONE sell, like it all sat in one wallet.
// Bonding-curve coins: exact curve math from the on-chain curve account (fees included).
// Graduated coins: a Jupiter quote for the full amount.
const PUMP_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const PUMP_SELL_FEE = 0.0125; // pump.fun bonding-curve sell fees (protocol + creator), approx.
const exitCache = new Map(); // mint:raw -> { sol, at }
const u64 = (d, o) => { let v = 0n; for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(d[o + i]); return v; };
async function exitFills(rpcUrl, items, opts = {}) {
  const out = {}, need = [];
  for (const it of items) {
    if (!(BigInt(it.raw) > 0n)) continue;
    const c = exitCache.get(it.mint + ':' + it.raw);
    if (!opts.fresh && c && Date.now() - c.at < 20000) out[it.mint] = c.sol; else need.push(it);
  }
  if (!need.length) return out;
  const seed = new TextEncoder().encode('bonding-curve');
  const curves = await Promise.all(need.map(async it => (await S.findProgramAddress([seed, b58.decode(it.mint)], PUMP_PROGRAM))[0]));
  const accs = {};
  for (let i = 0; i < curves.length; i += 100) {
    try {
      const r = await S.rpc(rpcUrl, 'getMultipleAccounts', [curves.slice(i, i + 100), { encoding: 'base64', commitment: 'confirmed' }], 3);
      r.value.forEach((v, k) => { if (v?.data?.[0]) accs[need[i + k].mint] = Uint8Array.from(atob(v.data[0]), ch => ch.charCodeAt(0)); });
    } catch {}
  }
  const viaJup = [];
  for (const it of need) {
    const d = accs[it.mint];
    if (d && d.length >= 49 && d[48] === 0) {
      const vTok = u64(d, 8), vSol = u64(d, 16), realSol = u64(d, 32), amt = BigInt(it.raw);
      let lam = vSol * amt / (vTok + amt);
      if (lam > realSol) lam = realSol;
      out[it.mint] = Number(lam) / 1e9 * (1 - PUMP_SELL_FEE);
      exitCache.set(it.mint + ':' + it.raw, { sol: out[it.mint], at: Date.now() });
    } else viaJup.push(it);
  }
  await pool(viaJup, 3, async (it) => {
    try {
      const q = new URLSearchParams({ inputMint: it.mint, outputMint: WSOL_MINT, amount: String(it.raw), slippageBps: '50' });
      const j = await fetchJson('https://lite-api.jup.ag/swap/v1/quote?' + q);
      if (j?.outAmount) { out[it.mint] = Number(j.outAmount) / 1e9; exitCache.set(it.mint + ':' + it.raw, { sol: out[it.mint], at: Date.now() }); }
    } catch {}
  });
  return out;
}

async function portfolioAll(force) {
  const wallets = await scopedWallets();
  const addresses = wallets.map(w => w.address);
  const key = addresses.join(',');
  if (!force && portCache.data && portCache.key === key && Date.now() - portCache.at < 30000) return portCache.data;
  const s = await settings();
  // PnL can take much longer (wallet history); use what's already known and let it refresh on its own.
  const pnlData = pnlCache.data && pnlCache.key === key ? pnlCache.data : await loadSnap('pnlSnap', key);
  // SOL balances first: one request per 100 wallets. Coin holdings cost 2 requests per wallet, so only
  // re-scan wallets whose SOL moved (any buy/sell/fee changes it), that had an error, or whose scan is
  // older than TOK_MAX_AGE. Idle refreshes go from ~2 requests per wallet to about one in total.
  const prev = portCache.data && portCache.key === key ? portCache.data : await loadSnap('portSnap', key);
  const prevBy = new Map((prev?.wallets || []).map(w => [w.address, w]));
  let bal;
  try { bal = await balances(s.rpc, addresses); }
  catch (e) {
    // Don't blank the whole wallet list on one failed balance read: keep the last known SOL and say so.
    if (!prev) throw e;
    bal = Object.fromEntries(addresses.map(a => [a, prevBy.get(a)?.lamports ?? '0']));
  }
  const early = portEarly = { key, bal, done: 0, total: addresses.length };
  const holdings = await pool(addresses, 20, async (a) => {
    try { return await readCoins(a); } finally { early.done++; }
  });
  async function readCoins(a) {
    const pw = prevBy.get(a);
    // A wallet with no SOL at all has almost never held a coin: skip its two token scans unless it held some before.
    if (String(bal[a] ?? 0) === '0' && !pw?.tokAcc?.length) return { a, toks: [], empty: [], tokAt: Date.now() };
    if (!force && pw && !pw.error && pw.tokAcc && pw.empty && pw.lamports === String(bal[a] ?? 0) && Date.now() - (pw.tokAt || prev.at || 0) < TOK_MAX_AGE) {
      return { a, toks: pw.tokAcc.map(t => ({ ...t, ui: Number(t.raw) / 10 ** t.decimals })), empty: pw.empty, tokAt: pw.tokAt || prev.at, reused: true };
    }
    try { const { toks, empty } = await tokenAccounts(s.rpc, a); return { a, toks, empty, tokAt: Date.now() }; }
    catch (e) {
      // Keep the last good holdings for this wallet instead of showing it as empty.
      if (pw?.tokAcc) return { a, toks: pw.tokAcc.map(t => ({ ...t, ui: Number(t.raw) / 10 ** t.decimals })), empty: pw.empty || null, tokAt: pw.tokAt || prev.at, stale: e.message };
      return { a, toks: [], empty: null, error: e.message };
    }
  }
  // PnL history shares the same RPC key / rate limit, so start it only after balances are in.
  if (!(pnlCache.key === key && Date.now() - pnlCache.at < 20000)) pnlAll(addresses, false).catch(() => {});
  const mints = [...new Set(holdings.flatMap(h => h.toks.map(t => t.mint)))];
  const [prices, meta] = await Promise.all([usdPrices([WSOL_MINT, ...mints]), tokenMeta(mints)]);
  const solPrice = prices[WSOL_MINT] ?? pnlData?.solPrice ?? null;
  const pnlBy = new Map((pnlData?.positions || []).map(p => [p.wallet + ':' + p.mint, p]));
  const coins = new Map();
  const walletRows = addresses.map(a => {
    const h = holdings.find(x => x.a === a) || { toks: [] };
    const sol = Number(S.fromRaw(BigInt(bal[a] || 0), 9));
    let tokUsd = 0;
    for (const t of h.toks) {
      const usd = prices[t.mint] != null ? t.ui * prices[t.mint] : null;
      if (usd != null) tokUsd += usd;
      const p = pnlBy.get(a + ':' + t.mint);
      const c = coins.get(t.mint) || { mint: t.mint, symbol: meta[t.mint]?.symbol || null, name: meta[t.mint]?.name || null, icon: meta[t.mint]?.icon || null, price: prices[t.mint] ?? null, totalUi: 0, totalUsd: 0, pnlUsd: 0, hasPnl: false, holders: [] };
      c.totalUi += t.ui; if (usd != null) c.totalUsd += usd;
      let hp = p ? p.pnlUsd : null, hpct = p ? p.pct : null;
      if (p && !p.exited && p.costBasisUsd != null && usd != null) { hp = p.realizedUsd + usd - p.costBasisUsd; hpct = p.boughtUsd > 0 ? hp / p.boughtUsd * 100 : hpct; }
      if (p) { c.pnlUsd += hp; c.hasPnl = true; }
      c.holders.push({ address: a, ui: t.ui, raw: t.raw, decimals: t.decimals, usd, pnlUsd: hp, pct: hpct });
      coins.set(t.mint, c);
    }
    return { address: a, sol, lamports: String(bal[a] || 0), solUsd: solPrice != null ? sol * solPrice : null, tokenUsd: tokUsd, coinCount: h.toks.length, empty: h.empty || null, tokAcc: h.error ? null : h.toks.map(({ mint, account, program, raw, decimals }) => ({ mint, account, program, raw, decimals })), tokAt: h.tokAt || null, error: h.error || null, stale: h.stale || null };
  });
  const coinList = [...coins.values()].map(c => ({ ...c, holders: c.holders.sort((x, y) => (y.usd ?? 0) - (x.usd ?? 0)) }))
    .sort((x, y) => (y.totalUsd - x.totalUsd) || (y.holders.length - x.holders.length));
  // Value every coin as one combined sell of all the group's tokens (price impact included).
  if (solPrice) {
    let fills = {};
    try { fills = await exitFills(s.rpc, coinList.map(c => ({ mint: c.mint, raw: c.holders.reduce((t, h) => t + BigInt(h.raw || 0), 0n).toString() }))); } catch {}
    for (const c of coinList) {
      const f = fills[c.mint];
      if (f == null) continue;
      c.exitSol = f;
      c.exitUsd = c.totalUsd > 0 ? Math.min(c.totalUsd, f * solPrice) : f * solPrice;
      c.impactUsd = c.totalUsd > 0 ? c.totalUsd - c.exitUsd : 0;
      c.exitPnlUsd = c.hasPnl ? c.pnlUsd - c.impactUsd : null;
    }
  }
  const tokenUsd = walletRows.reduce((x, w) => x + w.tokenUsd, 0), impactUsd = coinList.reduce((x, c) => x + (c.impactUsd || 0), 0);
  const data = { at: Date.now(), solPrice, wallets: walletRows, coins: coinList,
    totals: { sol: walletRows.reduce((x, w) => x + w.sol, 0), usd: walletRows.reduce((x, w) => x + (w.solUsd || 0) + w.tokenUsd, 0), tokenUsd, coins: coinList.length,
      impactUsd, pnlImpactUsd: coinList.reduce((x, c) => x + (c.hasPnl ? c.impactUsd || 0 : 0), 0), exitUsd: walletRows.reduce((x, w) => x + (w.solUsd || 0), 0) + tokenUsd - impactUsd } };
  portCache = { at: Date.now(), key, data };
  saveSnap('portSnap', key, data);
  return data;
}

// ---------------- sweep: move SOL or any coin from many wallets into one ----------------
// Each transaction carries several wallets' transfers (every source signs). When the destination is one of
// your wallets (and has a little SOL) it pays the fees, so sources can go to exactly 0. Empty token
// accounts, and coin accounts emptied by a 100% sweep, are closed in the same transactions; their rent
// goes to the destination.
const SWEEP_MAX_CLOSES = 12;
const RENT_MIN = 890_880n;          // a SOL account that isn't emptied must keep at least this
const ATA_RENT_MAX = 2_500_000n;    // destination token account (Token-2022 accounts can be a bit bigger)

async function sweepPlan({ addresses }) {
  const s = await settings();
  const uniq = [...new Set(addresses)].filter(a => b58.isAddress(a));
  const bal = await balances(s.rpc, uniq);
  // Token accounts: reuse the portfolio scan if it's recent, scan the rest now.
  const snap = portCache.data && Date.now() - portCache.at < 300000 ? portCache.data : null;
  const by = {}, need = [];
  for (const a of uniq) { const w = snap?.wallets.find(x => x.address === a); if (w?.empty && w?.tokAcc) by[a] = { empty: w.empty, toks: w.tokAcc }; else need.push(a); }
  await pool(need, 8, async (a) => { try { by[a] = await tokenAccounts(s.rpc, a); } catch { by[a] = { empty: [], toks: [] }; } });
  const mints = [...new Set(uniq.flatMap(a => (by[a]?.toks || []).map(t => t.mint)))];
  const meta = await tokenMeta(mints).catch(() => ({}));
  return {
    wallets: uniq.map(a => ({ address: a, lamports: bal[a] || '0', empty: by[a]?.empty || [], toks: (by[a]?.toks || []).map(({ mint, account, program, raw, decimals }) => ({ mint, account, program, raw, decimals })) })),
    meta: Object.fromEntries(mints.map(m => [m, { symbol: meta[m]?.symbol || null, name: meta[m]?.name || null, icon: meta[m]?.icon || null }])),
  };
}

function sweepFee(numSigners, cu, cuPrice) { return 5000n * BigInt(numSigners) + (cuPrice * BigInt(cu) + 999_999n) / 1_000_000n; }

// Build one batch.
//   payer: an address (destination or a fixed wallet) or null = the source with the most SOL in this batch
//   asset: null for SOL, or { mint, program, decimals, destAta } for a coin
//   pct:   1-100, share of each wallet's balance to send
function sweepBuild(items, to, payer, cuPrice, blockhash, asset, pct) {
  const P = BigInt(pct);
  const closes = items.reduce((n, it) => n + it.close.length, 0);
  const toks = asset ? items.reduce((n, it) => n + it.tok.length, 0) : 0;
  const cu = 1500 + 400 * items.length + 6000 * closes + (asset ? 35000 + 9000 * toks : 0);
  const pay = payer || items.reduce((m, it) => BigInt(it.lamports) > BigInt(m.lamports) ? it : m).address;
  const signers = new Set([pay, ...items.map(i => i.address)]);
  const fee = sweepFee(signers.size, cu, cuPrice);
  const ixs = [S.ix.setCuLimit(cu)];
  if (cuPrice > 0n) ixs.push(S.ix.setCuPrice(cuPrice));
  const sent = {};
  if (asset) {
    ixs.push(S.ix.createAtaIdempotent(pay, asset.destAta, to, asset.mint, asset.program));
    for (const it of items) {
      let total = 0n;
      for (const t of it.tok) {
        const amt = BigInt(t.raw) * P / 100n;
        if (amt > 0n) { ixs.push(S.ix.transferChecked(t.account, asset.mint, asset.destAta, it.address, amt, asset.decimals, asset.program)); total += amt; }
      }
      sent[it.address] = total;
    }
    const payItem = items.find(i => i.address === pay);
    const payLam = payItem ? BigInt(payItem.lamports) : null;
    if (payLam != null && payLam < fee + ATA_RENT_MAX) throw new Error('Not enough SOL in these wallets to pay the fee');
  }
  for (const it of items) for (const e of it.close) ixs.push(S.ix.closeAccount(e.account, to, it.address, e.program));
  if (!asset) {
    for (const it of items) {
      const lam = BigInt(it.lamports), isPay = it.address === pay;
      let amt = P === 100n ? lam : lam * P / 100n;
      if (isPay) amt = P === 100n ? lam - fee : amt;
      if (P !== 100n) { const keep = RENT_MIN + (isPay ? fee : 0n); if (lam - amt < keep) amt = lam - keep; }
      if (amt < 0n) { if (isPay) throw new Error('Not enough SOL to pay the fee'); amt = 0n; }
      sent[it.address] = amt;
      if (amt > 0n) ixs.push(S.ix.solTransfer(it.address, to, amt));
    }
  }
  const { message, numSigners: n } = S.compileMessage(pay, ixs, blockhash);
  return { message, numSigners: n, size: 1 + 64 * n + message.length, fee, payer: pay, sent };
}

// Fresh amounts for known token accounts, one call per 100 accounts.
async function freshTokenAmounts(rpcUrl, accounts) {
  const out = {};
  for (const part of chunk(accounts, 100)) {
    const r = await S.rpc(rpcUrl, 'getMultipleAccounts', [part, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
    part.forEach((acc, i) => { const v = r.value[i]; out[acc] = v?.data?.parsed?.info?.tokenAmount?.amount ?? '0'; });
  }
  return out;
}

async function sweepRun({ to, addresses, closeEmpty, mint, pct }) {
  const s = await settings();
  const keys = await session.get('keys');
  if (!keys) throw new Error('Wallet is locked');
  if (!b58.isAddress(to)) throw new Error("That isn't a valid Solana address");
  pct = Math.round(Number(pct) || 100);
  if (!(pct >= 1 && pct <= 100)) throw new Error('Percentage must be between 1 and 100');
  const seedOf = new Map(keys.map(k => [k.address, b58.decode(k.seed)]));
  const sources = [...new Set(addresses)].filter(a => a !== to && seedOf.has(a));
  if (!sources.length) throw new Error('Pick at least one wallet to sweep from');
  await touchLock();
  const cuPrice = BigInt(Math.max(0, Number(s.priorityMicroLamports) || 0));
  const isCoin = !!mint && mint !== 'SOL';

  const [plan, destBal] = await Promise.all([sweepPlan({ addresses: sources }), balances(s.rpc, [to])]);
  let asset = null, items;
  if (isCoin) {
    const accs = plan.wallets.flatMap(w => w.toks.filter(t => t.mint === mint));
    if (!accs.length) throw new Error('None of those wallets hold that coin');
    const fresh = await freshTokenAmounts(s.rpc, accs.map(t => t.account));
    const { program, decimals } = accs[0];
    asset = { mint, program, decimals, destAta: await S.getAta(to, mint, program) };
    items = plan.wallets.map(w => {
      const tok = w.toks.filter(t => t.mint === mint && t.account !== asset.destAta).map(t => ({ ...t, raw: fresh[t.account] || '0' })).filter(t => BigInt(t.raw) > 0n);
      // A 100% sweep empties these coin accounts, so close them and get their rent back.
      const close = pct === 100 && closeEmpty ? tok.map(t => ({ account: t.account, program: t.program, lamports: String(S.ATA_RENT_LAMPORTS) })) : [];
      return { address: w.address, lamports: w.lamports, tok, close };
    }).filter(it => it.tok.length);
  } else {
    items = plan.wallets.map(w => ({ address: w.address, lamports: w.lamports, tok: [], close: closeEmpty ? w.empty.slice(0, SWEEP_MAX_CLOSES) : [] }))
      .filter(it => BigInt(it.lamports) > 0n || it.close.length);
  }
  if (!items.length) throw new Error(isCoin ? 'Nothing to sweep. Those wallets have none of that coin.' : 'Nothing to sweep. Those wallets are already empty.');

  // Who pays fees: the destination if it's yours and funded; otherwise for coins the source with the most SOL
  // (one wallet for every batch), and for SOL the richest source within each batch.
  const destOwn = seedOf.has(to);
  const need = 300_000n + 6000n * BigInt(items.length * 2) + (isCoin ? ATA_RENT_MAX : 0n);
  let payer = null;
  if (destOwn && BigInt(destBal[to] || 0) >= need) payer = to;
  else if (isCoin) {
    const rich = items.reduce((m, it) => BigInt(it.lamports) > BigInt(m.lamports) ? it : m);
    if (BigInt(rich.lamports) < need) throw new Error(`Not enough SOL to pay fees. Put about ${S.fromRaw(need, 9)} SOL in ${destOwn ? 'the destination wallet' : 'one of these wallets'} first.`);
    payer = rich.address;
  } else for (const it of items) it.close = BigInt(it.lamports) > 50_000n ? it.close : []; // a wallet with no SOL can't pay to close

  // Pack wallets into transactions until the 1232-byte limit.
  const fits = (batch) => { try { return sweepBuild(batch, to, payer, cuPrice, S.SYSTEM_PROGRAM, asset, pct).size <= 1232; } catch { return false; } };
  const batches = []; let cur = [];
  for (const it0 of items) {
    const it = { ...it0, close: [...it0.close] };
    if (cur.length && !fits([...cur, it])) { batches.push(cur); cur = []; }
    while (it.close.length && !fits([...cur, it])) it.close.pop();
    cur.push(it);
  }
  if (cur.length) batches.push(cur);

  const { value } = await S.rpc(s.rpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }]);
  const signBatch = async (batch) => {
    const b = sweepBuild(batch, to, payer, cuPrice, value.blockhash, asset, pct);
    let tx = S.serializeTx(b.message, Array.from({ length: b.numSigners }, () => new Uint8Array(64)));
    for (const a of new Set([b.payer, ...batch.map(i => i.address)])) tx = S.applySignature(tx, a, await K.sign(seedOf.get(a), b.message));
    return { tx, b };
  };

  const results = await Promise.all(batches.map(async (batch) => {
    const row = { addresses: batch.map(i => i.address), closed: 0, amount: '0', rent: '0', ok: false };
    try {
      let { tx, b } = await signBatch(batch);
      let signature;
      try { signature = await S.sendRawTx(s.rpc, tx); }
      catch (e) {
        if (!batch.some(i => i.close.length)) throw e;
        // A token account couldn't be closed (a coin with extra rules, or not empty any more): retry without closing.
        batch = batch.map(i => ({ ...i, close: [] })).filter(i => isCoin || BigInt(i.lamports) > 0n);
        if (!batch.length) throw e;
        ({ tx, b } = await signBatch(batch));
        signature = await S.sendRawTx(s.rpc, tx);
        row.addresses = batch.map(i => i.address);
        row.note = "Couldn't close some token accounts, sent without closing them";
      }
      Object.assign(row, { signature, signed: tx, fee: String(b.fee),
        closed: batch.reduce((n, i) => n + i.close.length, 0),
        amount: String(Object.values(b.sent).reduce((x, v) => x + v, 0n)),
        rent: String(batch.reduce((x, i) => x + i.close.reduce((y, e) => y + BigInt(e.lamports || 0), 0n), 0n)) });
    } catch (e) { row.error = e.message; }
    return row;
  }));

  const pendingRows = results.filter(r => r.signature);
  await S.confirmMany(s.rpc, pendingRows.map(r => ({ signature: r.signature, signed: r.signed })), {
    onDone: (entry, err) => { const r = pendingRows.find(x => x.signature === entry.signature); if (err) r.error = err.message; else r.ok = true; },
  });
  for (const r of results) delete r.signed;
  portCache.at = 0; pnlCache.at = 0;
  const done = results.filter(r => r.ok);
  return { to, mint: isCoin ? mint : 'SOL', decimals: isCoin ? asset.decimals : 9, pct, results,
    amount: String(done.reduce((x, r) => x + BigInt(r.amount), 0n)),
    rent: String(done.reduce((x, r) => x + BigInt(r.rent), 0n)),
    closed: done.reduce((n, r) => n + r.closed, 0),
    wallets: done.reduce((n, r) => n + r.addresses.length, 0) };
}

// ---------------- dapp approvals ----------------
const pending = new Map(); // id -> { req, resolve }

async function requestApproval(req) {
  const id = crypto.randomUUID();
  const p = new Promise(resolve => pending.set(id, { req, resolve }));
  const win = await chrome.windows.create({ url: `approve.html?id=${id}`, type: 'popup', width: 400, height: 640 });
  const onRemoved = (wid) => { if (wid === win.id && pending.has(id)) { pending.get(id).resolve(false); pending.delete(id); } };
  chrome.windows.onRemoved.addListener(onRemoved);
  const ok = await keepAlive(p);
  chrome.windows.onRemoved.removeListener(onRemoved);
  return ok;
}

async function isConnected(origin) { return ((await local.get('connectedOrigins')) || []).includes(origin); }

async function currentAccount() {
  const address = await local.get('selected');
  if (!address) throw new Error('No wallet selected in the extension');
  return address;
}

async function handleDapp(msg, origin) {
  if (!/^https:\/\/([a-z0-9-]+\.)*pump\.fun$/.test(origin)) throw new Error('Origin not allowed');
  const unlocked = !!(await session.get('keys'));

  if (msg.method === 'connect') {
    if (await isConnected(origin) && unlocked) return { address: await currentAccount() };
    if (msg.silent) return { address: null };
    const ok = await requestApproval({ kind: 'connect', origin });
    if (!ok) throw new Error('User rejected the request');
    const list = new Set((await local.get('connectedOrigins')) || []); list.add(origin);
    await local.set('connectedOrigins', [...list]);
    return { address: await currentAccount() };
  }
  if (msg.method === 'disconnect') {
    await local.set('connectedOrigins', ((await local.get('connectedOrigins')) || []).filter(o => o !== origin));
    return {};
  }
  if (!(await isConnected(origin))) throw new Error('Not connected');
  const address = await currentAccount();
  if (msg.address && msg.address !== address) throw new Error('Selected wallet changed — reconnect');

  if (msg.method === 'signMessage') {
    const message = Uint8Array.from(atob(msg.message), c => c.charCodeAt(0));
    const text = new TextDecoder('utf-8', { fatal: false }).decode(message);
    if (!(await requestApproval({ kind: 'signMessage', origin, address, text }))) throw new Error('User rejected the request');
    const sig = await K.sign(await seedFor(address), message);
    return { signature: b58.encode(sig) };
  }
  if (msg.method === 'signTransaction' || msg.method === 'signAndSendTransaction') {
    const txs = msg.transactions.map(t => Uint8Array.from(atob(t), c => c.charCodeAt(0)));
    for (const t of txs) if (!S.splitTx(t).signerKeys.includes(address)) throw new Error('Transaction does not need this wallet');
    const s = await settings();
    let simulation = null;
    try { simulation = await simulate(s.rpc, txs[0], address); } catch (e) { simulation = { error: e.message }; }
    if (!(await requestApproval({ kind: 'signTransaction', origin, address, count: txs.length, send: msg.method === 'signAndSendTransaction', simulation }))) throw new Error('User rejected the request');
    const seed = await seedFor(address);
    const out = [];
    for (const t of txs) {
      const { message } = S.splitTx(t);
      const signed = S.applySignature(t, address, await K.sign(seed, message));
      if (msg.method === 'signAndSendTransaction') out.push(await S.sendRawTx(s.rpc, signed));
      else { let str = ''; for (const b of signed) str += String.fromCharCode(b); out.push(btoa(str)); }
    }
    return { results: out };
  }
  throw new Error('Unsupported method');
}

// Preview what a transaction does to this wallet: SOL change plus token balances in/out.
const TOKEN_PROGRAMS = new Set([S.TOKEN_PROGRAM, S.TOKEN_2022_PROGRAM]);
function parseTokenAccount(b64, wantOwner) {
  try {
    const d = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    if (d.length < 165) return null;
    if (b58.encode(d.slice(32, 64)) !== wantOwner) return null;
    let amt = 0n; for (let i = 7; i >= 0; i--) amt = (amt << 8n) | BigInt(d[64 + i]);
    return { mint: b58.encode(d.slice(0, 32)), amount: amt };
  } catch { return null; }
}
function messageKeys(message) {
  let off = (message[0] & 0x80) ? 1 : 0;
  off += 3;
  const [n, l] = S.readCompactU16(message, off); off += l;
  const keys = [];
  for (let i = 0; i < n; i++) keys.push(b58.encode(message.slice(off + i * 32, off + (i + 1) * 32)));
  return keys;
}
async function simulate(rpcUrl, tx, address) {
  let str = ''; for (const b of tx) str += String.fromCharCode(b);
  const { message } = S.splitTx(tx);
  // Static keys in the tx (v0 lookup-table keys aren't visible, so a buy through Jupiter may show only SOL).
  const keys = [...new Set([address, ...messageKeys(message)])].slice(0, 40);
  const [pre, sim] = await Promise.all([
    S.rpc(rpcUrl, 'getMultipleAccounts', [keys, { encoding: 'base64', commitment: 'confirmed' }]),
    S.rpc(rpcUrl, 'simulateTransaction', [btoa(str), { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: keys } }]),
  ]);
  if (sim.value.err) {
    const logs = (sim.value.logs || []).filter(l => /error|failed|insufficient/i.test(l)).slice(-2).join(' · ');
    return { error: 'Simulation failed: ' + (logs || JSON.stringify(sim.value.err)) };
  }
  const out = { solChange: null, tokens: [] };
  const deltas = new Map();
  keys.forEach((k, i) => {
    const a = pre.value[i], b = sim.value.accounts?.[i];
    if (k === address) { if (b && a) out.solChange = (Number(b.lamports) - Number(a.lamports)) / 1e9; return; }
    const before = a && TOKEN_PROGRAMS.has(a.owner) ? parseTokenAccount(a.data[0], address) : null;
    const after = b && TOKEN_PROGRAMS.has(b.owner) ? parseTokenAccount(b.data[0], address) : null;
    const mint = (after || before)?.mint; if (!mint) return;
    deltas.set(mint, (deltas.get(mint) || 0n) + (after?.amount || 0n) - (before?.amount || 0n));
  });
  const mints = [...deltas].filter(([, d]) => d !== 0n).map(([m]) => m);
  if (mints.length) {
    let meta = {};
    try {
      const info = await S.rpc(rpcUrl, 'getMultipleAccounts', [mints, { encoding: 'jsonParsed' }]);
      mints.forEach((m, i) => { meta[m] = { decimals: info.value[i]?.data?.parsed?.info?.decimals ?? 0 }; });
      const assets = await S.rpc(rpcUrl, 'getAssetBatch', { ids: mints }).catch(() => null);
      for (const a of assets || []) if (a?.id && meta[a.id]) meta[a.id].symbol = a.content?.metadata?.symbol || a.token_info?.symbol;
    } catch {}
    for (const m of mints) out.tokens.push({ mint: m, symbol: meta[m]?.symbol || null, change: S.fromRaw(deltas.get(m) < 0n ? -deltas.get(m) : deltas.get(m), meta[m]?.decimals ?? 0), negative: deltas.get(m) < 0n });
  }
  return out;
}

// Name, picture, market cap and bonding-curve progress for a list of coins (used by Dare's coin list).
async function coinInfo(mints) {
  mints = [...new Set((mints || []).filter(m => b58.isAddress(m)))].slice(0, 40);
  const s = await settings();
  // Every coin's curve in one request (1 credit) instead of one request per coin.
  const read = async () => {
    const r = mints.length ? await S.rpc(s.rpc, 'getMultipleAccounts', [await Promise.all(mints.map(cdCurve)), { encoding: 'base64', commitment: 'confirmed' }], 3) : null;
    return pool(mints, 4, (m, i) => cdPrice(s, m, r.value[i] ?? null).catch(() => null));
  };
  const [meta, prices] = await Promise.all([tokenMeta(mints).catch(() => ({})), read().catch(() => [])]);
  return Object.fromEntries(mints.map((m, i) => [m, { symbol: meta[m]?.symbol || null, name: meta[m]?.name || null, icon: meta[m]?.icon || null, ...(prices[i] || {}) }]));
}

// ---------------- one coin's PnL across the wallet group, read straight from the chain (Dare) ----------------
// Every transaction that touched each wallet's token account for the coin is read from the RPC (any RPC, no
// Helius needed, no 30-day limit) and replayed for the whole group as if it were one wallet. Tokens moved
// between your own wallets carry their cost with them, so buying in one wallet and selling from another
// still nets out. Total = SOL back from sells - SOL spent on buys + what the bag would sell for right now.
const CP_KEY = 'coinPnl_v4';
// Who a wallet's tokens went to when it sent them on instead of selling: the bonding curve is untouched, next to
// no SOL came back, and the receiver is a person's wallet (pools and curves are program addresses). 0 when none.
// Bundled buys put up to 4 wallets in one transaction, so the curve's SOL change belongs to all of them. This
// wallet's part is its share of the coins that came out (1 when it was alone).
function cpPart(tok, gains, wallet) {
  if (!(tok > 0)) return 1;
  let all = tok; for (const [o, x] of gains) if (o && o !== wallet && x > 0 && S.isOnCurve(b58.decode(o))) all += x;
  return tok / all;
}
function cpSentTo(tok, sol, curveCh, wallet, gains) {
  if (!(tok < 0) || curveCh || sol > 5_000_000) return 0;
  const to = [...gains].filter(([o, x]) => o && o !== wallet && x > 0 && S.isOnCurve(b58.decode(o))).map(([o]) => o);
  return to.length ? to : 0;
}
const cpBusy = new Map();
function cpParse(tx, wallet, mint, ata, curve) {
  const meta = tx?.meta; if (!meta || meta.err) return null;
  const msg = tx.transaction?.message || {};
  const keys = [...(msg.accountKeys || []).map(k => typeof k === 'string' ? k : k.pubkey), ...(meta.loadedAddresses?.writable || []), ...(meta.loadedAddresses?.readonly || [])];
  const wi = keys.indexOf(wallet);
  let sol = wi >= 0 ? Number(meta.postBalances[wi]) - Number(meta.preBalances[wi]) : 0, tok = 0;
  const gains = new Map();
  const add = (list, sign) => { for (const b of list || []) { if (b.mint === mint && b.owner !== wallet) gains.set(b.owner, (gains.get(b.owner) || 0) + sign * Number(b.uiTokenAmount?.amount || 0)); if (b.owner !== wallet) continue; const amt = Number(b.uiTokenAmount?.amount || 0); if (b.mint === mint) tok += sign * amt; else if (b.mint === WSOL_MINT) sol += sign * amt; } };
  add(meta.postTokenBalances, 1); add(meta.preTokenBalances, -1);
  if (!tok) return null;
  // For the fee breakdown: the network fee this wallet paid, rent for a token account opened in this
  // transaction, and how much SOL went into (or came out of) the bonding curve itself.
  const d = (addr) => { const i = keys.indexOf(addr); return i < 0 ? null : [Number(meta.preBalances[i]), Number(meta.postBalances[i])]; };
  const a = d(ata), c = d(curve);
  return [tx.slot || 0, tx.blockTime || 0, tok, sol, wi === 0 ? Number(meta.fee) || 0 : 0, a && a[0] === 0 && a[1] > 0 ? a[1] : 0, c ? c[1] - c[0] : 0, cpSentTo(tok, sol, c ? c[1] - c[0] : 0, wallet, gains), (tx.transaction?.signatures?.[0] || '').slice(0, 12), cpPart(tok, gains, wallet)];
  // [slot, time, token change (raw), SOL change (lamports), network fee, token-account rent, bonding-curve SOL change, wallets the tokens were sent to (0 = none), signature start, this wallet's part of the curve change]
}
async function cpSync(s, mint, prog, wallet, c, curve) {
  const k = mint + ':' + wallet; let ata = cdAtaCache.get(k);
  if (!ata) { ata = await S.getAta(wallet, mint, prog); cdAtaCache.set(k, ata); }
  const r = await newTxs(s, ata, { newest: c.newest || null });
  if (r.partial) c.partial = true;
  c.tr.push(...r.txs.map(tx => cpParse(tx, wallet, mint, ata, curve)).filter(Boolean));
  if (r.newest) c.newest = r.newest;
  c.at = Date.now();
}
// Syncs and replays the group's trades of one coin. `force` is true (re-read every wallet), false (only wallets
// not read in the last 45s) or a Set of wallets to re-read. cdHoldings must have run for the mint first.
// One at a time per coin, so the dashboard and a PnL request never write over each other.
const cpChain = new Map();
// `h` is the cdHoldings result for these wallets. With it, a wallet is read again only when its bag is not what
// it was at the last read (every buy, sell or move changes it), instead of every 45 seconds: with 50 wallets and
// a few coins that was hundreds of requests per refresh. A wallet that never had a token account for the coin is
// not read at all. Everything is re-read every 10 minutes regardless, and when asked (force).
// `peek` = true only brings the wallets' histories up to date and hands back their rows (see coinOwn): the PnL
// bookkeeping is left alone, and wallets that look like they never held the coin are checked too, because an
// emptied wallet can have closed its token account after sending the bag on.
function cpLedger(s, mint, addresses, force, h, rpcOnly = false, peek = false) {
  const run = async () => {
    const prog = cdMintInfo.get(mint).prog;
    const all = (await local.get(CP_KEY)) || {}, m = (all[mint] ||= { w: {} });
    const [curve] = await S.findProgramAddress([new TextEncoder().encode('bonding-curve'), b58.decode(mint)], PUMP_PROGRAM);
    const now = Date.now(), bal = (a) => h?.holdings?.[a] || '0', moveWas = m.move || 0;
    if (h && !peek) for (const a of addresses) if (!m.w[a] && !h.exists?.[a] && force !== true) m.w[a] = { tr: [], newest: null, at: now, bal: '0', skip: true };   // never held it: nothing to read
    const stale = addresses.filter(a => {
      const c = m.w[a];
      if (force === true || (force && force.has?.(a)) || !c || c.error || (peek && c.skip)) return true;
      if (!h) return now - (c.at || 0) > 45000;
      return c.bal !== bal(a) || (now - (c.at || 0) > 600000 && (h.exists?.[a] || c.tr.length > 0));
    });
    await pool(stale, 8, async (a) => {
      const start = () => rpcOnly === 'full' ? { tr: [], newest: null, full: true } : m.w[a] ? { ...m.w[a], tr: [...m.w[a].tr] } : { tr: [], newest: null };
      const c = start();
      try {
        await cpSync(s, mint, prog, a, c, curve);
        c.error = null; delete c.skip; if (h) c.bal = bal(a); else delete c.bal; m.w[a] = c;
      }
      catch (e) { m.w[a] = { ...(m.w[a] || { tr: [], newest: null }), error: e.message }; }
    });
    m.at = Date.now();
    for (const old of Object.keys(all).sort((x, y) => (all[y].at || 0) - (all[x].at || 0)).slice(40)) delete all[old];
    try { await local.set(CP_KEY, all); } catch {}
    if (peek) return { rows: Object.fromEntries(addresses.map(a => [a, m.w[a]?.tr || []])), failed: addresses.filter(a => m.w[a]?.error).length,
      offNew: addresses.filter(a => m.w[a] && !m.w[a].error && !m.w[a].full && BigInt(Math.round(m.w[a].tr.reduce((t, r) => t + r[2], 0))) !== BigInt(bal(a))) };
    // Replay the group's trades in order. In one slot: buys, then moves between wallets, then sells.
    // A buy is tokens in for SOL out beyond the network fee and token-account rent; tokens in that only cost
    // the fee or rent (a wallet receiving a gathered bag pays both) are a move, not a buy.
    const spent = (r) => -r[3] - (r[4] || 0) - (r[5] || 0);
    const kind = (r) => r[2] > 0 && r[3] < 0 ? 0 : r[2] < 0 && r[3] > 0 ? 2 : 1;
    const rows = addresses.flatMap(a => m.w[a]?.tr || []).sort((x, y) => x[0] - y[0] || kind(x) - kind(y));
    let qty = 0, cost = 0, realized = 0, bought = 0, sold = 0, buys = 0, sells = 0, first = 0, last = 0;
    // Fees: network (base + priority) is exact. Trading fees (pump.fun, creator, PumpPortal, tips) are what left
    // the wallet beyond what reached the bonding curve; known only while the coin trades on the curve.
    const fee = { buyNet: 0, buyTrade: 0, rent: 0, sellNet: 0, sellTrade: 0, unknown: 0 };
    for (const r of rows) {
      const k = kind(r), tok = r[2], sol = r[3];
      if (k === 0) {
        qty += tok; cost += -sol; bought += -sol;
        if (spent(r) > 300000) {
          buys++; fee.buyNet += r[4] || 0; fee.rent += r[5] || 0;
          if (r[6] > 0) fee.buyTrade += Math.max(0, spent(r) - r[6] * (r[9] ?? 1)); else fee.unknown++;
        } else { fee.buyNet += -sol - (r[5] || 0); fee.rent += r[5] || 0; }
      }
      else if (k === 2) { const part = qty > 0 ? Math.min(1, -tok / qty) : 1, out = cost * part; realized += sol - out; cost -= out; qty += tok; sold += sol; sells++; fee.sellNet += r[4] || 0; if (r[6] < 0) fee.sellTrade += Math.max(0, -r[6] - sol - (r[4] || 0)); }
      else qty += tok;   // moved between wallets: the cost stays with the group
      if (k !== 1 && (k === 2 || spent(r) > 300000)) { first ||= r[1]; last = r[1]; }
    }
    // Tokens that moved without a trade. Between your own wallets they net to zero once both sides are read.
    const moveNet = rows.reduce((t, r) => t + (kind(r) === 1 || (kind(r) === 0 && spent(r) <= 300000) ? r[2] : 0), 0);
    if (m.move !== moveNet) { m.move = moveNet; try { await local.set(CP_KEY, all); } catch {} }
    // Wallets whose rows don't add up to the bag they hold: a trade too new for the fast read, or history it cut short.
    const off = h ? addresses.filter(a => m.w[a] && !m.w[a].error && BigInt(Math.round(m.w[a].tr.reduce((t, r) => t + r[2], 0))) !== BigInt(bal(a))) : [];
    const offNew = off.filter(a => !m.w[a].full);
    return { qty, cost, realized, bought, sold, buys, sells, first, last, fee, moveNet, moveWas, read: stale.length, off, offNew,
      partial: addresses.some(a => m.w[a]?.partial), failed: addresses.filter(a => m.w[a]?.error).length };
  };
  const p = (cpChain.get(mint) || Promise.resolve()).catch(() => {}).then(run);
  cpChain.set(mint, p); return p;
}
async function cpRepair(s, mint, addresses, h, L) {
  if (L.failed || !L.off.length || !heliusKey(s.rpc)) return L;
  L = await cpLedger(s, mint, addresses, new Set(L.off), h, true);
  if (!L.failed && L.offNew.length) L = await cpLedger(s, mint, addresses, new Set(L.offNew), h, 'full');
  return L;
}
function coinPnl({ mint, force }) {
  if (!b58.isAddress(mint)) throw new Error('That isn\'t a valid coin address');
  const running = cpBusy.get(mint); if (running) return running;
  const p = (async () => {
    const s = await settings();
    let addresses = (await scopedWallets()).map(w => w.address), h = await cdHoldings(s, mint, addresses, true);
    let wide = null;
    {
      const own = (await groupsInfo()).all.map(w => w.address);
      if (own.length > addresses.length) {
        const L0 = await cpLedger(s, mint, addresses, !!force, h);
        // Coins came from or went to somewhere outside this group: look at all of your wallets together.
        if (!L0.failed && L0.moveNet !== 0) { const h2 = await cdHoldings(s, mint, own, true); const L1 = await cpRepair(s, mint, own, h2, await cpLedger(s, mint, own, new Set(own.filter(x => !addresses.includes(x))), h2)); if (!L1.failed && Math.abs(L1.moveNet) < Math.abs(L0.moveNet)) { addresses = own; h = h2; wide = true; } }
      }
    }
    const heldRaw = Object.values(h.holdings).reduce((t, x) => t + BigInt(x || 0), 0n);
    // The bag's value and the SOL price don't depend on the history: fetch them while it is being read.
    const valueP = (async () => {
      if (heldRaw <= 0n) return 0;
      let v = null;
      try { v = (await exitFills(s.rpc, [{ mint, raw: heldRaw.toString() }], { fresh: true }))[mint] ?? null; } catch {}
      if (v == null) { try { const p2 = await cdPrice(s, mint); if (p2?.mcapSol) v = p2.mcapSol * Number(heldRaw) / Number(PUMP_SUPPLY_RAW); } catch {} }
      return v == null ? null : v * 1e9;
    })();
    const solUsdP = usdPrices([WSOL_MINT]).then(x => x[WSOL_MINT] ?? null).catch(() => null);
    let L = await cpRepair(s, mint, addresses, h, await cpLedger(s, mint, addresses, !!force && !wide, h));
    // Tokens moved to or from a wallet whose bag looks unchanged (gathered into an empty wallet and sold from it
    // straight away): read every wallet once more.
    if (!force && !L.failed && L.moveNet !== L.moveWas) L = await cpRepair(s, mint, addresses, h, await cpLedger(s, mint, addresses, true, h));
    let { cost, realized } = L; const { bought, sold, buys, sells, first, last, fee } = L;
    const heldLam = await valueP;
    if (heldRaw <= 0n && cost > 0) { realized -= cost; cost = 0; }   // nothing left in the group: any cost still open is gone
    const solUsd = await solUsdP;
    const pnl = heldLam == null ? null : sold - bought + heldLam;
    return { mint, at: Date.now(), solUsd, boughtSol: bought / 1e9, soldSol: sold / 1e9, heldSol: heldLam == null ? null : heldLam / 1e9, heldRaw: heldRaw.toString(), decimals: h.decimals,
      holders: Object.values(h.holdings).filter(x => BigInt(x || 0) > 0n).length, realizedSol: realized / 1e9, openCostSol: cost / 1e9, pnlSol: pnl == null ? null : pnl / 1e9,
      pct: pnl != null && bought > 0 ? pnl / bought * 100 : null, buys, sells, first, last, wallets: addresses.length, allGroups: !!wide,
      feeBuySol: (fee.buyNet + fee.buyTrade) / 1e9, feeBuyNetSol: fee.buyNet / 1e9, feeBuyTradeSol: fee.buyTrade / 1e9, rentSol: fee.rent / 1e9, feeSellSol: (fee.sellNet + fee.sellTrade) / 1e9, feeUnknownBuys: fee.unknown,
      partial: L.partial, failed: L.failed, noBuys: bought === 0 && sold > 0 };
  })().finally(() => cpBusy.delete(mint));
  cpBusy.set(mint, p); return p;
}

// Which wallets are yours for one coin, and how much of the pool's SOL is yours (Dare's holders and liquidity).
// Yours = every wallet in the vault, in every group, plus wallets those sent the coin to (or that got SOL in a
// split to several wallets from the Send page), plus wallets *they*
// sent it on to (3 steps), plus any marked by hand (`extra`). netLam: SOL those wallets put into the pool less
// what they took out, so the rest of the pool is what other people bought.
const coBusy = new Map();
function coinOwn({ mint, extra, touch }) {   // touch: wallets just seen moving the coin, read again even if their bag looks the same
  if (!b58.isAddress(mint)) throw new Error('That isn\'t a valid coin address');
  const running = coBusy.get(mint); if (running) return running;
  const p = (async () => {
    const s = await settings(), own = (await groupsInfo()).all.map(w => w.address);
    const logged = ((await local.get('activityLog')) || []).filter(e => e.kind === 'send' && (e.asset?.mint === mint || (e.asset?.kind === 'SOL' && (e.recipients || []).length > 1))).flatMap(e => (e.recipients || []).filter(a => !(e.notSent || []).includes(a)));
    const seen = new Set(), rows = [], ok = (a) => b58.isAddress(a) && !seen.has(a);
    let next = [...new Set([...own, ...logged, ...(extra || [])])].filter(ok), failed = 0;
    for (let hop = 0; hop < 4 && next.length; hop++) {
      next = next.slice(0, Math.max(0, 1500 - seen.size)); next.forEach(a => seen.add(a));
      const h = await cdHoldings(s, mint, next);
      const hot = new Set(next.filter(a => (touch || []).includes(a)));
      let L = await cpLedger(s, mint, next, hot.size ? hot : false, h, false, true);
      if (heliusKey(s.rpc) && L.offNew.length) { await cpLedger(s, mint, next, new Set(L.offNew), h, 'full', true); L = await cpLedger(s, mint, next, false, h, false, true); }
      failed += L.failed;
      const to = new Set();
      for (const a of next) for (const r of L.rows[a]) { rows.push(r); if (r[7]) r[7].forEach(x => to.add(x)); }
      next = [...to].filter(ok);
      if (hop === 3) next.forEach(a => seen.add(a));   // the last step is still hidden, just not followed further
    }
    // On the curve the SOL change of the curve itself is exact; one transaction can hold several of your
    // wallets, so it counts once. Off the curve it is what left or reached the wallet, without fee and rent.
    let net = 0; const did = new Set();
    for (const r of rows) {
      if (r[6]) { const k = r[8] || r.join(); if (!did.has(k)) { did.add(k); net += r[6]; } continue; }
      const out = -r[3] - (r[4] || 0) - (r[5] || 0);
      if (r[7] || (r[2] > 0 ? out <= 300000 : r[3] <= 0)) continue;   // a move between wallets, not a trade
      net += out;
    }
    const mine = new Set(own);
    return { mint, at: Date.now(), own, sent: [...seen].filter(a => !mine.has(a)), netLam: failed ? null : net, failed };
  })().finally(() => coBusy.delete(mint));
  coBusy.set(mint, p); return p;
}

// Reading the vault, changing it and saving it back happens in one tab at a time, so two tabs can't undo each other's wallets.
const VAULT_WRITES = new Set(['setup', 'addWallet', 'addWallets', 'createWallet', 'createWallets', 'removeWallet', 'removeWallets', 'renameWallet', 'changePassword', 'restoreBackup']);
const oneVaultTab = (type, run) => VAULT_WRITES.has(type) && globalThis.navigator?.locks ? navigator.locks.request('truth-vault', run) : run();
const secretOf = async (k) => { const kp = await K.keypairFromSecret(k.seed); if (kp.address !== k.address) throw new Error(`The saved key for ${k.name} doesn't match its address`); return b58.encode(new Uint8Array([...kp.seed, ...b58.decode(kp.address)])); };
const strongEnough = (p) => { if (!p || p.length < 12) throw new Error('Use at least 12 characters'); };

// ---------------- message router ----------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  oneVaultTab(msg.type, async () => {
    // Messages from pump.fun pages come through the content-script bridge.
    if (msg.type === 'dapp' || msg.type === 'captured' || msg.type === 'captureLog' || msg.type === 'thesisSign' || msg.type === 'recNeeded') {
      const origin = new URL(sender.url || sender.tab?.url).origin;
      if (!/^https:\/\/([a-z0-9-]+\.)*pump\.fun$/.test(origin)) throw new Error('Origin not allowed');
      if (msg.type === 'captured') return storeCaptured(msg.kind, msg.tpl);
      if (msg.type === 'captureLog') return appendTeachLog(msg.entry || {});
      if (msg.type === 'thesisSign') return thesisSign(msg, sender.tab?.id);
      if (msg.type === 'recNeeded') return recNeeded();
      return handleDapp(msg, origin);
    }
    // Everything else must come from the extension's own pages.
    if (sender.id !== chrome.runtime.id || !String(sender.url || '').startsWith(chrome.runtime.getURL(''))) throw new Error('Forbidden');
    switch (msg.type) {
      case 'getState': return state();
      case 'setup': {
        if (await local.get('vault')) throw new Error('Vault already exists');
        strongEnough(msg.password);
        await saveVault(msg.password, []);
        await touchLock();
        return state();
      }
      case 'unlock': await unlock(msg.password); return state();
      case 'lock': await lock(); return state();
      // Backup: every wallet's private key (same format Phantom imports), only with the password.
      case 'showKeys': {
        const keys = await unlock(msg.password), names = new Map(((await local.get('wallets')) || []).map(w => [w.address, w.name]));
        return Promise.all(keys.map(async k => ({ name: names.get(k.address) || k.name, address: k.address, secret: await secretOf(k) })));
      }
      // The backup file holds the keys still encrypted with the password, plus names and groups.
      case 'makeBackup': {
        const keys = await unlock(msg.password), vault = await K.encryptVault(msg.password, keys);
        const back = await K.decryptVault(msg.password, vault);
        for (const k of back) await secretOf(k);
        const grp = {}; for (const k of ['groups', 'walletGroups', 'walletGroupsExtra', 'wallets']) grp[k] = await local.get(k);
        return { app: 'truth-backup', v: 1, made: new Date().toISOString(), count: back.length, vault, ...grp };
      }
      case 'restoreBackup': {
        const f = msg.file;
        if (f?.app !== 'truth-backup' || !f.vault?.ct) throw new Error('That isn\'t a Truth backup file');
        const empty = !(await local.get('vault'));
        const add = await K.decryptVault(msg.filePassword, f.vault);
        for (const k of add) await secretOf(k);
        const pass = empty ? msg.filePassword : msg.password, keys = empty ? [] : await unlock(pass), had = new Set(keys.map(k => k.address));
        const names = new Map((Array.isArray(f.wallets) ? f.wallets : []).map(w => [w.address, String(w.name || '').slice(0, 40)])), fresh = add.filter(k => !had.has(k.address));
        for (const k of fresh) keys.push({ name: names.get(k.address) || String(k.name || 'Wallet').slice(0, 40), address: k.address, seed: k.seed });
        await saveVault(pass, keys);
        // Groups come along only into an empty Truth, so a restore never reshuffles the ones you have.
        if (empty && Array.isArray(f.groups)) {
          const groups = f.groups.filter(g => g && /^[\w-]{1,40}$/.test(g.id)).map(g => ({ ...g, name: String(g.name || 'Group').slice(0, 40) })), ok = new Set(groups.map(g => g.id)), mine = new Set(keys.map(k => k.address));
          const map = {}, extra = {};
          for (const [a, id] of Object.entries(f.walletGroups || {})) if (mine.has(a) && ok.has(id)) map[a] = id;
          for (const [a, ids] of Object.entries(f.walletGroupsExtra || {})) if (mine.has(a) && Array.isArray(ids)) extra[a] = ids.filter(id => ok.has(id));
          if (groups.length) { await local.set('groups', groups); await local.set('walletGroups', map); await local.set('walletGroupsExtra', extra); }
        }
        await touchLock();
        return { ...(await state()), restored: fresh.length, already: add.length - fresh.length };
      }
      case 'changePassword': {
        strongEnough(msg.next);
        const keys = await unlock(msg.password);
        // Proved readable with the new password before it replaces the old vault.
        const test = await K.decryptVault(msg.next, await K.encryptVault(msg.next, keys));
        if (test.length !== keys.length) throw new Error('Could not save with the new password. Nothing was changed.');
        await saveVault(msg.next, keys);
        return state();
      }
      case 'addWallet': {
        const keys = await unlock(msg.password);
        const kp = await K.keypairFromSecret(msg.secret);
        if (keys.some(k => k.address === kp.address)) throw new Error('Wallet already added');
        keys.push({ name: msg.name || `Wallet ${keys.length + 1}`, address: kp.address, seed: b58.encode(kp.seed) });
        await saveVault(msg.password, keys);
        if (!(await local.get('selected'))) { await local.set('selected', kp.address); broadcastAccount(); }
        return state();
      }
      case 'addWallets': {
        const keys = await unlock(msg.password);
        const report = { added: [], skipped: [] };
        for (const [n, e] of (msg.entries || []).entries()) {
          try {
            const kp = await K.keypairFromSecret(e.secret);
            if (keys.some(k => k.address === kp.address)) { report.skipped.push({ line: n + 1, reason: 'already added' }); continue; }
            keys.push({ name: e.name || `Wallet ${keys.length + 1}`, address: kp.address, seed: b58.encode(kp.seed) });
            report.added.push(kp.address);
          } catch (err) { report.skipped.push({ line: n + 1, reason: err.message }); }
        }
        if (report.added.length) {
          await saveVault(msg.password, keys);
          if (!(await local.get('selected'))) { await local.set('selected', report.added[0]); broadcastAccount(); }
        }
        return { ...(await state()), report };
      }
      case 'createWallet': {
        const keys = await unlock(msg.password);
        const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
        const seed = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).slice(16);
        const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
        const address = b58.encode(pub);
        keys.push({ name: msg.name || `Wallet ${keys.length + 1}`, address, seed: b58.encode(seed) });
        await saveVault(msg.password, keys);
        if (!(await local.get('selected'))) { await local.set('selected', address); broadcastAccount(); }
        // Shown once so it can be backed up (same format Phantom imports).
        return { ...(await state()), created: { address, secret: b58.encode(new Uint8Array([...seed, ...pub])) } };
      }
      case 'createWallets': {
        const n = Math.floor(Number(msg.count));
        if (!(n >= 1 && n <= 500)) throw new Error('Make between 1 and 500 wallets at a time');
        const keys = await unlock(msg.password);
        const prefix = String(msg.prefix || '').trim().slice(0, 30) || 'Wallet';
        const created = [];
        for (let i = 0; i < n; i++) {
          const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
          const seed = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).slice(16);
          const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
          const address = b58.encode(pub);
          let k = 1, name = `${prefix} ${k}`;
          while (keys.some(x => x.name === name)) name = `${prefix} ${++k}`;
          keys.push({ name, address, seed: b58.encode(seed) });
          created.push({ name, address, secret: b58.encode(new Uint8Array([...seed, ...pub])) });
        }
        await saveVault(msg.password, keys);
        if (!(await local.get('selected'))) { await local.set('selected', created[0].address); broadcastAccount(); }
        return { ...(await state()), createdMany: created };
      }
      case 'removeWallet': {
        const keys = (await unlock(msg.password)).filter(k => k.address !== msg.address);
        await saveVault(msg.password, keys);
        if ((await local.get('selected')) === msg.address) { await local.set('selected', keys[0]?.address || null); broadcastAccount(); }
        return state();
      }
      case 'removeWallets': {
        const drop = new Set(msg.addresses || []);
        if (!drop.size) throw new Error('Pick at least one wallet');
        const all = await unlock(msg.password);
        const keys = all.filter(k => !drop.has(k.address));
        await saveVault(msg.password, keys);
        if (drop.has(await local.get('selected'))) { await local.set('selected', keys[0]?.address || null); broadcastAccount(); }
        return { ...(await state()), removed: all.length - keys.length };
      }
      case 'renameWallet': {
        const wallets = (await local.get('wallets')) || [];
        const name = String(msg.name || '').trim().slice(0, 40);
        if (!name) throw new Error('Name can\'t be empty');
        const w = wallets.find(x => x.address === msg.address); if (w) w.name = name;
        await local.set('wallets', wallets);
        const keys = await session.get('keys');
        if (keys) { const k = keys.find(x => x.address === msg.address); if (k) k.name = name; await session.set('keys', keys); }
        return state();
      }
      case 'select': { await local.set('selected', msg.address); const g = await groupsInfo(); const r = (await local.get('groupSelected')) || {}; r[g.active] = msg.address; await local.set('groupSelected', r); await broadcastAccount(); return state(); }
      case 'saveFriends': {
        for (const f of msg.friends) if (!b58.isAddress(f.address)) throw new Error('Bad address: ' + f.address);
        await local.set('friends', msg.friends); return state();
      }
      case 'saveSettings': await local.set('settings', { ...(await settings()), ...msg.settings }); return state();
      case 'holdings': {
        const h = await S.getHoldings((await settings()).rpc, msg.address);
        const prices = await usdPrices([WSOL_MINT, ...h.tokens.map(t => t.mint)]);
        for (const t of h.tokens) { const p = prices[t.mint]; t.usd = p == null ? null : Number(t.ui) * p; }
        const solUsd = prices[WSOL_MINT] == null ? null : Number(S.fromRaw(h.lamports, 9)) * prices[WSOL_MINT];
        return { sol: S.fromRaw(h.lamports, 9), lamports: h.lamports.toString(), tokens: h.tokens, solUsd, solPrice: prices[WSOL_MINT] ?? null };
      }
      case 'prices': return usdPrices(msg.mints);
      case 'portfolio': return portfolioAll(!!msg.force);
      case 'portfolioCached': { const k = await scopeKey(); return portCache.data && portCache.key === k ? portCache.data : loadSnap('portSnap', k); }
      case 'portfolioEarly': return portEarly && portEarly.key === await scopeKey() ? portEarly : null;
      case 'pnlProgress': return chainSyncing ? histProg : null;
      case 'pnlCached': { const k = await scopeKey(); return pnlCache.data && pnlCache.key === k ? pnlCache.data : loadSnap('pnlSnap', k); }
      case 'sweepPlan': return sweepPlan(msg);
      case 'sweepRun': return keepAlive(sweepRun(msg));
      case 'tradeLog': return (await local.get('tradeLog')) || [];
      case 'activityLog': return (await local.get('activityLog')) || [];
      case 'pnl': return pnlAll((await scopedWallets()).map(w => w.address), !!msg.force);
      case 'pnlPeriod': {
        const secs = Math.max(3600, Math.min(365 * 86400, Math.floor(Number(msg.secs) || 0)));
        const key = (await scopedWallets()).map(w => w.address).join(',');
        if (!pnlBuild || pnlBuild.key !== key) { await pnlAll(key ? key.split(',') : [], false); }
        if (!pnlBuild || pnlBuild.key !== key) throw new Error('PnL history not loaded yet');
        return pnlBuild.build(Math.floor(Date.now() / 1000) - secs);
      }
      case 'groupCreate': case 'groupSwitch': case 'groupRename': case 'groupDelete': case 'walletMove': case 'walletsMove': case 'walletsUngroup': return groupCall(msg);
      case 'distribute': return keepAlive(distributeLogged(msg));
      case 'getPending': {
        const p = pending.get(msg.id); if (!p) throw new Error('Request expired');
        return { ...p.req, unlocked: !!(await session.get('keys')), wallets: (await local.get('wallets')) || [] };
      }
      case 'approval': {
        const p = pending.get(msg.id); if (!p) throw new Error('Request expired');
        if (msg.approved && !(await session.get('keys'))) await unlock(msg.password);
        pending.delete(msg.id); p.resolve(!!msg.approved);
        return {};
      }
      case 'balances': return balances((await settings()).rpc, msg.addresses);
      case 'thesisRun': return runThesis(msg);
      case 'thesisRunWeb': return runThesisWeb(msg);
      case 'profilesGet': return profilesGet(msg);
      case 'profileSave': return profileSave(msg);
      case 'followRun': return runFollow(msg);
      case 'unfollowRun': return runUnfollow(msg);
      case 'likeRun': return runLike(msg);
      case 'likeRunWeb': return runLikeWeb(msg);
      case 'clearLikeRun': { await loadLikeRuns(); const j = likeRuns.get(msg.id); if (j?.done) likeRuns.delete(msg.id); await saveLikeRuns(); return state(); }
      case 'clearLikeRunsDone': { await loadLikeRuns(); for (const [id, j] of likeRuns) if (j.done) likeRuns.delete(id); await saveLikeRuns(); return state(); }
      case 'selfView': return keepAlive(runSelfView(msg));
      case 'buyRun': return runBuy(msg);
      case 'coinInfo': return coinInfo(msg.mints);
      case 'coinPnl': return keepAlive(coinPnl(msg));
      case 'coinOwn': return keepAlive(coinOwn(msg));
      case 'ownWallets': return (await groupsInfo()).all.map(w => ({ address: w.address, name: w.name }));
      // Dare: the same gather-then-sell as the coin dashboard, for any coin (no dashboard needed).
      case 'consolidateSell': { if (!b58.isAddress(msg.mint)) throw new Error('That isn\'t a valid coin address'); return keepAlive(cdConsolidate({ mint: msg.mint, wallets: msg.addresses || [], symbol: String(msg.symbol || '').slice(0, 12) || msg.mint.slice(0, 4), migrated: msg.migrated }, msg)); }
      case 'coinBags': { const h = await cdHoldings(await settings(), msg.mint, (msg.addresses || []).filter(a => b58.isAddress(a)), true); return h; }
      case 'sellRun': return runSell(msg);
      case 'sellWarm': return sellWarm(msg);
      case 'sellLocks': return sellLocks();
      case 'setSellLocks': { const cur = await sellLocks(); const list = Array.isArray(msg.list) ? [...new Set(msg.list.filter(a => b58.isAddress(a)))] : cur.list; await local.set('sellLocks', { list, auto: msg.auto ?? cur.auto }); return sellLocks(); }
      case 'launchRun': return runLaunch(msg);
      // Every wallet in every group (names and addresses only), for the Move wallets screen.
      case 'walletsAll': { const g = await groupsInfo(); return g.all.map(w => ({ address: w.address, name: w.name, groups: g.of(w.address) })); }
      case 'cdStart': case 'cdGet': case 'cdStop': case 'cdResume': case 'cdClear': case 'cdCost': case 'cdWallets': case 'cdRuleAdd': case 'cdRuleDel': case 'cdRuleReset': case 'cdSell': case 'cdBuy': case 'cdSwitch': case 'cdForget': return cdCall(msg);
      case 'cdClaim': case 'cdConsolidate': case 'cdSellVia': return keepAlive(cdCall(msg));
      case 'claimAllFees': return keepAlive(claimAllFees(msg));
      case 'launchSplit': return launchSplit(msg);
      case 'launchSplitClear': await local.set('launchSplit', null); return state();
      case 'tpStop': case 'tpClear': case 'tpTarget': case 'tpSellNow': return tpCall(msg);
      case 'tokenBalances': return tokenBalances((await settings()).rpc, msg.mint, msg.addresses);
      case 'clearJob': await session.del('job_' + msg.kind); return state();
      case 'forgetTeach': await local.set('pumpTpl', {}); await session.del('teachLog'); await setRecording(true); return state();
      case 'clearTeachLog': await session.del('teachLog'); return state();
      case 'teachDump': {
        // Templates only hold placeholders, but mask any long literal header/body values just in case.
        const t = (await local.get('pumpTpl')) || {};
        const mask = (o) => typeof o === 'string' ? (o.length > 24 && !/\{\{/.test(o) && !/^https?:/.test(o) && !/\s/.test(o) ? o.slice(0, 6) + '…' + o.slice(-4) : o) : Array.isArray(o) ? o.map(mask) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, mask(v)])) : o;
        return JSON.stringify(mask(t), null, 1);
      }
      case 'disconnectAll': await local.set('connectedOrigins', []); return state();
      default: throw new Error('Unknown message ' + msg.type);
    }
  }).then(r => sendResponse({ ok: true, result: r }), e => sendResponse({ ok: false, error: e.message }));
  return true;
});

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) cdWake?.(); });
