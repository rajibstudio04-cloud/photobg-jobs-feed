// PhotoBG Job Updates — option B (owner 2026-12-19): read EVERY advertisement listed on Assam Career,
// FreeJobAlert and Sarkari Result, open each post once, and find the official proof inside it:
//   live by itself  = official notification PDF + last date + official link (that PhotoBG can open)
//   otherwise       = waits in Admin with the reason (no PDF / no last date / no official link / ...)
// The aggregator page itself is never shown to customers. Runs on the owner's PC (no Railway cost);
// each post page is read once and remembered in aggregator-cache.json (shared by both owner PCs).
import crypto from 'node:crypto';
import {isOfficialUrl, trustScore} from '../../lib/job-updates.mjs';

const FJA_POST = /^https:\/\/www\.freejobalert\.com\/articles\/[a-z0-9-]+$/i;
export const AGGREGATORS = Object.freeze([
  {host: 'www.assamcareer.com', name: 'Assam Career', list: 'https://www.assamcareer.com/search?max-results=60', region: 'assam',
    post: /^https:\/\/www\.assamcareer\.com\/20\d{2}\/\d{2}\/[a-z0-9-]+\.html$/i},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert', list: 'https://www.freejobalert.com/latest-notifications/', region: 'india',
    post: /^https:\/\/www\.freejobalert\.com\/articles\/[a-z0-9-]+$/i},
  {host: 'www.sarkariresult.com', name: 'Sarkari Result', list: 'https://www.sarkariresult.com/latestjob/', region: 'india',
    post: /^https:\/\/www\.sarkariresult\.com\/20\d{2}\/[a-z0-9-]+\/$/i},
  // Owner 2026-12-26: every state's own list too (the all-India list rarely shows small-state notices,
  // e.g. Meghalaya). A post found here is marked with that state if the post itself names none.
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Andhra Pradesh', list: 'https://www.freejobalert.com/ap-government-jobs/', region: 'india', state: 'Andhra Pradesh', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Arunachal Pradesh', list: 'https://www.freejobalert.com/arunachal-pradesh-government-jobs/', region: 'india', state: 'Arunachal Pradesh', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Bihar', list: 'https://www.freejobalert.com/bihar-government-jobs/', region: 'india', state: 'Bihar', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Chhattisgarh', list: 'https://www.freejobalert.com/chhattisgarh-government-jobs/', region: 'india', state: 'Chhattisgarh', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Delhi', list: 'https://www.freejobalert.com/delhi-government-jobs/', region: 'india', state: 'Delhi', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Goa', list: 'https://www.freejobalert.com/goa-government-jobs/', region: 'india', state: 'Goa', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Gujarat', list: 'https://www.freejobalert.com/gujarat-government-jobs/', region: 'india', state: 'Gujarat', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Haryana', list: 'https://www.freejobalert.com/haryana-government-jobs/', region: 'india', state: 'Haryana', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Himachal Pradesh', list: 'https://www.freejobalert.com/hp-government-jobs/', region: 'india', state: 'Himachal Pradesh', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Jammu & Kashmir', list: 'https://www.freejobalert.com/jk-government-jobs/', region: 'india', state: 'Jammu & Kashmir', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Jharkhand', list: 'https://www.freejobalert.com/jharkhand-government-jobs/', region: 'india', state: 'Jharkhand', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Karnataka', list: 'https://www.freejobalert.com/karnataka-government-jobs/', region: 'india', state: 'Karnataka', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Kerala', list: 'https://www.freejobalert.com/kerala-government-jobs/', region: 'india', state: 'Kerala', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Madhya Pradesh', list: 'https://www.freejobalert.com/mp-government-jobs/', region: 'india', state: 'Madhya Pradesh', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Maharashtra', list: 'https://www.freejobalert.com/maharashtra-government-jobs/', region: 'india', state: 'Maharashtra', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Manipur', list: 'https://www.freejobalert.com/manipur-government-jobs/', region: 'india', state: 'Manipur', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Meghalaya', list: 'https://www.freejobalert.com/meghalaya-government-jobs/', region: 'india', state: 'Meghalaya', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Mizoram', list: 'https://www.freejobalert.com/mizoram-government-jobs/', region: 'india', state: 'Mizoram', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Nagaland', list: 'https://www.freejobalert.com/nagaland-government-jobs/', region: 'india', state: 'Nagaland', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Odisha', list: 'https://www.freejobalert.com/odisha-government-jobs/', region: 'india', state: 'Odisha', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Punjab', list: 'https://www.freejobalert.com/punjab-government-jobs/', region: 'india', state: 'Punjab', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Rajasthan', list: 'https://www.freejobalert.com/rajasthan-government-jobs/', region: 'india', state: 'Rajasthan', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Sikkim', list: 'https://www.freejobalert.com/sikkim-government-jobs/', region: 'india', state: 'Sikkim', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Tamil Nadu', list: 'https://www.freejobalert.com/tn-government-jobs/', region: 'india', state: 'Tamil Nadu', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Telangana', list: 'https://www.freejobalert.com/telangana-government-jobs/', region: 'india', state: 'Telangana', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Tripura', list: 'https://www.freejobalert.com/tripura-government-jobs/', region: 'india', state: 'Tripura', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Uttar Pradesh', list: 'https://www.freejobalert.com/up-government-jobs/', region: 'india', state: 'Uttar Pradesh', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert Uttarakhand', list: 'https://www.freejobalert.com/uttarakhand-government-jobs/', region: 'india', state: 'Uttarakhand', post: FJA_POST},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert West Bengal', list: 'https://www.freejobalert.com/wb-government-jobs/', region: 'india', state: 'West Bengal', post: FJA_POST},
]);
export const REASONS = Object.freeze({
  NO_LAST_DATE: 'Last date not found',
  NO_OFFICIAL_PDF: 'Official notification PDF not found',
  NO_OFFICIAL_LINK: 'Official website link not found',
  SITE_NOT_IN_APP: 'Official site not yet in PhotoBG safe list (shows after the next PhotoBG update)',
  PRIVATE: 'Private company / school: owner check',
});
const MAX_NEW_POSTS = 150;         // post pages opened per run (new posts first)
const RECHECK_MS = 12 * 3600e3;    // a waiting post is opened again after 12 h (last date / PDF may be added)
const KEEP_DAYS = 60;

const MONTHS = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12};
export function parseDates(text) {
  const out = [];
  for (const m of String(text).matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/g)) out.push([+m[3], +m[2], +m[1]]);
  for (const m of String(text).matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3})[a-z]*[\s,.-]+(20\d{2})\b/g)) if (MONTHS[m[2].toLowerCase()]) out.push([+m[3], MONTHS[m[2].toLowerCase()], +m[1]]);
  for (const m of String(text).matchAll(/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/g)) if (MONTHS[m[1].toLowerCase()]) out.push([+m[3], MONTHS[m[1].toLowerCase()], +m[2]]);
  return out.filter(([, mo, d]) => mo >= 1 && mo <= 12 && d >= 1 && d <= 31).map(([y, mo, d]) => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
}
const ENT = {amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', hellip: '…'};
export const decode = (s) => String(s).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
export const strip = (h) => decode(String(h).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d|td|th)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
const one = (s) => String(s).replace(/\s+/g, ' ').trim();

// Owner 2026-12-19: PhotoBG is for all of India, so every state's jobs are kept. The state is noted
// (for Admin now, and for a state filter in a later PhotoBG version).
const STATES = [
  ['Assam', /\b(assam|guwahati|dispur|apsc|slprb|asseb|ahsec|seba|adre|apgcl|apdcl|kaac|btc)\b/i],
  ['Bihar', /\b(bihar|bpsc|bssc|csbc|patna|bseidc|biada)\b/i], ['Uttar Pradesh', /\b(uttar pradesh|upsssc|uppsc|uppbpb|lucknow|jhansi|\bup police)\b/i],
  ['West Bengal', /\b(west bengal|wbssc|wbpsc|kolkata)\b/i], ['Odisha', /\b(odisha|osssc|opsc|ossc|bhubaneswar)\b/i], ['Jharkhand', /\b(jharkhand|jssc|jpsc|ranchi)\b/i],
  ['Haryana', /\b(haryana|hssc|htet)\b/i], ['Himachal Pradesh', /\b(himachal|hprca|hppsc|shimla)\b/i], ['Punjab', /\b(punjab(?! (?:&|and) sind)|pspcl|psssb)\b/i],
  ['Rajasthan', /\b(rajasthan|rsmssb|rpsc|jaipur)\b/i], ['Madhya Pradesh', /\b(madhya pradesh|mpesb|mppsc|bhopal|indore)\b/i], ['Chhattisgarh', /\b(chhattisgarh|cgssb|cgpsc|cgvyapam|raipur)\b/i],
  ['Gujarat', /\b(gujarat|gsssb|gpsc|ahmedabad)\b/i], ['Maharashtra', /\b(maharashtra(?! bank)|mpsc|mumbai|pune)\b(?!.*bank of maharashtra)/i], ['Goa', /\b(goa|gssc)\b/i],
  ['Karnataka', /\b(karnataka|kpsc|kea|bengaluru|bangalore)\b/i], ['Kerala', /\b(kerala|kpsc kerala|thiruvananthapuram)\b/i], ['Tamil Nadu', /\b(tamil nadu|tnpsc|tnusrb|chennai)\b/i],
  ['Telangana', /\b(telangana|tspsc|tgpsc|hyderabad)\b/i], ['Andhra Pradesh', /\b(andhra|appsc|apcob|visakhapatnam|vijayawada)\b/i], ['Uttarakhand', /\b(uttarakhand|uksssc|ukpsc|dehradun)\b/i],
  ['Delhi', /\b(delhi police|dsssb|delhi high court|ndmc)\b/i], ['Jammu & Kashmir', /\b(jammu|kashmir|jkssb|j&k)\b/i], ['Ladakh', /\bladakh\b/i],
  ['Meghalaya', /\b(meghalaya|shillong)\b/i], ['Arunachal Pradesh', /\b(arunachal|appsc arunachal|itanagar)\b/i], ['Nagaland', /\b(nagaland|kohima)\b/i], ['Manipur', /\b(manipur|imphal)\b/i],
  ['Mizoram', /\b(mizoram|aizawl|kolasib|mirb)\b/i], ['Tripura', /\b(tripura|agartala)\b/i], ['Sikkim', /\b(sikkim|gangtok)\b/i],
  ['Puducherry', /\bpuducherry\b/i], ['Chandigarh', /\bchandigarh\b/i], ['Andaman & Nicobar', /\b(andaman|nicobar)\b/i],
];
export function stateOf(text) { const t = String(text).replace(/bank of maharashtra|punjab (?:&|and) sind bank/gi, ''); return (STATES.find(([, re]) => re.test(t)) || [''])[0]; }
const NOT_A_JOB = /holiday list|routine|scholarship|syllabus|exam pattern|time ?table|previous (year )?(question )?papers?|answer key|cut ?off|counselling|admission|merit scholarship|fellowship stipend|calendar/i;
const ADMIT = /admit card|call letter|hall ticket|e-?admit|exam city|exam date/i;
const RESULT = /\bresults?\b|merit list|select(?:ed|ion)? list|score ?card|final list|candidates list/i;
export const kindOfTitle = (t) => ADMIT.test(t) ? 'admit' : RESULT.test(t) ? 'result' : 'job';
const BANKY = /\bbank\b|\bibps\b|\bsbi\b|\brbi\b|nabard|\bippb\b|\bexim\b|\bnhb\b|\bsidbi\b/i;
const PSUY = /\b(limited|ltd|corporation|refinery|oil india|ongc|iocl|bhel|ntpc|nhpc|powergrid|gail|bpcl|hpcl|coal india|apgcl|apdcl|aegcl|nrl|nlc|sail|hal|bel|aai|fci|ircon|rites|hurl|iffco|wamul|nhidcl)\b/i;
const PRIVATEY = /\b(academy|school|pvt|private|hospital|foundation|ngo|society|trust)\b/i;
const GOVY = /\b(govt|government|commission|board|directorate|department|ministry|district|deputy commissioner|police|court|university|council|authority|nhm|ssa|dee|dse|apsc|slprb|kaac|btc|panchayat|municipal|army|navy|air force|rifles|crpf|bsf|cisf|itbp|ssb|nit|iit|iim|aiims|icar|asrb|drdo|isro|nta|ssc|upsc|rrb|rrc|railway|kendriya vidyalaya|navodaya|sainik school|gaon pradhan|anganwadi|asha)\b/i;
export function sectorOf(t) { return BANKY.test(t) ? 'bank' : GOVY.test(t) ? 'govt' : PSUY.test(t) ? 'psu' : PRIVATEY.test(t) ? 'private' : 'govt'; }
const ASSAMY = /\b(assam|guwahati|gauhati|dispur|apsc|slprb|kaac|btc|bodoland|dibrugarh|jorhat|tezpur|silchar|nagaon|tinsukia|golaghat|sivasagar|barpeta|kamrup|nalbari|dhubri|goalpara|kokrajhar|karimganj|hailakandi|cachar|lakhimpur|dhemaji|morigaon|darrang|sonitpur|biswanath|bongaigaon|chirang|baksa|udalguri|majuli|hojai|karbi|dima hasao|charaideo|tamulpur|bajali|south salmara|west karbi|numaligarh|digboi|duliajan|apgcl|apdcl|aegcl|wamul|seba|asseb|ahsec|dhs|nhm assam|adre)\b/i;

// Official = government / recruiting-body address. Aggregators, file hosts, social and app stores never are.
const GOVLIKE = ['.gov.in', '.nic.in', '.ac.in', '.res.in', '.edu.in', '.mil.in', '.bank.in', '.gov'];
const NEVER = /(^|\.)(assamcareer|freejobalert|sarkariresult|sarkariresults|sarkariexam|rojgarresult|sarkariresultportal|jagranjosh|adda247|testbook|indgovtjobs|freshersworld|naukri|google|goo|bit|tinyurl|t|telegram|whatsapp|wa|facebook|fb|instagram|youtube|youtu|x|twitter|linkedin|apple|play|blogger|blogspot|googleusercontent|drive|docs|dropbox|scribd|cbexams)\.(com|org|in|me|ly|be|org\.in|co\.in|net)$/i;
export function hostOf(u) { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } }
export const govLike = (u) => { const h = hostOf(u); return !!h && /^https?:/i.test(u) && !NEVER.test(h) && (isOfficialUrl(u) || GOVLIKE.some((s) => h.endsWith(s))); };
const isPdf = (u) => /\.pdf(?:$|[?#])/i.test(u);

/** Posts listed on an aggregator page: [{postUrl, title, listLastDate}] (newest first, as listed). */
export function listPosts(html, agg, today) {
  const out = [], seen = new Set();
  for (const m of String(html).matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{2,600}?)<\/a>(?=([\s\S]{0,700}))/gi)) {
    let url; try { url = new URL(decode(m[1]), agg.list).toString().replace(/[?#].*$/, ''); } catch { continue; }
    if (!agg.post.test(url) || seen.has(url)) continue;
    const text = one(strip(m[2]));
    if (/^[A-Za-z]+ \d{1,2}, 20\d{2}$/.test(text)) continue;   // archive date links
    if (text.length < 12 || /^(read more|get details|click here|more|view)$/i.test(text)) {
      // FreeJobAlert: the row (board · post name · last date) is before the "Get Details" link.
      if (agg.host !== 'www.freejobalert.com') continue;
    }
    let title = text.replace(/\s*\|\s*last date\s*:?.*$/i, '').trim();
    let listLastDate = '';
    const inLink = text.match(/last date\s*:?\s*([0-9./-]{8,10})/i);
    if (inLink) listLastDate = parseDates(inLink[1])[0] || '';
    if (agg.host === 'www.freejobalert.com') {
      const rowStart = html.lastIndexOf('<tr', m.index), row = rowStart > 0 ? html.slice(rowStart, m.index) : '';
      const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => one(strip(c[1])));
      if (cells.length >= 5) { title = `${cells[1]} – ${cells[2]}`; listLastDate = parseDates(cells.at(-1) || cells[5] || '')[0] || listLastDate; }
      else if (title.length < 12) continue;
    }
    title = title.replace(/\s+/g, ' ').slice(0, 180);
    if (title.length < 12 || NOT_A_JOB.test(title)) continue;
    seen.add(url);
    out.push({postUrl: url, title, listLastDate: listLastDate && listLastDate >= today ? listLastDate : ''});
  }
  return out.slice(0, 120);
}

/** One post page -> what it proves: title, last date, official PDF / website / apply links. */
export function readPost(html, postUrl, today) {
  const h = String(html);
  const title = one(strip((h.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || h.match(/<title>([\s\S]*?)<\/title>/i) || [, ''])[1])).replace(/\s*[-|–]\s*(assam ?career|freejobalert|sarkari ?result).*$/i, '').slice(0, 180);
  const text = strip(h);
  // Last date to apply: the first "Last date ..." that is today or later (fee last date is the same or earlier).
  let lastDate = '';
  for (const m of text.matchAll(/(?:last|closing|end)\s*date[^0-9]{0,45}?((?:\d{1,2}[./-]\d{1,2}[./-]20\d{2})|(?:\d{1,2}(?:st|nd|rd|th)?[\s-]+[a-z]{3,9}[\s,.-]+20\d{2})|(?:[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+20\d{2}))/gi)) {
    const d = parseDates(m[1])[0];
    if (d && d >= today) { lastDate = d; break; }
  }
  const links = [];
  for (const m of h.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]{0,400}?)<\/a>/gi)) {
    let url; try { url = new URL(decode(m[1]), postUrl).toString(); } catch { continue; }
    if (!/^https?:/i.test(url)) continue;
    const before = one(strip(h.slice(Math.max(0, m.index - 260), m.index))).slice(-140);
    links.push({url, label: (one(strip(m[2])) + ' ' + before).toLowerCase()});
  }
  const official = links.filter((l) => govLike(l.url));
  const pdfs = official.filter((l) => isPdf(l.url));
  const pdf = (pdfs.find((l) => /notification|advertisement|advt|notice|detailed|official/i.test(l.label)) || pdfs[0])?.url || '';
  const site = (links.find((l) => /official website|official site|official portal/.test(l.label) && !NEVER.test(hostOf(l.url)) && !isPdf(l.url)) || official.find((l) => !isPdf(l.url)))?.url || '';
  const apply = (links.find((l) => /apply online|online application|registration|apply here/.test(l.label) && !NEVER.test(hostOf(l.url))))?.url || '';
  // A PDF on the department's own website (named "Official Website" in the post) is official too.
  const siteHost = hostOf(site);
  const ownPdf = pdf || (siteHost ? links.find((l) => isPdf(l.url) && hostOf(l.url) === siteHost)?.url || '' : '');
  // The state named in the title or near the top of the post (empty = central / All India).
  const at = Math.max(0, text.indexOf(title.slice(0, 30)));
  const state = stateOf(title) || stateOf(text.slice(at, at + 1200));
  return {title, lastDate, pdf: ownPdf, site, apply, state};
}

/** Decide live / waiting and the reasons, from what the post proved. */
export function judge(p, kind, sector) {
  const reasons = [];
  const candidates = [p.pdf, p.site, p.apply].filter(Boolean);
  const inApp = candidates.find((u) => isOfficialUrl(u)) || '';
  if (kind === 'job' && !p.lastDate) reasons.push('NO_LAST_DATE');
  if (kind === 'job' && !p.pdf) reasons.push('NO_OFFICIAL_PDF');
  if (!p.pdf && !p.site) reasons.push('NO_OFFICIAL_LINK');
  else if (!inApp) reasons.push('SITE_NOT_IN_APP');
  if (sector === 'private') reasons.push('PRIVATE');
  // Link shown to customers: the official PDF if PhotoBG can open it, else the official site.
  const officialUrl = (isOfficialUrl(p.pdf) && p.pdf) || inApp || p.pdf || p.site || '';
  return {reasons, officialUrl};
}

/** "APGCL Recruitment 2027 – 12 Posts" -> "APGCL"; "IPPB – Junior Associate…" -> "IPPB". */
export function orgOf(title) {
  const t = String(title).split(/\s+(?:recruitment|online form|notification|vacancy|vacancies|admit card|result|exam|walk[- ]in|apprentice)\b|\s+[–—-]\s+/i)[0].trim();
  return t.length >= 2 && t.length <= 70 ? t : String(title).slice(0, 60);
}
const idOf = (postUrl) => crypto.createHash('sha256').update('agg|' + postUrl).digest('hex').slice(0, 16);
const titleWords = (t) => new Set(String(t).toLowerCase().match(/[a-z]{4,}|\d{4}/g) ?? []);
function sameJob(a, b) { const A = titleWords(a), B = titleWords(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n >= 3 && n / Math.min(A.size, B.size) >= 0.5; }
const plusDays = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

/**
 * pages: list pages read this run are added here (for the debug copy); cache: aggregator-cache.json
 * content (changed in place); official: notices found on the official websites (to skip duplicates).
 * Returns review items in the same shape as official ones, plus status / reasons / via / postUrl.
 */
export async function scanAggregators({pages, cache, fetchPage, official = [], today, nowMs = Date.now(), errors = []}) {
  cache.posts ??= {};
  // 1) New posts from today's list pages.
  for (const agg of AGGREGATORS) {
    let html;
    try { html = await fetchPage(agg.list); pages.push({url: agg.list, html}); } catch (e) { errors.push(agg.list + ': ' + String(e.message || e).slice(0, 120)); continue; }
    for (const item of listPosts(html, agg, today)) {
      const c = cache.posts[item.postUrl];
      if (c) { c.listedAt = today; if (agg.state && !c.hintState) c.hintState = agg.state; if (item.listLastDate && !c.listLastDate) c.listLastDate = item.listLastDate; continue; }
      cache.posts[item.postUrl] = {host: agg.host, region: agg.region, ...(agg.state ? {hintState: agg.state} : {}), listTitle: item.title, listLastDate: item.listLastDate, firstSeen: today, listedAt: today};
    }
  }
  // 2) Open post pages: never-read first, then waiting ones not read for 12 h. Polite: one at a time.
  const due = Object.entries(cache.posts).filter(([, c]) => !c.readAt || (c.waiting && nowMs - c.readAt > RECHECK_MS))
    .sort(([, a], [, b]) => (a.readAt ? 1 : 0) - (b.readAt ? 1 : 0) || String(b.firstSeen).localeCompare(String(a.firstSeen))).slice(0, MAX_NEW_POSTS);
  for (const [postUrl, c] of due) {
    try {
      const r = readPost(await fetchPage(postUrl), postUrl, today);
      Object.assign(c, {title: r.title || c.listTitle, lastDate: r.lastDate || c.listLastDate || '', pdf: r.pdf, site: r.site, apply: r.apply, state: r.state || '', readAt: nowMs});
    } catch (e) { errors.push(postUrl + ': ' + String(e.message || e).slice(0, 120)); c.readAt = c.readAt || 0; }
    await new Promise((res) => setTimeout(res, 300));
  }
  // 3) Every remembered post that is still valid becomes a review item (posts stay after they leave the list page).
  const out = [];
  for (const [postUrl, c] of Object.entries(cache.posts)) {
    if (plusDays(c.firstSeen, KEEP_DAYS) < today) { delete cache.posts[postUrl]; continue; }
    if (!c.readAt) continue;
    const title = c.title || c.listTitle;
    if (!title || NOT_A_JOB.test(title)) { c.waiting = false; continue; }
    const kind = kindOfTitle(title);
    const lastDate = kind === 'job' ? (c.lastDate || c.listLastDate || '') : plusDays(c.firstSeen, 30);
    if (lastDate && lastDate < today) { c.waiting = false; continue; }
    if (!lastDate && plusDays(c.firstSeen, 30) < today) { c.waiting = false; continue; }   // no date: waits 30 days at most
    const sector = sectorOf(title);
    const {reasons, officialUrl} = judge({pdf: c.pdf, site: c.site, apply: c.apply, lastDate}, kind, sector);
    c.waiting = reasons.length > 0;
    // Already found on the official website itself? Then the official item is enough.
    if (official.some((o) => (officialUrl && o.officialUrl === officialUrl) || (sameJob(o.title, title) && (!lastDate || o.lastDate === lastDate)))) continue;
    const twin = out.find((o) => (c.pdf && o.pdfUrl === c.pdf) || (sameJob(o.title, title) && o.lastDate === lastDate));
    if (twin) { if (!twin.via.includes(c.host)) twin.via.push(c.host); continue; }
    const state = c.state || stateOf(title) || c.hintState || '';
    const region = state === 'Assam' || ASSAMY.test(title) ? 'assam' : 'india';   // the place in the notice, not the website that listed it
    const live = reasons.length === 0;
    const trust = live ? trustScore({officialUrl, officialHasTitle: true, sources: [], lastDate, sector}, nowMs) : {score: 50, level: 'check', reason: reasons.map((r) => REASONS[r]).join(' · ')};
    out.push({id: idOf(postUrl), org: orgOf(title), region, sector, qualification: '', addedAt: c.firstSeen, title, officialUrl, lastDate, kind,
      trust: live && trust.level === 'reject' ? {score: 50, level: 'check', reason: trust.reason} : trust,
      state: region === 'assam' ? 'Assam' : state, status: live ? 'live' : 'waiting', reasons, via: [c.host], postUrl, pdfUrl: c.pdf || '', siteUrl: c.site || '', applyUrl: c.apply || ''});
  }
  return out;
}
