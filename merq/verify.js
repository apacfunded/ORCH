// Merq block checker. Runs in a web worker, on the visitor's own device.
// It downloads raw transactions and checks every Ed25519 signature locally.
const RPC = 'https://solana-rpc.publicnode.com';

async function call(method, params) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error('http ' + res.status);
  const body = await res.json();
  if (body.error) { const e = new Error(body.error.message); e.code = body.error.code; throw e; }
  return body.result;
}

const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

// Split a raw transaction into its signatures, the signed message and the signer keys.
function split(raw) {
  if (raw[0] === 0x81) {                       // version 1: signatures sit at the end
    const n = raw[1], cut = raw.length - 64 * n;
    return { n, msg: raw.slice(0, cut), sig: i => raw.slice(cut + 64 * i, cut + 64 * i + 64), keys: 42 };
  }
  const n = raw[0], msg = raw.slice(1 + 64 * n); // legacy and version 0: signatures first
  let p = msg[0] & 0x80 ? 4 : 3;               // skip version byte and header
  while (msg[p] & 0x80) p++;                   // skip the account count
  return { n, msg, sig: i => raw.slice(1 + 64 * i, 65 + 64 * i), keys: p + 1 };
}

async function check(raw) {
  const t = split(raw), out = [];
  for (let i = 0; i < t.n; i++) {
    try {
      const at = t.keys + 32 * i;
      const key = await crypto.subtle.importKey('raw', t.msg.slice(at, at + 32), 'Ed25519', false, ['verify']);
      out.push(await crypto.subtle.verify('Ed25519', key, t.sig(i), t.msg));
    } catch (e) {
      if (e.name === 'NotSupportedError') throw e;
      out.push(false);
    }
  }
  return out;
}

onmessage = async ({ data }) => {
  const { id, slot, signature } = data, opt = { encoding: 'base64', maxSupportedTransactionVersion: 1, commitment: 'confirmed' };
  try {
    // Make sure this browser can check Ed25519 before downloading anything.
    await crypto.subtle.importKey('raw', new Uint8Array(32).fill(1), 'Ed25519', false, ['verify']).catch(e => { if (e.name === 'NotSupportedError') throw e; });
    let raws, info = {}, link = null;
    const t0 = performance.now();
    if (signature) {
      const tx = await call('getTransaction', [signature, opt]);
      if (!tx) throw Object.assign(new Error('not found'), { code: 'missing' });
      raws = [bytes(tx.transaction[0])]; info = { slot: tx.slot, failed: !!(tx.meta && tx.meta.err) };
    } else {
      const b = await call('getBlock', [slot, { ...opt, transactionDetails: 'full', rewards: false }]);
      if (!b) throw Object.assign(new Error('not found'), { code: 'missing' });
      raws = b.transactions.map(t => bytes(t.transaction[0])); info = { slot, hash: b.blockhash };
      // The block has to point to the hash of the block before it.
      link = call('getBlock', [b.parentSlot, { ...opt, transactionDetails: 'none', rewards: false }])
        .then(p => p.blockhash === b.previousBlockhash, () => null);
    }
    const t1 = performance.now();
    const total = raws.reduce((a, r) => a + (r[0] === 0x81 ? r[1] : r[0]), 0);
    postMessage({ id, type: 'loaded', total, txs: raws.length, bytes: raws.reduce((a, r) => a + r.length, 0), ...info });
    const results = (await Promise.all(raws.map(check))).flat();
    const checkMs = performance.now() - t1;
    info.linked = await link;
    postMessage({ id, type: 'done', results, txs: raws.length, fetchMs: t1 - t0, checkMs, ...info });
  } catch (e) {
    postMessage({ id, type: 'error', code: e.code || e.name, message: e.message });
  }
};
