// Round-trips the storage the way social.js does (create/overwrite with ETag, stale write must fail).
import { get, put } from '@vercel/blob';
const K = 'health/ping.json', o = { access: 'private', addRandomSuffix: false, contentType: 'application/json' };
export default async function handler(req, res) {
  const out = {};
  try {
    const v = String(Date.now());
    const a = await put(K, v, { ...o, allowOverwrite: true }); out.write = true;
    const r = await get(K, { access: 'private', useCache: false }); out.read = (await new Response(r.stream).text()) === v; out.etag = r.blob.etag === a.etag;
    await put(K, v + '1', { ...o, allowOverwrite: true, ifMatch: r.blob.etag }); out.cas = true;
    out.staleRefused = await put(K, v + '2', { ...o, allowOverwrite: true, ifMatch: r.blob.etag }).then(() => false, () => true);
  } catch (e) { out.error = String(e.message).slice(0, 160); }
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Cache-Control', 'public, s-maxage=60');
  res.status(200).json(out);
}
