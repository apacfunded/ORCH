// Tells an open tab that a newer version is online. It never reloads by itself, and the button stays off while a
// trade, launch, send, auto-sell or a not-yet-saved new key is on this tab. Costs one ~1 KB page read every 15 minutes.
const EVERY = 15 * 60000, sig = (l) => [...new Set(l)].sort().join(' ');
const mine = sig([...document.querySelectorAll('script[src],link[href]')].map(e => e.getAttribute('src') || e.getAttribute('href')).filter(u => u.includes('?v=')));
let last = Date.now(), newer = '', later = '', box = null, off = true, since = 0;
const busy = async () => { try { return !!globalThis.__pageBusy?.() || !!(await globalThis.__engineBusy?.()); } catch { return true; } };
async function paint() {
  if (!newer || newer === later) return;
  if (!box) {
    box = document.createElement('div'); since = Date.now(); box.setAttribute('role', 'status');
    box.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:50;display:flex;align-items:center;gap:8px;max-width:min(340px,calc(100vw - 32px));padding:8px 8px 8px 14px;border-radius:12px;background:#26262f;color:#f2f2f5;border:1px solid #4a4a58;font:600 13px/1.35 system-ui,sans-serif';
    const t = document.createElement('span'), go = document.createElement('button'), no = document.createElement('button');
    for (const b of [go, no]) { b.type = 'button'; b.style.cssText = 'flex:none;min-height:32px;padding:0 12px;border:0;border-radius:8px;background:#f2f2f5;color:#15151b;font:inherit;cursor:pointer'; }
    go.textContent = 'Refresh'; no.textContent = 'Later'; no.style.background = 'transparent'; no.style.color = '#b9b9c6';
    go.onclick = async () => { if (Date.now() - since < 1500) return;   // it just appeared: a click meant for what was under it
      if (await busy()) return paint(); location.reload(); };
    no.onclick = () => { later = newer; box.remove(); box = null; };
    box.append(t, go, no); document.body.append(box);
  }
  const b = await busy(); if (!box) return;
  if (off !== b) { off = b; since = Date.now(); }
  box.firstChild.textContent = b ? 'New version ready. Refresh when what\'s running here is done.' : 'New version ready. You\'ll unlock again after refreshing.';
  box.children[1].hidden = b; box.children[1].style.display = b ? 'none' : '';
}
async function check() {
  if (document.hidden || Date.now() - last < EVERY) return;
  last = Date.now();
  try {
    const r = await fetch(location.pathname, { cache: 'no-store', signal: AbortSignal.timeout(8000) }); if (!r.ok) return;
    const now = sig([...(await r.text()).matchAll(/(?:src|href)="([^"]*\?v=[^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&')));
    if (now) newer = now === mine ? '' : now;
    if (!newer && box) { box.remove(); box = null; }
  } catch {}
}
setInterval(async () => { await check(); paint(); }, 3000);
