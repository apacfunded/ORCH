/* The home flight: a filmed shot played by scroll. Frames arrive in one stream (a plain stored zip of webp),
   and only the few frames around the playhead are ever decoded, so memory stays flat on phones. */
const dec = new TextDecoder();
/* reads a stored zip as it downloads and hands over each picture the moment it is complete */
async function stream(url, add) {
  const r = await fetch(url); if (!r.ok) throw new Error('film ' + r.status);
  const rd = r.body.getReader(); let buf = new Uint8Array(0);
  for (;;) {
    const { done, value } = await rd.read(); if (done) return;
    const nb = new Uint8Array(buf.length + value.length); nb.set(buf); nb.set(value, buf.length); buf = nb;
    let p = 0; const v = new DataView(buf.buffer);
    while (p + 30 < buf.length && v.getUint32(p, true) === 0x04034b50) {
      const size = v.getUint32(p + 18, true), n = v.getUint16(p + 26, true), x = v.getUint16(p + 28, true), at = p + 30 + n + x;
      if (at + size > buf.length) break;
      if (dec.decode(buf.subarray(p + 30, p + 30 + n)).endsWith('.webp')) add(new Blob([buf.slice(at, at + size)], { type: 'image/webp' }));
      p = at + size;
    }
    if (p) buf = buf.slice(p);
  }
}
export function createFilm(cv, set) {
  const g = cv.getContext('2d', { alpha: false }), total = set.n;
  const blobs = new Array(total), live = new Map(), busy = new Set(), AHEAD = 14, KEEP = 18;
  let W = 0, H = 0, dirty = true, lastKey = '', dir = 1, prev = 0, ready = false, onReady = null;
  const size = () => { const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * d), h = Math.round(cv.clientHeight * d); if (w !== W || h !== H) { W = cv.width = w; H = cv.height = h; g.imageSmoothingQuality = 'high'; dirty = true; } };
  addEventListener('resize', () => { W = 0; size(); });
  let got = 0; stream(set.url, b => { blobs[got++] = b; dirty = true; }).catch(() => { });
  const want = i => {
    if (i < 0 || i >= total || !blobs[i] || live.has(i) || busy.has(i) || busy.size > 5) return;
    busy.add(i); createImageBitmap(blobs[i]).then(b => { busy.delete(i); live.set(i, b); dirty = true; }, () => busy.delete(i));
  };
  const near = i => { if (live.has(i)) return i; for (let d = 1; d < total; d++) { if (live.has(i - d)) return i - d; if (live.has(i + d)) return i + d; } return -1; };
  const paint = b => { const s = Math.max(W / b.width, H / b.height), w = b.width * s, h = b.height * s, fx = set.focus ?? .5; g.drawImage(b, Math.min(0, Math.max(W - w, W / 2 - w * fx)), (H - h) / 2, w, h); };
  return {
    total, set onready(f) { onReady = f; }, get ready() { return ready; },
    draw(k) { /* k: 0..1 along the whole film */
      size(); const f = Math.max(0, Math.min(1, k)) * (total - 1), i = Math.round(f);
      if (f !== prev) dir = f > prev ? 1 : -1; prev = f;
      want(i); want(i + 1); for (let d = 1; d <= AHEAD; d++) { want(i + d * dir); if (d < 4) want(i - d * dir); }
      if (live.size > KEEP + AHEAD) for (const [j, b] of live) if (Math.abs(j - i) > KEEP) { b.close(); live.delete(j); }
      const key = String(near(i)); if (!dirty && key === lastKey) return; const n = near(i); if (n < 0) return;
      lastKey = key; dirty = false; paint(live.get(n));
      if (!ready) { ready = true; onReady && onReady(); }
    }
  };
}
