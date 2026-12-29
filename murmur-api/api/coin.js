// Public numbers behind the flywheel: fees earned (Hyperliquid), coin supply and one wallet's balance (Solana).
const RPC = process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
const START = 1_000_000_000;                    // every pump.fun coin starts at 1B
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result; };
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const { mint = '', builder = '', owner = '' } = req.query, out = { at: Date.now() };
  if ((mint && !B58.test(mint)) || (owner && !B58.test(owner)) || (builder && !/^0x[0-9a-fA-F]{40}$/.test(builder))) return res.status(400).json({ error: 'Bad address.' });
  await Promise.all([
    mint && rpc('getTokenSupply', [mint]).then((r) => { out.supply = r.value.uiAmount; out.burned = Math.max(0, START - r.value.uiAmount); }).catch(() => { out.partial = true; }),
    mint && owner && rpc('getTokenAccountsByOwner', [owner, { mint }, { encoding: 'jsonParsed' }]).then((r) => { out.balance = r.value.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount || 0), 0); }).catch(() => { out.partial = true; }),
    builder && !owner && fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'referral', user: builder }) }).then((r) => r.json()).then((j) => { out.fees = +j.builderRewards || 0; }).catch(() => { out.partial = true; }),
  ]);
  res.setHeader('Cache-Control', out.partial ? 'no-store' : `public, max-age=0, s-maxage=${owner ? 20 : 60}`);
  return res.status(200).json(out);
}
