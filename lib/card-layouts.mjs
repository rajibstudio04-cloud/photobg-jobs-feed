// V2.0.3 "Save to Auto Detect" (owner 2026-12-18): Auto Detect learns new card print layouts.
// The owner fixes the crop of a card that Auto Detect did not know and saves it once; the page's
// layout fingerprint and the Front / Back crop are signed with the owner's key and shared through the
// free feed (no Railway). Every PhotoBG PC then cuts the same kind of card by itself.
// The fingerprint is a 48 x 48 colour grid of the whole page: it shows where coloured areas are,
// but no name, number or photo can be read from it.
import {createPublicKey, sign as edSign, verify as edVerify} from 'node:crypto';

export const LAYOUTS_FORMAT = 'photobg-card-layouts-v1';
export const GRID = 48;
export const GRID_BYTES = GRID * GRID * 3;
export const MATCH_DISTANCE = 12;     // same layout, other person: about 5; other layouts: 24 or more
export const MATCH_ASPECT = 0.02;
const ID = /^[a-f0-9]{16}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Mean colour difference over the cells that are not plain white on both pages. */
export function gridDistance(a, b) {
 let sum = 0, n = 0;
 for (let i = 0; i < GRID_BYTES; i += 3) {
  const wa = a[i] > 235 && a[i + 1] > 235 && a[i + 2] > 235, wb = b[i] > 235 && b[i + 1] > 235 && b[i + 2] > 235;
  if (wa && wb) continue;
  n++; sum += (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
 }
 return n ? sum / n : 0;
}

const okRect = (r) => Array.isArray(r) && r.length === 4 && r.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1) &&
 r[2] > 0.03 && r[3] > 0.03 && r[0] + r[2] <= 1.001 && r[1] + r[3] <= 1.001;
const round = (r) => r.map((v) => Math.round(v * 10000) / 10000);

/** Only well-formed layouts survive (owner save, feed publish and every PhotoBG PC). */
export function cleanLayouts(list) {
 const out = [], seen = new Set();
 for (const l of Array.isArray(list) ? list : []) {
  if (!l || typeof l !== 'object' || !ID.test(String(l.id)) || seen.has(l.id)) continue;
  const pages = l.pages === 2 ? 2 : l.pages === 1 ? 1 : 0;
  const grids = Array.isArray(l.grids) ? l.grids.slice(0, pages) : [];
  if (!pages || grids.length !== pages || grids.some((g) => typeof g !== 'string' || Buffer.from(g, 'base64').length !== GRID_BYTES)) continue;
  const aspects = Array.isArray(l.aspects) ? l.aspects.slice(0, pages) : [];
  if (aspects.length !== pages || aspects.some((a) => typeof a !== 'number' || !(a > 0.2 && a < 5))) continue;
  const front = l.front, back = l.back;
  if (!front || !back || !okRect(front.rect) || !okRect(back.rect)) continue;
  const fp = pages === 1 ? 0 : 0, bp = pages === 1 ? 0 : 1;   // one page: both sides on it; two pages: Front page 1, Back page 2
  seen.add(l.id);
  out.push({id: l.id, origin: l.origin === 'approved' ? 'approved' : 'owner', pages, aspects: aspects.map((a) => Math.round(a * 10000) / 10000), grids,
   front: {page: fp, rect: round(front.rect)}, back: {page: bp, rect: round(back.rect)},
   addedAt: DAY.test(String(l.addedAt)) ? l.addedAt : new Date().toISOString().slice(0, 10)});
 }
 return out.slice(0, 500);
}

const canonical = (d) => JSON.stringify({format: d.format, generatedAt: d.generatedAt, layouts: d.layouts});
export function signLayouts(layouts, privateKeyPem, nowMs = Date.now()) {
 const doc = {format: LAYOUTS_FORMAT, generatedAt: new Date(nowMs).toISOString(), layouts: cleanLayouts(layouts)};
 return {...doc, signature: edSign(null, Buffer.from(canonical(doc)), privateKeyPem).toString('base64')};
}
export function verifyLayouts(doc, publicKeyPem) {
 try {
  if (!doc || doc.format !== LAYOUTS_FORMAT || typeof doc.signature !== 'string' || !Array.isArray(doc.layouts)) return null;
  if (!edVerify(null, Buffer.from(canonical(doc)), createPublicKey(publicKeyPem), Buffer.from(doc.signature, 'base64'))) return null;
  return {generatedAt: String(doc.generatedAt), layouts: cleanLayouts(doc.layouts)};
 } catch { return null; }
}

/** pagesFp: [{aspect, grid: Uint8Array}] of the uploaded file. Returns the closest saved layout or null. */
export function matchLayout(layouts, pagesFp) {
 let best = null, bestD = Infinity;
 for (const l of layouts) {
  if (l.pages !== Math.min(2, pagesFp.length) || pagesFp.length > 2) continue;
  let worst = 0, ok = true;
  for (let p = 0; p < l.pages && ok; p++) {
   if (Math.abs(l.aspects[p] - pagesFp[p].aspect) > MATCH_ASPECT * l.aspects[p]) { ok = false; break; }
   const d = gridDistance(Buffer.from(l.grids[p], 'base64'), pagesFp[p].grid);
   if (d > MATCH_DISTANCE) ok = false; else worst = Math.max(worst, d);
  }
  if (ok && worst < bestD) { best = l; bestD = worst; }
 }
 return best ? {layout: best, distance: bestD} : null;
}

// ---- Suggestions from customer PCs (owner 2026-12-18) ----------------------------------------------
// A PC whose operator had to fix the Auto Detect crop by hand sends only the page fingerprint and the
// crop (never the card). The Admin groups the same kind of card from many PCs and approves it.
export const SUGGEST_MIN_PCS = 3;
const median = (xs) => { const a = [...xs].sort((p, q) => p - q); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const medRect = (rs) => [0, 1, 2, 3].map((k) => Math.round(median(rs.map((r) => r[k])) * 10000) / 10000);

/** items: [{account, id, pages, aspects, grids, front:{rect}, back:{rect}, atMs}] -> groups of the same layout. */
export function groupSuggestions(items) {
 const groups = [];
 for (const it of Array.isArray(items) ? items : []) {
  const clean = cleanLayouts([{...it, id: /^[a-f0-9]{16}$/.test(String(it?.id)) ? it.id : '0000000000000000'}])[0];
  if (!clean) continue;
  const fp = clean.grids.map((g, i) => ({aspect: clean.aspects[i], grid: Buffer.from(g, 'base64')}));
  let g = groups.find((x) => matchLayout([x.layout], fp));
  if (!g) { g = {layout: clean, members: []}; groups.push(g); }
  g.members.push({account: String(it.account || ''), id: String(it.id || ''), front: clean.front.rect, back: clean.back.rect, atMs: Number(it.atMs) || 0});
 }
 return groups.map((g) => {
  const pcs = new Set(g.members.map((m) => m.account)).size;
  return {id: g.layout.id, pages: g.layout.pages, aspects: g.layout.aspects, grids: g.layout.grids,
   front: {page: 0, rect: medRect(g.members.map((m) => m.front))}, back: {page: g.layout.pages - 1, rect: medRect(g.members.map((m) => m.back))},
   pcs, times: g.members.length, lastAtMs: Math.max(...g.members.map((m) => m.atMs)), members: g.members.map((m) => ({account: m.account, id: m.id}))};
 }).sort((a, b) => b.pcs - a.pcs || b.times - a.times);
}
