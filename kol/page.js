import { openRoom, validRoomKey, checkBuy, b64 } from './room.js?v=3.21.62';
import { checkLaunchTx, readTx } from '../truth/lib/pack.js?v=3.21.62';
import { getAta, TOKEN_2022_PROGRAM } from '../truth/lib/solana.js?v=3.21.62';
const $ = (id) => document.getElementById(id);
const short = (a) => a.slice(0, 4) + '…' + a.slice(-4);
const sol = (l) => (Number(l) / 1e9).toLocaleString('en-US', { maximumFractionDigits: 4 }) + ' SOL';
const roomKey = location.hash.slice(1);
let room, wallet = null, account = null, offer = null, timer = null;

// Any Solana wallet that supports the Wallet Standard (Phantom, Solflare, Backpack and others).
const wallets = [];
const register = (...ws) => { for (const w of ws) if (w.features?.['solana:signTransaction'] && w.features?.['standard:connect'] && !wallets.some(x => x.name === w.name)) wallets.push(w); if (!account && !offer) home(); return () => {}; };
const api = Object.freeze({ register });

function show(title, text, { rows = [], acts = [] } = {}) {
  $('h').textContent = title; $('d').textContent = text; $('err').textContent = '';
  $('rows').hidden = !rows.length;
  $('rows').replaceChildren(...rows.map(([k, v]) => { const d = document.createElement('div'), a = document.createElement('span'), b = document.createElement('span'); a.textContent = k; b.textContent = v; d.append(a, b); return d; }));
  $('acts').replaceChildren(...acts.map(([label, fn, main]) => {
    const e = document.createElement(typeof fn === 'string' ? 'a' : 'button'); e.textContent = label; if (main) e.className = 'main';
    if (typeof fn === 'string') { e.href = fn; e.classList.add('btn'); } else e.onclick = fn; return e;
  }));
}
const err = (m) => { $('err').textContent = m; };

function home() {
  if (!validRoomKey(roomKey)) return show('This link is incomplete', 'Ask for the full link again and open it as it was sent.');
  if (account) return show('You\'re set', 'Keep this page open. When the coin launches, your buy shows up here and you sign it in your wallet. You\'ll have about 40 seconds.', { rows: [['Wallet', short(account.address)]], acts: [['Use a different wallet', () => { account = null; home(); }]] });
  if (wallets.length) return show('Connect your wallet', 'Your buy lands in the same block as the launch. You sign it yourself, so never share your private key with anyone.', { acts: wallets.map((w, i) => [`Connect ${w.name}`, () => connect(w), i === 0]) });
  const here = encodeURIComponent(location.href), ref = encodeURIComponent(location.origin);
  show('Open this in your wallet', 'No Solana wallet was found in this browser. On a phone, open the link inside your wallet app. On a computer, use the browser that has your wallet extension.', { acts: [['Open in Phantom', `https://phantom.app/ul/browse/${here}?ref=${ref}`], ['Open in Solflare', `https://solflare.com/ul/v1/browse/${here}?ref=${ref}`]] });
}
async function connect(w) {
  err('');
  try {
    const r = await w.features['standard:connect'].connect();
    const a = (r.accounts?.length ? r.accounts : w.accounts).find(x => x.chains?.some(c => c.startsWith('solana:')) ?? true);
    if (!a) throw new Error('That wallet has no Solana account');
    wallet = w; account = a; home();
    room?.send({ t: 'hello', addr: a.address }).catch(() => {});
  } catch (e) { err(e.message || 'The wallet didn\'t connect'); }
}

// The same allow-list the launch side uses before it signs anything: this coin's token account and one capped buy into
// your own wallet, nothing else. Then the network fee, which that list doesn't look at.
async function strict(tx, { wallet, mint, lamports }) {
  const want = BigInt(lamports), u = (d, n) => { let x = 0n; for (let i = n; i > 0; i--) x = (x << 8n) | BigInt(d[i] ?? 0); return x; };
  checkLaunchTx(tx, { mint, wallets: new Map([[wallet, { cap: want * 120n / 100n, ata: await getAta(wallet, mint, TOKEN_2022_PROGRAM) }]]) });
  let price = 0n, units = 1_400_000n;
  for (const x of readTx(tx).ixs) if (x.program === 'ComputeBudget111111111111111111111111111111') { if (x.data[0] === 3) price = u(x.data, 8); if (x.data[0] === 2) units = u(x.data, 4); }
  if (price * units / 1_000_000n > want / 20n + 10_000_000n) throw new Error('The network fee on this buy is far too high');
}
async function onOffer(m) {
  if (!account || offer?.id === m.id || !(m.exp > Date.now() - 30000)) return;
  let tx, info;
  try { tx = b64.dec(m.tx); info = checkBuy(tx, { wallet: account.address, mint: m.mint, lamports: m.lamports }); await strict(tx, { wallet: account.address, mint: m.mint, lamports: m.lamports }); }
  catch (e) { room.send({ t: 'no', id: m.id, err: e.message }).catch(() => {}); show('Buy blocked', 'The buy that came through didn\'t pass this page\'s checks, so nothing was signed.', { acts: [['Back', home]] }); return err(e.message); }
  if (!account || offer?.id === m.id) return;
  offer = m; const end = Date.now() + Math.min(60000, Number(m.ms) || 40000) - 3000;
  const rows = [['Coin', `${String(m.name).slice(0, 32)} ($${String(m.symbol).slice(0, 10)})`], ['Your buy', sol(m.lamports)]];
  if (info.maxLamports != null) rows.push(['Most it can spend', sol(info.maxLamports) + ' + fees']);
  rows.push(['Coin address', short(m.mint)], ['Time left', '']);
  show('Sign your buy', 'The coin doesn\'t exist until this block lands, so your wallet may say it can\'t preview the buy. Check that the numbers below match what you agreed to. If they don\'t, decline.', { rows, acts: [['Sign buy', sign, true], ['Decline', () => decline('declined')]] });
  if (info.unknown.length) err('This page couldn\'t read every step of this buy. Only sign if you trust the person launching.');
  const cell = $('rows').lastElementChild.lastElementChild;
  const tick = () => { const s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); cell.textContent = s + 's'; if (!s) { clearInterval(timer); offer = null; show('Too late to sign', 'Nothing was spent. Ask for the launch to be started again and keep this page open.', { acts: [['Back', home]] }); } };
  clearInterval(timer); tick(); timer = setInterval(tick, 500);

  async function sign(e) {
    e.target.disabled = true; err('');
    try {
      const [out] = await wallet.features['solana:signTransaction'].signTransaction({ account, transaction: tx, chain: 'solana:mainnet' });
      if (offer !== m) return;
      await room.send({ t: 'signed', id: m.id, tx: b64.enc(out.signedTransaction) });
      clearInterval(timer);
      show('Signed', 'Your buy is in. This page updates when the launch lands.', { rows: [['Your buy', sol(m.lamports)], ['Coin address', short(m.mint)]] });
    } catch (x) { if (offer === m) { e.target.disabled = false; err(x.message || 'Your wallet didn\'t sign'); } }
  }
}
function decline(why) { clearInterval(timer); const m = offer; offer = null; if (m) room.send({ t: 'no', id: m.id, err: why }).catch(() => {}); show('Declined', 'Nothing was signed or spent.', { acts: [['Back', home]] }); }

function onMsg(m) {
  if (m.t === 'ping') room.send({ t: 'here', id: m.id, addr: account?.address || '' }).catch(() => {});
  if (m.t === 'sign') onOffer(m);
  if (m.t === 'result' && offer && m.mint === offer.mint) {
    clearInterval(timer); const o = offer; offer = null;
    if (m.ok) show('You\'re in', 'Your buy landed in the launch block.', { rows: [['Your buy', sol(o.lamports)]], acts: [['Open on pump.fun', `https://pump.fun/coin/${encodeURIComponent(o.mint)}`]] });
    else show('The launch didn\'t land', 'Nothing was spent. Keep this page open in case it\'s tried again.', { acts: [['Back', home]] });
  }
}

home();
if (validRoomKey(roomKey)) openRoom(roomKey, 'kol', onMsg, (ok) => { if (!ok) err('Lost the connection. Reconnecting…'); else if (/^Lost the connection/.test($('err').textContent)) err(''); }).then(r => { room = r; if (account) r.send({ t: 'hello', addr: account.address }).catch(() => {}); });
addEventListener('wallet-standard:register-wallet', (e) => e.detail(api));
dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }));
