// Counts the Helius credits this browser spends (Helius's published prices), so Settings can show them.
// Kept per day in localStorage; nothing is sent anywhere.
const KEY = 'truthweb.credits', day = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const COST = { getProgramAccounts: 10, getTransfersByAddress: 10, sendBundle: 10 };
const NAME = { getProgramAccounts: 'holder lists', getTransactionsForAddress: 'trade history', getTransaction: 'trade history', getSignaturesForAddress: 'trade history', parsed: 'old trade history', stream: 'live trades' };
let add = {}, timer = 0;
export function creditsToday() { flush(); try { const c = JSON.parse(localStorage.getItem(KEY)); return c?.d === day() ? c : { d: day(), n: 0, by: {} }; } catch { return { d: day(), n: 0, by: {} }; } }
function flush() {
  clearTimeout(timer); timer = 0; if (!Object.keys(add).length) return;
  try { let c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c?.d !== day()) c = { d: day(), n: 0, by: {} }; for (const [k, v] of Object.entries(add)) { c.by[k] = (c.by[k] || 0) + v; c.n += v; } localStorage.setItem(KEY, JSON.stringify(c)); } catch {}
  add = {};
}
function spend(what, n) { const k = NAME[what] || 'balances, prices and trades'; add[k] = (add[k] || 0) + n; timer ||= setTimeout(flush, 3000); }
if (typeof localStorage !== 'undefined' && !globalThis.__helMeter) {
  globalThis.__helMeter = spend;
  const real = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (url, init) => {
    const u = typeof url === 'string' ? url : url?.url || String(url); if (!/helius/i.test(u)) return real(url, init);
    const res = await real(url, init);
    try {
      if (res.ok) {
        const body = typeof init?.body === 'string' ? init.body : '', m = /"method":"(\w+)"/.exec(body)?.[1];
        if (!m) spend('parsed', /\/v0\//.test(u) ? 100 : 1);
        else if (m === 'getTransactionsForAddress') spend(m, 10 * Math.max(1, Math.ceil((Number(/"limit":(\d+)/.exec(body)?.[1]) || 100) / 100)));
        else spend(m, COST[m] || (/^(getAsset|searchAssets|getTokenAccounts$)/.test(m) ? 10 : 1));
      }
    } catch {}
    return res;
  };
}
// Away = the tab has been in the background for 3 minutes, or nobody has touched it for 45. Live feeds stop then
// ('hel-away') and start again the moment you are back ('hel-back'). Auto-sell rules are not affected.
if (typeof document !== 'undefined' && !globalThis.__helAway) {
  let seen = Date.now(), hid = 0, away = false;
  const set = (v) => { if (v === away) return; away = v; window.dispatchEvent(new Event(v ? 'hel-away' : 'hel-back')); };
  globalThis.__helAway = () => away;
  const back = () => { seen = Date.now(); if (!document.hidden) set(false); };
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(e, back, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) hid = Date.now(); else { hid = 0; back(); } });
  setInterval(() => { if ((hid && Date.now() - hid > 180000) || Date.now() - seen > 2700000) set(true); }, 15000);
}
