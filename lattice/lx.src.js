// Lattice <-> Hyperliquid trading bridge. Bundled to lattice/lx.js as window.LatticeX.
// Market data is read straight from the public Hyperliquid API in index.html; this file only signs.
import { ExchangeClient, HttpTransport, InfoClient } from "@nktkas/hyperliquid";
import { formatPrice, formatSize } from "@nktkas/hyperliquid/utils";
import { createWalletClient, custom } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const SLIP = 0.01; // 1% price cap on market orders

function friendly(e) {
  const m = String((e && (e.shortMessage || e.message)) || e || "");
  if (/reject|denied|4001/i.test(m)) return "Request cancelled in your wallet.";
  if (/does not exist|not exist/i.test(m)) return "This wallet has no Hyperliquid balance yet. Deposit USDC, then connect again.";
  if (/insufficient margin|not enough/i.test(m)) return "Not enough free balance for that size.";
  if (/minimum value|MinTradeNtl/i.test(m)) return "Orders need to be worth at least $10. Raise the size.";
  if (/could not immediately match|IocCancel/i.test(m)) return "The order didn't fill at this price. Nothing was opened.";
  if (/reduce only/i.test(m)) return "Reduce-only orders need an open position in the other direction.";
  return m.length > 140 ? m.slice(0, 140) + "…" : m || "The order wasn't accepted. Nothing was changed.";
}

export function create(opts) {
  const o = opts || {};
  const transport = new HttpTransport({ isTestnet: !!o.testnet });
  const info = new InfoClient({ transport });
  const store = typeof localStorage !== "undefined" ? localStorage : null;
  let byCoin = {}, user = null, master = null, agent = null, levSet = {};

  async function meta() {
    if (Object.keys(byCoin).length) return byCoin;
    const m = await info.meta();
    m.universe.forEach((u, i) => (byCoin[u.name] = { coin: u.name, asset: i, szDecimals: u.szDecimals, maxLeverage: u.maxLeverage }));
    return byCoin;
  }
  const keyName = (a) => "lattice.agent." + a.toLowerCase();

  async function approve() {
    const pk = generatePrivateKey();
    await master.approveAgent({ agentAddress: privateKeyToAccount(pk).address, agentName: "lattice" });
    try { store && store.setItem(keyName(user), pk); } catch (_) {}
    agent = new ExchangeClient({ transport, wallet: privateKeyToAccount(pk) });
    levSet = {};
  }

  async function connect(provider) {
    try {
      const eth = provider || (typeof window !== "undefined" && ((window.phantom && window.phantom.ethereum) || window.ethereum));
      if (!eth) throw new Error("No wallet found. Install Phantom, or open this page in Phantom's browser.");
      const addrs = await createWalletClient({ transport: custom(eth) }).requestAddresses();
      user = addrs[0];
      master = new ExchangeClient({ transport, wallet: createWalletClient({ account: user, transport: custom(eth) }) });
      await meta();
      let pk = null;
      try { pk = store && store.getItem(keyName(user)); } catch (_) {}
      if (pk) { agent = new ExchangeClient({ transport, wallet: privateKeyToAccount(pk) }); levSet = {}; }
      else await approve();
      return { address: user };
    } catch (e) { user = master = agent = null; throw new Error(friendly(e)); }
  }
  function disconnect() { user = master = agent = null; levSet = {}; }

  async function withAgent(fn) {
    try { return await fn(); }
    catch (e) {
      if (/API Wallet|agent|does not exist/i.test(String(e && e.message)) && master) { await approve(); return await fn(); }
      throw e;
    }
  }
  const pxf = (u, x) => formatPrice(x, u.szDecimals, "perp");

  // a: {coin, isBuy, usd, leverage, cross, type:"market"|"limit"|"trigger", mid, limitPx, triggerPx, reduceOnly, tp, sl}
  async function order(a) {
    if (!agent) throw new Error("Connect a wallet first.");
    try {
      const u = byCoin[a.coin];
      if (!u) throw new Error(a.coin + " isn't listed right now.");
      const lev = Math.max(1, Math.min(Math.floor(a.leverage), u.maxLeverage));
      const k = a.coin + (a.cross ? ":c" : ":i");
      if (levSet[a.coin] !== k + lev) {
        await withAgent(() => agent.updateLeverage({ asset: u.asset, isCross: !!a.cross, leverage: lev }));
        levSet[a.coin] = k + lev;
      }
      const ref = a.type === "limit" ? a.limitPx : a.type === "trigger" ? a.triggerPx : a.mid;
      const sz = formatSize(a.usd / ref, u.szDecimals);
      if (!(+sz > 0) || +sz * ref < 10) throw new Error("Orders need to be worth at least $10. Raise the size.");
      const d = a.isBuy ? 1 : -1;
      let main;
      if (a.type === "limit") main = { a: u.asset, b: a.isBuy, p: pxf(u, a.limitPx), s: sz, r: !!a.reduceOnly, t: { limit: { tif: "Gtc" } } };
      else if (a.type === "trigger") main = { a: u.asset, b: a.isBuy, p: pxf(u, a.triggerPx * (1 + d * SLIP)), s: sz, r: !!a.reduceOnly, t: { trigger: { isMarket: true, triggerPx: pxf(u, a.triggerPx), tpsl: (a.isBuy ? a.triggerPx < a.mid : a.triggerPx > a.mid) ? "tp" : "sl" } } };
      else main = { a: u.asset, b: a.isBuy, p: pxf(u, a.mid * (1 + d * SLIP)), s: sz, r: !!a.reduceOnly, t: { limit: { tif: "FrontendMarket" } } };
      const orders = [main];
      const trig = (px, kind) => ({ a: u.asset, b: !a.isBuy, p: pxf(u, px), s: sz, r: true, t: { trigger: { isMarket: true, triggerPx: pxf(u, px), tpsl: kind } } });
      if (a.tp) orders.push(trig(a.tp, "tp"));
      if (a.sl) orders.push(trig(a.sl, "sl"));
      const res = await withAgent(() => agent.order({ orders, grouping: orders.length > 1 ? "normalTpsl" : "na" }));
      const s0 = res.response.data.statuses[0];
      if (!s0 || s0.error) throw new Error((s0 && s0.error) || "No fill");
      const f = s0.filled;
      return { filled: !!f, size: +(f ? f.totalSz : sz), price: f ? +f.avgPx : +main.p, resting: !!s0.resting };
    } catch (e) { throw new Error(friendly(e)); }
  }

  async function close(coin, size, mid) {
    if (!agent) throw new Error("Connect a wallet first.");
    try {
      const u = byCoin[coin], isBuy = size < 0;
      await withAgent(() => agent.order({ orders: [{ a: u.asset, b: isBuy, p: pxf(u, mid * (1 + (isBuy ? 1 : -1) * SLIP)), s: formatSize(Math.abs(size), u.szDecimals), r: true, t: { limit: { tif: "FrontendMarket" } } }], grouping: "na" }));
      return true;
    } catch (e) { throw new Error(friendly(e)); }
  }

  async function cancel(coin, oid) {
    if (!agent) throw new Error("Connect a wallet first.");
    try { await withAgent(() => agent.cancel({ cancels: [{ a: byCoin[coin].asset, o: oid }] })); return true; }
    catch (e) { throw new Error(friendly(e)); }
  }

  return { meta, connect, disconnect, order, close, cancel, get address() { return user; } };
}
