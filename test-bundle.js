const OFFICIAL_SUFFIXES = Object.freeze(['.gov.in', '.nic.in']);
const OFFICIAL_HOSTS = Object.freeze([
  'ssc.gov.in', 'upsc.gov.in', 'ibps.in', 'sbi.co.in', 'bank.sbi', 'sbi.bank.in', 'rbi.org.in', 'joinindianarmy.nic.in', 'joinindiannavy.gov.in',
  'agnipathvayu.cdac.in', 'indiapostgdsonline.gov.in', 'rrbcdg.gov.in', 'rrbapply.gov.in', 'nta.ac.in', 'licindia.in',
  'slprbassam.in', 'sebaonline.org', 'apsc.nic.in', 'assam.gov.in', 'ahsec.assam.gov.in', 'ghconline.gov.in',
  'nhm.assam.gov.in', 'dhs.assam.gov.in', 'aai.aero', 'ongcindia.com', 'iocl.com', 'bhel.com', 'drdo.gov.in', 'isro.gov.in',
  // Banks, PSUs, universities and boards (their own websites only)
  'agvbank.co.in', 'nabard.org', 'oil-india.com', 'nrl.co.in', 'gauhati.ac.in', 'dibru.ac.in', 'ahsec.assam.gov.in',
  'ibpsreg.ibps.in', 'ibpsonline.ibps.in', 'recruitment.sbi.bank.in', 'nta.ac.in', 'opportunities.rbi.org.in', 'ntpc.co.in', 'powergrid.in', 'coalindia.in',
]);
function isOfficialUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  return OFFICIAL_SUFFIXES.some((s) => host.endsWith(s)) || OFFICIAL_HOSTS.some((h) => host === h || host.endsWith('.' + h));
}



const AGGREGATORS = Object.freeze([
  {host: 'www.assamcareer.com', name: 'Assam Career', list: 'https://www.assamcareer.com/', region: 'assam',
    post: /^https:\/\/www\.assamcareer\.com\/20\d{2}\/\d{2}\/[a-z0-9-]+\.html$/i},
  {host: 'www.freejobalert.com', name: 'FreeJobAlert', list: 'https://www.freejobalert.com/latest-notifications/', region: 'india',
    post: /^https:\/\/www\.freejobalert\.com\/articles\/[a-z0-9-]+$/i},
  {host: 'www.sarkariresult.com', name: 'Sarkari Result', list: 'https://www.sarkariresult.com/latestjob/', region: 'india',
    post: /^https:\/\/www\.sarkariresult\.com\/20\d{2}\/[a-z0-9-]+\/$/i},
]);
const REASONS = Object.freeze({
  NO_LAST_DATE: 'Last date not found',
  NO_OFFICIAL_PDF: 'Official notification PDF not found',
  NO_OFFICIAL_LINK: 'Official website link not found',
  SITE_NOT_IN_APP: 'Official site not yet in PhotoBG safe list (shows after the next PhotoBG update)',
  PRIVATE: 'Private company / school: owner check',
});
const MAX_NEW_POSTS = 70;          // post pages opened per run (new posts first)
const RECHECK_MS = 12 * 3600e3;    // a waiting post is opened again after 12 h (last date / PDF may be added)
const KEEP_DAYS = 60;

const MONTHS = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12};
function parseDates(text) {
  const out = [];
  for (const m of String(text).matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/g)) out.push([+m[3], +m[2], +m[1]]);
  for (const m of String(text).matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3})[a-z]*[\s,.-]+(20\d{2})\b/g)) if (MONTHS[m[2].toLowerCase()]) out.push([+m[3], MONTHS[m[2].toLowerCase()], +m[1]]);
  for (const m of String(text).matchAll(/\b([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/g)) if (MONTHS[m[1].toLowerCase()]) out.push([+m[3], MONTHS[m[1].toLowerCase()], +m[2]]);
  return out.filter(([, mo, d]) => mo >= 1 && mo <= 12 && d >= 1 && d <= 31).map(([y, mo, d]) => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
}
const ENT = {amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', hellip: '…'};
const decode = (s) => String(s).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
const strip = (h) => decode(String(h).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d|td|th)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
const one = (s) => String(s).replace(/\s+/g, ' ').trim();

// Other states' own jobs are not useful for Assam customers (central / All India / North East stay).
const OTHER_STATE = /\b(bihar|uttar pradesh|\bup\b(?= police| board| ssssc| tgt| pgt| home guard| anganwadi)|upsssc|uppsc|uppbpb|haryana|hssc|hprca|himachal|hpsc|punjab|pspcl|rajasthan|rsmssb|rpsc|madhya pradesh|mpesb|mppsc|chhattisgarh|cgssb|cgpsc|cgvyapam|jharkhand|jssc|jpsc|odisha|osssc|opsc|west bengal|wbssc|wbpsc|kolkata police|gujarat|gsssb|gpsc|goa|gssc|kerala|kpsc|karnataka|tamil nadu|tnpsc|tnusrb|telangana|tspsc|tgpsc|andhra|appsc|maharashtra(?! bank)|mpsc|uttarakhand|uksssc|ukpsc|delhi police|dsssb|j&k|jkssb|jammu|ladakh|puducherry|chandigarh|ranchi|patna|lucknow|jaipur|bhopal|indore|dehradun|shimla)\b/i;
const BANK_OF = /\bbank of maharashtra\b/i;
const otherState = (t) => !BANK_OF.test(t) && OTHER_STATE.test(String(t).replace(BANK_OF, ''));
const NOT_A_JOB = /holiday list|routine|scholarship|syllabus|exam pattern|time ?table|previous (year )?(question )?papers?|answer key|cut ?off|counselling|admission|merit scholarship|fellowship stipend|calendar/i;
const ADMIT = /admit card|call letter|hall ticket|e-?admit|exam city|exam date/i;
const RESULT = /\bresults?\b|merit list|select(?:ed|ion)? list|score ?card|final list|candidates list/i;
const kindOfTitle = (t) => ADMIT.test(t) ? 'admit' : RESULT.test(t) ? 'result' : 'job';
const BANKY = /\bbank\b|\bibps\b|\bsbi\b|\brbi\b|nabard|\bippb\b|\bexim\b|\bnhb\b|\bsidbi\b/i;
const PSUY = /\b(limited|ltd|corporation|refinery|oil india|ongc|iocl|bhel|ntpc|nhpc|powergrid|gail|bpcl|hpcl|coal india|apgcl|apdcl|aegcl|nrl|nlc|sail|hal|bel|aai|fci|ircon|rites|hurl|iffco|wamul|nhidcl)\b/i;
const PRIVATEY = /\b(academy|school|pvt|private|hospital|foundation|ngo|society|trust)\b/i;
const GOVY = /\b(govt|government|commission|board|directorate|department|ministry|district|deputy commissioner|police|court|university|council|authority|nhm|ssa|dee|dse|apsc|slprb|kaac|btc|panchayat|municipal|army|navy|air force|rifles|crpf|bsf|cisf|itbp|ssb|nit|iit|iim|aiims|icar|asrb|drdo|isro|nta|ssc|upsc|rrb|rrc|railway|kendriya vidyalaya|navodaya|sainik school|gaon pradhan|anganwadi|asha)\b/i;
function sectorOf(t) { return BANKY.test(t) ? 'bank' : GOVY.test(t) ? 'govt' : PSUY.test(t) ? 'psu' : PRIVATEY.test(t) ? 'private' : 'govt'; }
const ASSAMY = /\b(assam|guwahati|gauhati|dispur|apsc|slprb|kaac|btc|bodoland|dibrugarh|jorhat|tezpur|silchar|nagaon|tinsukia|golaghat|sivasagar|barpeta|kamrup|nalbari|dhubri|goalpara|kokrajhar|karimganj|hailakandi|cachar|lakhimpur|dhemaji|morigaon|darrang|sonitpur|biswanath|bongaigaon|chirang|baksa|udalguri|majuli|hojai|karbi|dima hasao|charaideo|tamulpur|bajali|south salmara|west karbi|numaligarh|digboi|duliajan|apgcl|apdcl|aegcl|wamul|seba|asseb|ahsec|dhs|nhm assam|adre)\b/i;

// Official = government / recruiting-body address. Aggregators, file hosts, social and app stores never are.
const GOVLIKE = ['.gov.in', '.nic.in', '.ac.in', '.res.in', '.edu.in', '.mil.in', '.bank.in', '.gov'];
const NEVER = /(^|\.)(assamcareer|freejobalert|sarkariresult|sarkariresults|sarkariexam|rojgarresult|sarkariresultportal|jagranjosh|adda247|testbook|indgovtjobs|freshersworld|naukri|google|goo|bit|tinyurl|t|telegram|whatsapp|wa|facebook|fb|instagram|youtube|youtu|x|twitter|linkedin|apple|play|blogger|blogspot|googleusercontent|drive|docs|dropbox|scribd|cbexams)\.(com|org|in|me|ly|be|org\.in|co\.in|net)$/i;
function hostOf(u) { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } }
const govLike = (u) => { const h = hostOf(u); return !!h && /^https?:/i.test(u) && !NEVER.test(h) && (isOfficialUrl(u) || GOVLIKE.some((s) => h.endsWith(s))); };
const isPdf = (u) => /\.pdf(?:$|[?#])/i.test(u);

/** Posts listed on an aggregator page: [{postUrl, title, listLastDate}] (newest first, as listed). */
function listPosts(html, agg, today) {
  const out = [], seen = new Set();
  for (const m of String(html).matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{2,600}?)<\/a>(?=([\s\S]{0,700}))/gi)) {
    let url; try { url = new URL(decode(m[1]), agg.list).toString().replace(/[?#].*$/, ''); } catch { continue; }
    if (!agg.post.test(url) || seen.has(url)) continue;
    const text = one(strip(m[2]));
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
    if (title.length < 12 || NOT_A_JOB.test(title) || otherState(title)) continue;
    seen.add(url);
    out.push({postUrl: url, title, listLastDate: listLastDate && listLastDate >= today ? listLastDate : ''});
  }
  return out.slice(0, 120);
}

/** One post page -> what it proves: title, last date, official PDF / website / apply links. */
function readPost(html, postUrl, today) {
  const h = String(html);
  const title = one(strip((h.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || h.match(/<title>([\s\S]*?)<\/title>/i) || [, ''])[1])).replace(/\s*[-|–]\s*(assam ?career|freejobalert|sarkari ?result).*$/i, '').slice(0, 180);
  const text = strip(h);
  // Last date to apply: the first "Last date ..." that is today or later (fee last date is the same or earlier).
  let lastDate = '';
  for (const m of text.matchAll(/(?:last|closing|end)\s*date[^0-9\n]{0,45}?((?:\d{1,2}[./-]\d{1,2}[./-]20\d{2})|(?:\d{1,2}(?:st|nd|rd|th)?[\s-]+[a-z]{3,9}[\s,.-]+20\d{2})|(?:[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+20\d{2}))/gi)) {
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
  return {title, lastDate, pdf: ownPdf, site, apply};
}

/** Decide live / waiting and the reasons, from what the post proved. */
function judge(p, kind, sector) {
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
function orgOf(title) {
  const t = String(title).split(/\s+(?:recruitment|online form|notification|vacancy|vacancies|admit card|result|exam|walk[- ]in|apprentice)\b|\s+[–—-]\s+/i)[0].trim();
  return t.length >= 2 && t.length <= 70 ? t : String(title).slice(0, 60);
}
;(async()=>{const host=location.hostname;const agg=AGGREGATORS.find(a=>a.host===host);const today='2026-12-19';const list=await (await fetch(agg.list)).text();const posts=listPosts(list,agg,today).filter(p=>!/^[A-Z][a-z]+ \d{1,2}, 20\d{2}$/.test(p.title)).slice(0,14);const res=[];for(const p of posts){try{const r=readPost(await (await fetch(p.postUrl)).text(),p.postUrl,today);const kind=kindOfTitle(r.title||p.title);const lastDate=r.lastDate||p.listLastDate;const j=judge({...r,lastDate},kind,sectorOf(r.title||p.title));res.push([ (r.title||p.title).slice(0,55), lastDate||'-', j.reasons.join(',')||'LIVE', (r.pdf||'').replace(/^https?:\/\//,'').slice(0,60), (r.site||'').replace(/^https?:\/\//,'').slice(0,40)].join(' | '));}catch(e){res.push('ERR '+p.postUrl+' '+e.message)}}return res.join('\n');})()
