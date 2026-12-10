// Risk <-> Hyperliquid bridge. Bundled to risk/hl.js as window.RiskHL.
import { ExchangeClient, HttpTransport, InfoClient, SubscriptionClient, WebSocketTransport } from "@nktkas/hyperliquid";
import { formatPrice, formatSize } from "@nktkas/hyperliquid/utils";
import { createWalletClient, custom } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const SLIP = 0.01; // 1% price cap on market-style orders

function friendly(e) {
  const m = String((e && (e.shortMessage || e.message)) || e || "");
  if (/reject|denied|4001/i.test(m)) return "Request cancelled in your wallet.";
  if (/deposit|does not exist|not exist/i.test(m)) return "This wallet has no Hyperliquid account yet. Deposit USDC on Hyperliquid, then connect again.";
  if (/insufficient margin|not enough/i.test(m)) return "Not enough free balance on Hyperliquid for that size.";
  if (/minimum value|MinTradeNtl/i.test(m)) return "That size is under Hyperliquid's $10 minimum. Raise the amount or leverage.";
  if (/could not immediately match|IocCancel/i.test(m)) return "The order didn't fill at this price. Nothing was opened.";
  if (/builder/i.test(m)) return "The builder fee isn't approved for this wallet yet. Reconnect to approve it.";
  return m.length > 140 ? m.slice(0, 140) + "…" : m || "Hyperliquid didn't accept that. Nothing was changed.";
}

export function create(opts) {
  const o = opts || {};
  const isTestnet = !!o.testnet;
  const transport = o.transport || new HttpTransport({ isTestnet });
  const info = new InfoClient({ transport });
  const store = o.storage || (typeof localStorage !== "undefined" ? localStorage : null);
  const builder = o.builder && o.builderFee > 0 ? { b: o.builder.toLowerCase(), f: o.builderFee } : null;

  let universe = null, byCoin = {}, user = null, master = null, agent = null, levSet = {}, subs = null;

  async function meta() {
    if (universe) return universe;
    const m = await info.meta();
    universe = m.universe.map((u, i) => ({ coin: u.name, asset: i, szDecimals: u.szDecimals, maxLeverage: u.maxLeverage, delisted: !!u.isDelisted }));
    universe.forEach((u) => (byCoin[u.coin] = u));
    return universe;
  }

  async function feed(cb) {
    if (o.transport) return; // tests
    const ws = new WebSocketTransport({ isTestnet });
    subs = new SubscriptionClient({ transport: ws });
    await subs.allMids((d) => cb(d.mids || d));
  }

  function keyName(addr) { return "risk.agent." + (isTestnet ? "test." : "main.") + addr.toLowerCase(); }

  async function approve() {
    const pk = generatePrivateKey();
    const acct = privateKeyToAccount(pk);
    await master.approveAgent({ agentAddress: acct.address, agentName: "risk" });
    try { store && store.setItem(keyName(user), pk); } catch (_) {}
    agent = new ExchangeClient({ transport, wallet: acct });
    levSet = {};
  }

  async function connect(provider) {
    try {
      const eth = provider || (typeof window !== "undefined" && window.ethereum);
      if (!eth) throw new Error("No wallet found. Open this page in a wallet browser like MetaMask or Rabby.");
      const pre = createWalletClient({ transport: custom(eth) });
      const addrs = await pre.requestAddresses();
      user = addrs[0];
      master = new ExchangeClient({ transport, wallet: createWalletClient({ account: user, transport: custom(eth) }) });
      await meta();
      let pk = null;
      try { pk = store && store.getItem(keyName(user)); } catch (_) {}
      if (pk) { agent = new ExchangeClient({ transport, wallet: privateKeyToAccount(pk) }); levSet = {}; }
      else await approve();
      if (builder) {
        const cur = await info.maxBuilderFee({ user, builder: builder.b });
        if (cur < builder.f) await master.approveBuilderFee({ builder: builder.b, maxFeeRate: (builder.f / 1000).toFixed(3) + "%" });
      }
      return { address: user };
    } catch (e) { user = master = agent = null; throw new Error(friendly(e)); }
  }

  function disconnect() { user = master = agent = null; levSet = {}; }

  // Run an agent action; if the stored agent key is no longer approved, re-approve once and retry.
  async function withAgent(fn) {
    try { return await fn(); }
    catch (e) {
      const m = String(e && e.message);
      if (/API Wallet|agent|does not exist/i.test(m) && master) { await approve(); return await fn(); }
      throw e;
    }
  }

  async function state() {
    if (!user) return null;
    const s = await info.clearinghouseState({ user });
    return {
      accountValue: +s.marginSummary.accountValue,
      withdrawable: +s.withdrawable,
      positions: s.assetPositions.map((a) => a.position).filter((p) => +p.szi !== 0).map((p) => ({
        coin: p.coin, size: +p.szi, dir: +p.szi > 0 ? 1 : -1, entry: +p.entryPx, pnl: +p.unrealizedPnl,
        lev: p.leverage.value, liq: p.liquidationPx == null ? null : +p.liquidationPx, value: +p.positionValue,
      })),
    };
  }

  function plan(a) {
    const u = byCoin[a.coin];
    if (!u) throw new Error(a.coin + " isn't listed on this Hyperliquid network.");
    const lev = Math.max(1, Math.min(Math.floor(a.leverage), u.maxLeverage));
    const sz = formatSize((a.margin * lev) / a.mid, u.szDecimals);
    if (!(+sz > 0) || +sz * a.mid < 10) throw new Error("That size is under Hyperliquid's $10 minimum. Raise the amount or leverage.");
    const d = a.isBuy ? 1 : -1;
    const px = (x) => formatPrice(x, u.szDecimals, "perp");
    return {
      u, lev, sz,
      entryCap: px(a.mid * (1 + d * SLIP)),
      tp: px(a.mid * (1 + d * a.tpFrac)),
      sl: px(a.mid * (1 - d * a.slFrac)),
    };
  }

  async function open(a) {
    if (!agent) throw new Error("Connect a wallet first.");
    try {
      const p = plan(a);
      if (levSet[a.coin] !== p.lev) {
        await withAgent(() => agent.updateLeverage({ asset: p.u.asset, isCross: false, leverage: p.lev }));
        levSet[a.coin] = p.lev;
      }
      const trig = (px, kind) => ({ a: p.u.asset, b: !a.isBuy, p: px, s: p.sz, r: true, t: { trigger: { isMarket: true, triggerPx: px, tpsl: kind } } });
      const req = {
        orders: [
          { a: p.u.asset, b: a.isBuy, p: p.entryCap, s: p.sz, r: false, t: { limit: { tif: "Ioc" } } },
          trig(p.tp, "tp"), trig(p.sl, "sl"),
        ],
        grouping: "normalTpsl",
      };
      if (builder) req.builder = builder;
      const res = await withAgent(() => agent.order(req));
      const st0 = res.response.data.statuses[0];
      if (!st0 || st0.error) throw new Error((st0 && st0.error) || "No fill");
      const f = st0.filled || {};
      return { coin: a.coin, size: +(f.totalSz || p.sz), entry: +(f.avgPx || a.mid), tp: +p.tp, sl: +p.sl, lev: p.lev };
    } catch (e) { throw new Error(friendly(e)); }
  }

  async function close(coin, mid) {
    if (!agent) throw new Error("Connect a wallet first.");
    try {
      const u = byCoin[coin];
      const s = await state();
      const pos = s.positions.find((x) => x.coin === coin);
      if (pos) {
        const isBuy = pos.dir < 0;
        await withAgent(() => agent.order({
          orders: [{ a: u.asset, b: isBuy, p: formatPrice(mid * (1 + (isBuy ? 1 : -1) * SLIP), u.szDecimals, "perp"), s: formatSize(Math.abs(pos.size), u.szDecimals), r: true, t: { limit: { tif: "Ioc" } } }],
          grouping: "na",
        }));
      }
      // clear any target/stop orders left behind for this coin
      const oo = await info.frontendOpenOrders({ user });
      const left = oo.filter((x) => x.coin === coin && (x.isTrigger || x.reduceOnly)).map((x) => ({ a: u.asset, o: x.oid }));
      if (left.length) { try { await withAgent(() => agent.cancel({ cancels: left })); } catch (_) {} }
      return true;
    } catch (e) { throw new Error(friendly(e)); }
  }

  // Realised PnL (after fees) for a coin since a timestamp.
  async function closedPnl(coin, since) {
    if (!user) return null;
    const fills = await info.userFills({ user });
    let pnl = 0, n = 0;
    fills.forEach((f) => { if (f.coin === coin && f.time >= since) { pnl += +f.closedPnl - +f.fee; n++; } });
    return n ? pnl : null;
  }

  return { isTestnet, meta, feed, connect, disconnect, state, open, close, closedPnl, plan, get address() { return user; } };
}
