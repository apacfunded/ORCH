// Markets, labels and prices. Everything a pick shows comes from here, never from the browser.
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';
export const GM = 'https://gamma-api.polymarket.com/markets', HL = 'https://api.hyperliquid.xyz/info';
export class Bad extends Error { constructor(code, m) { super(m); this.code = code; } }
export const getJ = async (u, o) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { const r = await fetch(u, { ...o, signal: c.signal }); if (!r.ok) throw new Error('upstream ' + r.status); return await r.json(); } finally { clearTimeout(t); } };
export const hl = (b) => getJ(HL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });
export const rude = (s) => matcher.hasMatch(String(s));
// no bets on people dying, wars or crimes
export const GR = /\b(war|strikes?|invad\w*|invasion|ceasefire|kill\w*|dies?|dead|death|assassin\w*|nuclear|nuke|pregnan\w*|divorce|regime|custody|attack\w*|military|troops|measles|plague|affairs?|christ|terror\w*|shoot\w*|hostages?|missiles?|arrest\w*|jail|prison|convict\w*|suicide|rape|epstein|overdose|virus|pandemic|cancer|cases|blockade|purged|iran\w*|putin|coup|bomb\w*|genocide|captures?|annex\w*|ukrain\w*|gaza|hamas|hostilities)\b/i;
const cln = (s) => String(s || '').replace(/^↑\s*/, 'Up to ').replace(/^↓\s*/, 'Down to ').replace(/^<\s*/, 'Under ').trim();
const nm = (n) => String(n).replace(/ (FC|CF)$/, '');
const ts = (s) => { const t = s && new Date(String(s).replace(' ', 'T').replace(/\+00$/, 'Z')).getTime(); return t || 0; };
export const ask = (p) => Math.min(0.999, p * 1.02 + 0.001);      // same margin the site charges
export function pm(m) {      // one Polymarket market, in the shape the site can open, or null
  let o, p; try { o = JSON.parse(m.outcomes); p = JSON.parse(m.outcomePrices).map(Number); } catch { return null; }
  if (o.length !== 2 || p.length !== 2 || p.some((q) => !isFinite(q))) return null;
  const yn = o[0] === 'Yes', gt = ts(m.gameStartTime), game = m.sportsMarketType === 'moneyline' || (!m.sportsMarketType && !yn && / vs\.? /.test(m.question));
  if ((m.sportsMarketType || gt) && !game) return null;
  if (!yn && !game) return null;
  const e = String(m.events?.[0]?.title || m.question).slice(0, 140), opt = /^draw/i.test(m.groupItemTitle || '') || /end in a draw/i.test(m.question) ? 'Draw' : cln(m.groupItemTitle);
  if (!game && GR.test(e + ' ' + m.question)) return null;
  const lab = (i) => yn ? (game ? (opt === 'Draw' ? (i ? 'Not a draw' : 'Draw') : i ? nm(opt) + " doesn't win" : nm(opt) + ' to win') : (i ? 'No' : 'Yes') + (opt && opt.length < 60 ? ', ' + opt : '')) : nm(o[i]) + ' to win';
  return { id: String(m.id), e: game && !yn ? e : opt ? e : String(m.question).slice(0, 140), lab, p, gt, end: ts(m.endDate), game, open: !m.closed && m.active !== false && m.acceptingOrders !== false, closed: !!m.closed };
}
const D = (s) => { const o = {}; for (const q of String(s || '').split('|')) { const i = q.indexOf(':'); if (i > 0) o[q.slice(0, i)] = q.slice(i + 1).trim(); } return o; };
const hT = (s) => { const m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)$/.exec(s || ''); return m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5]) : 0; };
export function hlm(id, M, mids) {      // one Hyperliquid sports outcome
  const o = M.outcomes.find((z) => z.outcome === id), y = +mids['#' + id * 10], n = +mids['#' + (id * 10 + 1)]; if (!o || !(y > 0 && y < 1)) return null;
  const p = [y, n > 0 && n < 1 ? n : 1 - y], d = D(o.description);
  if (o.name === 'template:sportsContestWinner') { const t = [d.participantA, d.participantB]; return { id: 'h' + id, e: t.join(' vs. '), lab: (i) => t[i] + ' to win', p, gt: hT(d.scheduledStart), end: 0, game: true, open: true }; }
  const q = M.questions.find((z) => z.namedOutcomes.includes(id)); if (!q) return null; const g = D(q.description);
  if (q.name === 'template:sportsContestResult') { const dr = /Draw/.test(o.name); return { id: 'h' + id, e: g.participantA + ' vs. ' + g.participantB, lab: (i) => dr ? (i ? 'Not a draw' : 'Draw') : nm(d.participant) + (i ? " doesn't win" : ' to win'), p, gt: hT(g.scheduledStart), end: 0, game: true, open: true }; }
  if (q.name === 'template:sportsTournamentWinner') return { id: 'h' + id, e: g.competition + ' winner, ' + g.season, lab: (i) => (i ? 'No, ' : 'Yes, ') + d.participant, p, gt: 0, end: hT(g.resolutionDeadline), game: false, open: true };
  return null;
}
export async function market(id) {
  if (/^h\d{1,12}$/.test(id)) { const [M, mids] = await Promise.all([hl({ type: 'outcomeMeta' }), hl({ type: 'allMids' })]); return hlm(+id.slice(1), M, mids); }
  if (/^\d{1,12}$/.test(id)) return pm(await getJ(GM + '/' + id));
  return null;
}
export async function result(id) {      // share of the pot side 0 gets once it's over, else null
  if (id[0] === 'h') { const s = await hl({ type: 'settledOutcome', outcome: +id.slice(1) }); return s && s.settleFraction != null && isFinite(+s.settleFraction) ? +s.settleFraction : null; }
  const m = await getJ(GM + '/' + id); if (!m.closed) return null; const p = JSON.parse(m.outcomePrices).map(Number); return isFinite(p[0]) ? p[0] : null;
}
