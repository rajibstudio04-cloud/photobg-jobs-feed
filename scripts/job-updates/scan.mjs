#!/usr/bin/env node
// PhotoBG Job Updates — daily scan (runs on the free GitHub schedule at 10 pm IST, never on Railway).
// 1. Read each official page, keep links that look like a recruitment notice with a last date.
// 2. Confirm with the 'agree' sites (same title words + same last date) and give a Trust Score.
// 3. Apply the owner's Admin choices (hide / approve / auto-live OFF) from overrides.json.
// 4. Sign with Ed25519 (key only in the JOBS_SIGNING_KEY secret) and write jobs.json + review.json.
// Usage: node scan.mjs <outDir> [overrides.json]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {isOfficialUrl, trustScore, signJobs, istToday} from '../../lib/job-updates.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const sources = JSON.parse(fs.readFileSync(path.join(here, 'sources.json'), 'utf8'));
const MONTHS = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12};
const KEYWORDS = /recruit|vacanc|notification|advertisement|advt|posts? of|apply online|engagement of/i;

export function parseDates(text) {
  const out = [];
  for (const m of text.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/g)) out.push([+m[3], +m[2], +m[1]]);
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3})[a-z]*[\s,.-]+(20\d{2})\b/g)) if (MONTHS[m[2].toLowerCase()]) out.push([+m[3], MONTHS[m[2].toLowerCase()], +m[1]]);
  return out.filter(([y, mo, d]) => mo >= 1 && mo <= 12 && d >= 1 && d <= 31).map(([y, mo, d]) => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
}
const strip = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
export const titleWords = (t) => new Set(t.toLowerCase().match(/[a-z]{4,}|\d{4}/g) ?? []);
export function sameJob(a, b) {
  const A = titleWords(a), B = titleWords(b);
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n >= 3 && n / Math.min(A.size, B.size) >= 0.5;
}

/** Recruitment links with a last date, from one official page. */
export function candidatesFrom(html, pageUrl, today) {
  const out = [];
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{3,400}?)<\/a>([\s\S]{0,400})/gi)) {
    const title = strip(m[2]).trim();
    if (!KEYWORDS.test(title) || title.length < 12) continue;
    let url; try { url = new URL(m[1], pageUrl).toString(); } catch { continue; }
    if (!isOfficialUrl(url)) continue;
    const near = strip(m[2] + ' ' + m[3]);
    const lastMatch = near.match(/(last|closing|end)\s*date[^0-9a-z]{0,20}([\s\S]{0,30})/i);
    const dates = parseDates(lastMatch ? lastMatch[2] : near).filter((d) => d >= today);
    if (!dates.length) continue;
    out.push({title: title.slice(0, 160), officialUrl: url, lastDate: lastMatch ? dates[0] : dates.sort().at(-1)});
  }
  return out;
}

/** Firebase {hide:{id:true}, approve:{id:true}, autoLive:false} -> scanner overrides. */
export function adminToOverrides(a, base = {}) {
  const ids = (o) => Object.keys(o && typeof o === 'object' ? o : {}).filter((k) => /^[a-f0-9]{16}$/.test(k) && o[k] === true);
  return {...base, hide: [...(base.hide || []), ...ids(a.hide)], approve: [...(base.approve || []), ...ids(a.approve)], autoLive: a.autoLive !== false && base.autoLive !== false};
}

/** A confirming site must show the same title words AND the same last date close together. */
export function agreesOn(text, title, lastDate) {
  const key = [...titleWords(title)].filter((w) => !/^\d+$/.test(w)).sort((a, b) => b.length - a.length)[0];
  if (!key) return false;
  const low = text.toLowerCase();
  for (let i = low.indexOf(key), n = 0; i >= 0 && n < 50; i = low.indexOf(key, i + 1), n++) {
    const win = text.slice(Math.max(0, i - 250), i + 350);
    if (sameJob(title, win) && parseDates(win).includes(lastDate)) return true;
  }
  return false;
}

const why = (e) => [e.message, e.cause?.code, e.cause?.message].filter(Boolean).join(' / ').slice(0, 200);

async function get(url) {
  const r = await fetch(url, {headers: {'user-agent': 'PhotoBG-JobUpdates/1.0 (+daily check of public notices)'}, signal: AbortSignal.timeout(20000), redirect: 'follow'});
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return (await r.text()).slice(0, 3_000_000);
}

export async function scan({fetchPage = get, overrides = {}, autoLive = true, nowMs = Date.now()} = {}) {
  const today = istToday(nowMs), found = [], errors = [];
  const agreePages = [], pages = [];
  for (const u of sources.agree) { try { const h = await fetchPage(u); pages.push({url: u, html: h}); agreePages.push({host: new URL(u).hostname, text: strip(h)}); } catch (e) { errors.push(u + ': ' + why(e)); } }
  for (const src of sources.official) {
    let html; try { html = await fetchPage(src.url); } catch (e) { errors.push(src.url + ': ' + why(e)); continue; }
    pages.push({url: src.url, html});
    for (const c of candidatesFrom(html, src.url, today)) {
      const agreeing = agreePages.filter((p) => agreesOn(p.text, c.title, c.lastDate)      ).map((p) => ({host: p.host, lastDate: c.lastDate}));
      const trust = trustScore({officialUrl: c.officialUrl, officialHasTitle: true, sources: agreeing, lastDate: c.lastDate}, nowMs);
      const id = crypto.createHash('sha256').update(c.officialUrl + '|' + c.title).digest('hex').slice(0, 16);
      found.push({id, org: src.org, region: src.region, qualification: '', addedAt: overrides.addedAt?.[id] || today, ...c, trust});
    }
  }
  const hide = new Set(overrides.hide || []), approve = new Set(overrides.approve || []);
  const live = found.filter((j) => !hide.has(j.id) && (approve.has(j.id) || (autoLive && overrides.autoLive !== false && j.trust.level === 'high')));
  const extra = (overrides.manual || []).filter((j) => isOfficialUrl(j.officialUrl));
  return {live: [...live, ...extra], review: found, errors, pages};
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const outDir = process.argv[2] || 'out';
  let overrides = process.argv[3] && fs.existsSync(process.argv[3]) ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')) : {};
  // Admin panel choices (Approve / Hide / Auto-live OFF) are kept in Firebase 'job_admin' (public read, admin write).
  if (process.env.JOBS_ADMIN_URL) {
    try { const r = await fetch(process.env.JOBS_ADMIN_URL, {signal: AbortSignal.timeout(15000)}); const a = r.ok ? await r.json() : null; if (a) overrides = adminToOverrides(a, overrides); }
    catch (e) { console.error('Admin choices not read: ' + e.message); }
  }
  const key = process.env.JOBS_SIGNING_KEY;
  if (!key) { console.error('JOBS_SIGNING_KEY secret is missing'); process.exit(2); }
  const {live, review, errors, pages} = await scan({overrides});
  // Page snapshots (public notices only) so the parser can be tuned to each official site.
  if (process.env.JOBS_DEBUG === '1') {
    const dir = path.join(outDir, 'debug'); fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true});
    for (const p of pages) fs.writeFileSync(path.join(dir, new URL(p.url).hostname + '.html'), p.html.slice(0, 400000));
  }
  fs.mkdirSync(outDir, {recursive: true});
  fs.writeFileSync(path.join(outDir, 'jobs.json'), JSON.stringify(signJobs(live, key)));
  fs.writeFileSync(path.join(outDir, 'review.json'), JSON.stringify({at: new Date().toISOString(), review, errors}, null, 1));
  console.log(`live ${live.length} · found ${review.length} · page errors ${errors.length}`);
}
