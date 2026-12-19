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
import {fileURLToPath} from 'node:url';
import {isOfficialUrl, trustScore, signJobs, signMore, istToday, SHOW_DAYS} from '../../lib/job-updates.mjs';
import {signLayouts, verifyLayouts, cleanLayouts} from '../../lib/card-layouts.mjs';
import {scanAggregators} from './aggregators.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sources = JSON.parse(fs.readFileSync(path.join(here, 'sources.json'), 'utf8'));
const MONTHS = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12};
const KEYWORDS = /recruit|vacanc|notification|advertisement|advt|posts? of|apply online|engagement of/i;
const ADMIT = /admit card|call letter|hall ticket|e-?admit/i;
const RESULT = /\bresults?\b|merit list|select(?:ed|ion)? list|score ?card|scores of|marks of|marks list/i;
/** job / admit / result from the notice's own words. */
export const kindOf = (t) => ADMIT.test(t) ? 'admit' : RESULT.test(t) ? 'result' : 'job';
const PER_SOURCE_NOTICES = 8;   // Admit Card / Result: only the newest few from each page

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
const GENERIC = /^(apply( online| now)?|click here|download|advertisement|notification|details?|view|new|english|hindi|link)\b/i;
const TITLE_IN = /((?:recruitment|engagement|notification|advertisement|walk[- ]in)\b[^()|]{6,160}?)(?=\s*(?:\(|advertisement no|last date|$))/gi;
const LAST_IN = /(?:last|closing|end)\s*date[^0-9a-z]{0,25}((?:\d{1,2}[./-]\d{1,2}[./-]20\d{2})|(?:\d{1,2}(?:st|nd|rd|th)?[\s-]+[a-z]{3,9}[\s,.-]+20\d{2}))/i;

/** Recruitment links with a last date, from one official page. A generic link ("APPLY ONLINE") takes
 *  its job name and last date from the text just before it (the job's own row or card). */
export function candidatesFrom(html, pageUrl, today) {
  const out = [], seen = new Set(), year = today.slice(0, 4), notices = {admit: 0, result: 0};
  const recent = new Date(Date.parse(today) - 45 * 864e5).toISOString().slice(0, 10);
  // The text after a link is read with a look-ahead (so the next link is not skipped) and stops at the next link.
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{2,400}?)<\/a>(?=([\s\S]{0,400}))/gi)) {
    m[3] = m[3].split(/<a\b/i)[0];
    const text = strip(m[2]).replace(/\s*\((?:new|click here)\)\s*$/i, '').trim();
    const core = text.replace(/\([^)]*\)/g, ' ').replace(/[\d./-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const generic = GENERIC.test(core) && core.split(' ').length <= 3;   // "APPLY ONLINE (30.11.2026 TO 20.12.2026)"
    let url; try { url = new URL(m[1].replace(/&amp;/g, '&'), pageUrl).toString(); } catch { continue; }
    if (!/^https?:/i.test(url)) continue;
    // A link from an official page to an outside portal (e.g. SLPRB's admit card portal): the customer is
    // sent to the official page itself, never to the outside site.
    if (!isOfficialUrl(url)) url = pageUrl;
    const before = strip(html.slice(Math.max(0, m.index - 2500), m.index));
    const near = strip(m[2] + ' ' + m[3]);
    const row = rowContext(before);

    // Admit Card / Result: named by the link or by its own table row; must be recent.
    const kind = kindOf(text) !== 'job' ? kindOf(text) : core.split(' ').length <= 3 && row.text ? kindOf(row.text) : 'job';
    if (kind !== 'job') {
      if (notices[kind] >= PER_SOURCE_NOTICES) continue;
      let title = tidyTitle(text.length >= 25 || !row.text ? text : (/^(notification|notice)\b/i.test(row.text) ? '' : 'Notification ') + row.text);
      // A short link ("Main examination result") gets the name of the recruitment it belongs to.
      if (title.length < 40) { const head = [...strip(html.slice(Math.max(0, m.index - 9000), m.index)).matchAll(TITLE_IN)].map((h) => h[1].trim()).filter((h) => /^(recruitment|engagement)/i.test(h) && h.split(/\s+/).length >= 4).at(-1); if (head) title = tidyTitle(title + ' — ' + head); }
      if (title.length < 12) continue;
      // Dates written inside the link are usually the advertisement's old date; use the row date or the text after the link.
      const urlDates = urlDatesOf(url);
      const dated = urlDates.length ? urlDates : text.length < 25 && row.date ? [row.date] : parseDates(strip(m[3]));
      // "Result of CWT-2025 held on 05-01-2025": every date in the link is more than a year old.
      const own = parseDates(text);
      if (own.length && own.every((d) => d < plusDays(today, -365)) && !url.includes(year)) continue;
      const yearOk = [year, String(+year - 1)].some((y) => text.includes(y) || url.includes(y) || near.slice(0, 160).includes(y));
      if (dated.length ? !dated.some((d) => d >= recent) : !yearOk) continue;
      const key = kind + '|' + title.toLowerCase().slice(0, 80);
      if (seen.has(key)) continue;
      seen.add(key); notices[kind]++;
      out.push({title, officialUrl: url, kind});
      continue;
    }

    let title = '';
    if (KEYWORDS.test(text) && text.length >= 12 && !generic) title = text;
    else if (generic || KEYWORDS.test(text)) {
      const hits = [...before.matchAll(TITLE_IN)].map((h) => h[1].trim()).filter((h) => !/^advertisement\s*no/i.test(h) && h.split(/\s+/).length >= 4);
      const strong = hits.filter((h) => /^(recruitment|engagement|walk)/i.test(h));
      title = (strong.length ? strong : hits).at(-1) || '';
    }
    if (!title || title.length < 12) continue;
    const lm = near.match(LAST_IN) || before.slice(-900).match(LAST_IN);
    let dates = lm ? parseDates(lm[1]) : [];
    if (!dates.length) { const range = parseDates(near); if (range.length >= 2) dates = [range.at(-1)]; }   // "30.11.2026 TO 20.12.2026"
    const lastDate = dates.find((d) => d >= today);
    if (!lastDate) continue;
    title = tidyTitle(title);
    const key = title.toLowerCase() + '|' + lastDate;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({title, officialUrl: url, lastDate, kind: 'job'});
  }
  return out;
}
/** The notice's own table row just before a short link: "17/12/2026 new SLPRB/DPE/2026/74 List of selected …". */
export function rowContext(before) {
  const tail = before.slice(-700);
  const ms = [...tail.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/g)];
  if (!ms.length) return {text: '', date: ''};
  // The row's own update date is followed by its reference number ("16/12/2026 new FA/XI-4/2026/3 …");
  // a date inside the description ("held on 22-11-2026") is not.
  const last = [...ms].reverse().find((x) => /^\s*(?:\(?new\)?\s+)?\S*\/\S*/i.test(tail.slice(x.index + x[0].length, x.index + x[0].length + 60))) || ms.at(-1);
  const date = parseDates(last[0])[0] || '';
  let text = tail.slice(last.index + last[0].length).replace(/\((?:new)\)|\bnew\b/gi, ' ').replace(/\s+/g, ' ').trim();
  // Skip the reference number ("SLPRB/Conduct of Written Test/464/Vol-III/180") up to where the description starts.
  const start = text.slice(0, 90).search(/\b(Notification|Notice|List|Result|Admit|Advertisement|Corrigendum|Final|Select|Recruitment)\b/);
  if (start > 0) text = text.slice(start); else { const ref = text.match(/^\S*\/\S*\s+/); if (ref) text = text.slice(ref[0].length); }
  text = text.split(/\s(?:download|click here|apply online)\b/i)[0].replace(/\s+(notice|select list|result)\s*\|?$/i, '').replace(/[|\s]+$/, '').trim();
  return {text: text.length >= 20 && text.length <= 300 ? text.slice(0, 200) : '', date};
}
const tidyTitle = (t) => { t = t.replace(/&#\d+;|&[a-z]+;/gi, ' ').replace(/\((?:new|click here)\)/gi, ' ').replace(/^[^A-Za-z0-9]+/, '').replace(/\s+/g, ' ').replace(/\s*\((?:new|click here)\)\s*$/i, '').trim(); return (t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t).slice(0, 160); };
/** Dates written in a file name: "Notification-15-12-2026.pdf", "/16122026/", "27022026_Junior". */
export function urlDatesOf(url) {
  let p; try { p = decodeURIComponent(new URL(url).pathname); } catch { return []; }
  const out = parseDates(p.replace(/[_]/g, ' '));
  for (const m of p.matchAll(/(?:^|[^\d])(\d{2})(\d{2})(20\d{2})(?!\d)/g)) out.push(...parseDates(`${m[1]}-${m[2]}-${m[3]}`));
  return [...new Set(out)];
}
const plusDays = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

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

const CERT_CODES = new Set(['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'CERT_UNTRUSTED']);
async function get(url) {
  try {
    const r = await fetch(url, {headers: {'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) PhotoBG-JobUpdates/1.0'}, signal: AbortSignal.timeout(30000), redirect: 'follow'});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return (await r.text()).slice(0, 3_000_000);
  } catch (e) {
    // Many government sites send an incomplete certificate chain. Windows curl (Schannel) completes the
    // chain from Windows and still checks it fully, so the page is read safely.
    if (process.platform !== 'win32' || !CERT_CODES.has(e.cause?.code)) throw e;
    const {spawnSync} = await import('node:child_process');
    const c = spawnSync('curl.exe', ['-sSfL', '--max-time', '30', '--max-filesize', '3000000', '-A', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) PhotoBG-JobUpdates/1.0', url], {encoding: 'utf8', maxBuffer: 4_000_000, windowsHide: true});
    if (c.status !== 0) throw new Error('curl ' + c.status + ' ' + String(c.stderr || '').trim().slice(0, 120));
    return c.stdout;
  }
}

export async function scan({fetchPage = get, overrides = {}, autoLive = true, nowMs = Date.now(), firstSeen = {}, previous = [], cache = null} = {}) {
  const today = istToday(nowMs), found = [], errors = [];
  const agreePages = [], pages = [];
  for (const u of sources.agree) { try { const h = await fetchPage(u); pages.push({url: u, html: h}); agreePages.push({host: new URL(u).hostname, text: strip(h)}); } catch (e) { errors.push(u + ': ' + why(e)); } }
  for (const src of sources.official) {
    let html; try { html = await fetchPage(src.url); } catch (e) {
      errors.push(src.url + ': ' + why(e));
      // Owner 2026-12-19: a website that does not open this time keeps its notices from the last check.
      for (const p of previous) if (p && !p.via && p.org === src.org && p.lastDate >= today && !found.some((f) => f.id === p.id)) found.push(p);
      continue;
    }
    pages.push({url: src.url, html});
    for (const c of candidatesFrom(html, src.url, today)) {
      const id = crypto.createHash('sha256').update(c.officialUrl + '|' + c.title).digest('hex').slice(0, 16);
      if (found.some((f) => f.id === id)) continue;   // the same notice on two pages of one office
      const addedAt = firstSeen[id] || today;
      // Admit Card / Result have no last date: shown for SHOW_DAYS from the day they were first found.
      const lastDate = c.kind === 'job' ? c.lastDate : plusDays(addedAt, SHOW_DAYS);
      if (lastDate < today) continue;
      const sector = src.sector || 'govt';
      const agreeing = c.kind === 'job' ? agreePages.filter((p) => agreesOn(p.text, c.title, lastDate)).map((p) => ({host: p.host, lastDate})) : [];
      const trust = trustScore({officialUrl: c.officialUrl, officialHasTitle: true, sources: agreeing, lastDate, sector}, nowMs);
      found.push({id, org: src.org, region: src.region, sector, qualification: '', addedAt, ...c, lastDate, trust});
    }
  }
  // Option B (owner 2026-12-19): every advertisement on Assam Career / FreeJobAlert / Sarkari Result,
  // live by itself only with official PDF + last date + official link; the rest wait in Admin with the reason.
  const fromLists = cache ? await scanAggregators({pages, cache, fetchPage, official: found, today, nowMs, errors}) : [];
  const all = [...found, ...fromLists];
  const hide = new Set(overrides.hide || []), approve = new Set(overrides.approve || []);
  const on = autoLive && overrides.autoLive !== false;
  const isLive = (j) => !hide.has(j.id) && (approve.has(j.id) || (on && (j.via ? j.status === 'live' : j.trust.level === 'high')));
  for (const j of all) j.status = hide.has(j.id) ? 'hidden' : isLive(j) ? 'live' : 'waiting';
  const live = all.filter(isLive);
  const extra = (overrides.manual || []).filter((j) => isOfficialUrl(j.officialUrl));
  return {live: [...live, ...extra], review: all, errors, pages};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outDir = process.argv[2] || 'out';
  let overrides = process.argv[3] && fs.existsSync(process.argv[3]) ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')) : {};
  // Admin panel choices (Approve / Hide / Auto-live OFF) are kept in Firebase 'job_admin' (public read, admin write).
  // Firebase 'job_admin' address (public read): from the environment or job-admin-url.txt in this folder.
  const urlFile = path.join(outDir, 'job-admin-url.txt');
  if (!process.env.JOBS_ADMIN_URL && fs.existsSync(urlFile)) {
    const u = fs.readFileSync(urlFile, 'utf8').trim().replace(/\/+$/, '');
    if (/^https:\/\/[a-z0-9-]+\.(?:[a-z0-9-]+\.)?(firebaseio\.com|firebasedatabase\.app)$/.test(u)) process.env.JOBS_ADMIN_URL = u + '/job_admin.json';
  }
  if (process.env.JOBS_ADMIN_URL) {
    try { const r = await fetch(process.env.JOBS_ADMIN_URL, {signal: AbortSignal.timeout(15000)}); const a = r.ok ? await r.json() : null; if (a) overrides = adminToOverrides(a, overrides); }
    catch (e) { console.error('Admin choices not read: ' + e.message); }
  }
  const key = process.env.JOBS_SIGNING_KEY || (process.env.JOBS_SIGNING_KEY_FILE && fs.existsSync(process.env.JOBS_SIGNING_KEY_FILE) ? fs.readFileSync(process.env.JOBS_SIGNING_KEY_FILE, 'utf8') : '');
  if (!key) { console.error('JOBS_SIGNING_KEY secret is missing'); process.exit(2); }
  let firstSeen = {}, previous = [];
  try { previous = JSON.parse(fs.readFileSync(path.join(outDir, 'review.json'), 'utf8')).review || []; } catch { /* first run */ }
  for (const j of previous) if (j && /^[a-f0-9]{16}$/.test(j.id) && /^\d{4}-\d{2}-\d{2}$/.test(j.addedAt)) firstSeen[j.id] = j.addedAt;
  const cacheFile = path.join(outDir, 'aggregator-cache.json');
  let cache = {posts: {}};
  try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); if (!cache || typeof cache.posts !== 'object') cache = {posts: {}}; } catch { /* first run */ }
  const {live, review, errors, pages} = await scan({overrides, firstSeen, previous, cache});
  fs.writeFileSync(cacheFile, JSON.stringify(cache));
  // Page snapshots (public notices only) so the parser can be tuned to each official site.
  if (process.env.JOBS_DEBUG === '1') {
    const dir = path.join(outDir, 'debug'); fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true});
    pages.forEach((p, i) => fs.writeFileSync(path.join(dir, String(i + 1).padStart(2, '0') + '-' + new URL(p.url).hostname + '.html'), p.html.slice(0, 400000)));
  }
  fs.mkdirSync(outDir, {recursive: true});
  // Approved notices the current PhotoBG cannot show yet (official site not in its safe list, or no last
  // date) go in a separate signed 'more' list for the next PhotoBG version; PhotoBG 2.0.4 ignores it.
  const signed = signJobs(live, key);
  const shown = new Set(signed.jobs.map((j) => j.id));
  const more = live.filter((j) => j.id && !shown.has(j.id) && /^https:\/\//.test(j.officialUrl || j.postUrl || '')).map((j) => ({id: j.id, title: j.title, org: j.org, region: j.region, kind: j.kind, sector: j.sector, lastDate: j.lastDate || '', officialUrl: j.officialUrl || '', addedAt: j.addedAt}));
  fs.writeFileSync(path.join(outDir, 'jobs.json'), JSON.stringify(more.length ? signMore(signed, more, key) : signed));
  // PVC Card Auto Detect: layouts the owner approved in Admin (Firebase card_layout_approved, layout
  // only) join the owner's own saves in the signed card-layouts.json for every PhotoBG PC.
  if (process.env.JOBS_ADMIN_URL) {
    try {
      const approvedUrl = process.env.JOBS_ADMIN_URL.replace(/\/job_admin\.json$/, '/card_layout_approved.json');
      const r = await fetch(approvedUrl, {signal: AbortSignal.timeout(15000)});
      const tree = r.ok ? await r.json() : null;
      if (tree && typeof tree === 'object' || tree === null) {
        const pub = crypto.createPublicKey(key).export({type: 'spki', format: 'pem'}).toString();
        const file = path.join(outDir, 'card-layouts.json');
        let current = [];
        try { current = verifyLayouts(JSON.parse(fs.readFileSync(file, 'utf8')), pub)?.layouts || []; } catch { /* first time */ }
        const arr = (v) => Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : [];
        const approved = cleanLayouts(Object.entries(tree || {}).map(([id, a]) => ({id, origin: 'approved', pages: a?.pages, aspects: arr(a?.aspects).map(Number), grids: arr(a?.grids),
          front: {page: 0, rect: arr(a?.front).map(Number)}, back: {page: 0, rect: arr(a?.back).map(Number)}, addedAt: istToday()})));
        const keep = current.filter((l) => l.origin !== 'approved');
        const before = JSON.stringify(current.filter((l) => l.origin === 'approved').map((l) => l.id).sort());
        if (before !== JSON.stringify(approved.map((l) => l.id).sort())) {
          fs.writeFileSync(file, JSON.stringify(signLayouts([...keep, ...approved.map((a) => current.find((c) => c.id === a.id) || a)], key)));
          console.log(`card layouts: ${keep.length} owner + ${approved.length} approved`);
        }
      }
    } catch (e) { console.error('Approved card layouts not read: ' + e.message); }
  }
  fs.writeFileSync(path.join(outDir, 'review.json'), JSON.stringify({at: new Date().toISOString(), review, errors}, null, 1));
  console.log(`live ${live.length} · found ${review.length} · waiting ${review.filter((j) => j.status === 'waiting').length} · page errors ${errors.length}`);
}
