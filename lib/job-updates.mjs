// V2.0.3 Job Updates (owner 2026-12-17): genuine Assam + All India job notices inside PhotoBG One Click.
// - Only official websites: https and an allow-listed government / recruiting-body domain.
// - The list is built once a day (10 pm IST) by a free scheduled job, scored (Trust Score), signed
//   with Ed25519 and served as one small file from a free CDN — never from the PhotoBG website (Railway).
// - PhotoBG verifies the signature before showing anything; expired jobs disappear by themselves.
import {createPublicKey, verify as edVerify, sign as edSign} from 'node:crypto';

export const JOBS_FORMAT = 'photobg-jobs-v1';
// Official domains. *.gov.in and *.nic.in are government; the rest are the recruiting bodies' own sites.
// V2.0.5 (owner 20-12, all India): banks (.bank.in), universities / institutes (.ac.in, .edu.in, .res.in),
// defence (.mil.in) and C-DAC exam sites are official too.
export const OFFICIAL_SUFFIXES = Object.freeze(['.gov.in', '.nic.in', '.bank.in', '.ac.in', '.edu.in', '.res.in', '.mil.in', '.cdac.in']);
export const OFFICIAL_HOSTS = Object.freeze([
  'ssc.gov.in', 'upsc.gov.in', 'ibps.in', 'sbi.co.in', 'bank.sbi', 'sbi.bank.in', 'rbi.org.in', 'joinindianarmy.nic.in', 'joinindiannavy.gov.in',
  'agnipathvayu.cdac.in', 'indiapostgdsonline.gov.in', 'rrbcdg.gov.in', 'rrbapply.gov.in', 'nta.ac.in', 'licindia.in',
  'slprbassam.in', 'sebaonline.org', 'apsc.nic.in', 'assam.gov.in', 'ahsec.assam.gov.in', 'ghconline.gov.in',
  'nhm.assam.gov.in', 'dhs.assam.gov.in', 'aai.aero', 'ongcindia.com', 'iocl.com', 'bhel.com', 'drdo.gov.in', 'isro.gov.in',
  // Banks, PSUs, universities and boards (their own websites only)
  'agvbank.co.in', 'nabard.org', 'oil-india.com', 'nrl.co.in', 'gauhati.ac.in', 'dibru.ac.in', 'ahsec.assam.gov.in',
  'ibpsreg.ibps.in', 'ibpsonline.ibps.in', 'recruitment.sbi.bank.in', 'nta.ac.in', 'opportunities.rbi.org.in', 'ntpc.co.in', 'powergrid.in', 'coalindia.in',
  // V2.0.5: central PSUs, railway recruitment cells, banks and boards seen in the all-India lists
  'iffco.in', 'centralbankofindia.co.in', 'nhb.org.in', 'nabfid.org', 'mazagondock.in', 'ircon.org', 'wapcos.co.in', 'grid-india.in',
  'hoclindia.com', 'gailonline.com', 'iifclprojects.in', 'ncrtc.in', 'nclcil.in', 'dfccil.com', 'nhpcindia.com', 'hurl.net.in',
  'rrcer.org', 'rrcpryj.org', 'rrcnr.org', 'rrcmas.in', 'rrcwr.com', 'rrcecr.gov.in', 'nfr.indianrailways.gov.in', 'keralacourts.in',
  'icar-iior.org.in', 'icar.org.in', 'bel-india.in', 'hal-india.co.in', 'sail.co.in', 'nmdc.co.in', 'becil.com', 'apgcl.org', 'aegcl.co.in',
  'apdcl.org', 'indianbank.in', 'pnbindia.in', 'bankofbaroda.in', 'canarabank.com', 'unionbankofindia.co.in', 'bankofindia.co.in',
  'idbibank.in', 'iob.in', 'ucobank.com', 'esic.gov.in', 'epfindia.gov.in', 'aiimsexams.ac.in', 'npcilcareers.co.in', 'cil.co.in',
  'bsnl.co.in', 'nlcindia.in', 'hpcl.co.in', 'bharatpetroleum.in', 'cochinshipyard.in', 'grse.in', 'mdlindia.in', 'beml.co.in',
]);
/** Indian states / UTs a notice can be marked with (from the notice itself). */
import {STATES} from './india-states.mjs';
export {STATES};
// What a notice is, and who gives it. Private-company notices never go live without the owner's Approve.
export const KINDS = Object.freeze(['job', 'admit', 'result']);
export const SECTORS = Object.freeze(['govt', 'bank', 'psu', 'private']);
export const SHOW_DAYS = 30;   // Admit Card / Result: shown for 30 days from the day it was first found
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isOfficialUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  return OFFICIAL_SUFFIXES.some((s) => host.endsWith(s)) || OFFICIAL_HOSTS.some((h) => host === h || host.endsWith('.' + h));
}

export function istToday(nowMs = Date.now()) { return new Date(nowMs + 5.5 * 3600e3).toISOString().slice(0, 10); }

/**
 * Trust Score. Official proof is required; then every independent source that shows the same title
 * and the same last date adds trust. high = live by itself, check = owner checks in Admin, reject = never shown.
 */
/**
 * Trust Score. The notice must be listed on the official website itself (official proof) and its link must
 * be on an official website; that alone is enough for government, bank and PSU notices (score 80 = live).
 * Every other site that shows the same notice adds trust; a site that shows a different last date stops
 * auto-live. Private-company notices always wait for the owner (level 'check').
 */
export function trustScore({officialUrl, officialHasTitle, sources = [], lastDate, sector = 'govt'}, nowMs = Date.now()) {
  if (!isOfficialUrl(officialUrl) || officialHasTitle !== true) return {score: 0, level: 'reject', reason: 'No official proof'};
  if (!DAY.test(String(lastDate || '')) || lastDate < istToday(nowMs)) return {score: 0, level: 'reject', reason: 'Last date missing or over'};
  const agree = new Set(sources.filter((s) => s && s.lastDate === lastDate).map((s) => s.host)).size;
  const differ = sources.some((s) => s && s.lastDate && s.lastDate !== lastDate);
  const score = Math.min(100, 80 + agree * 10 - (differ ? 40 : 0));
  const level = sector === 'private' ? 'check' : score >= 80 && !differ ? 'high' : 'check';
  return {score, level, reason: differ ? 'Other sites show a different last date' : sector === 'private' ? 'Private company: owner check' : agree ? 'Official website + ' + agree + ' more' : 'Official website'};
}

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
function cleanSpec(s) {
  if (!s || typeof s !== 'object') return undefined;
  const one = (x) => x && Number.isInteger(x.width) && Number.isInteger(x.height) && Number.isInteger(x.maxKB) &&
    x.width >= 50 && x.width <= 2000 && x.height >= 30 && x.height <= 2000 && x.maxKB > 0 && x.maxKB <= 2000
    ? {width: x.width, height: x.height, minKB: Number.isInteger(x.minKB) && x.minKB >= 0 ? x.minKB : 0, maxKB: x.maxKB} : undefined;
  const photo = one(s.photo), signature = one(s.signature);
  return photo || signature ? {...(photo ? {photo} : {}), ...(signature ? {signature} : {})} : undefined;
}

/** Only well-formed, official, not-expired jobs survive (used by PhotoBG and by the publisher). */
export function cleanJobs(list, nowMs = Date.now()) {
  const today = istToday(nowMs), seen = new Set(), out = [];
  for (const j of Array.isArray(list) ? list : []) {
    if (!j || typeof j !== 'object' || !isOfficialUrl(j.officialUrl) || !DAY.test(String(j.lastDate)) || j.lastDate < today) continue;
    const id = clean(j.id, 64);
    if (!/^[a-z0-9-]{4,64}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({id, title: clean(j.title, 160), org: clean(j.org, 100), region: j.region === 'assam' ? 'assam' : 'india',
      kind: KINDS.includes(j.kind) ? j.kind : 'job', sector: SECTORS.includes(j.sector) ? j.sector : 'govt',
      qualification: clean(j.qualification, 60), lastDate: j.lastDate, officialUrl: new URL(j.officialUrl).toString(),
      addedAt: DAY.test(String(j.addedAt)) ? j.addedAt : today, ...(STATES.includes(j.state) ? {state: j.state} : j.region === 'assam' ? {state: 'Assam'} : {}),
      ...(cleanSpec(j.photoSpec) ? {photoSpec: cleanSpec(j.photoSpec)} : {})});
  }
  // Newest first for Admit Card / Result; jobs closing soonest first.
  return out.filter((j) => j.title).sort((a, b) => a.kind !== b.kind ? KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) : a.kind === 'job' ? a.lastDate.localeCompare(b.lastDate) : b.addedAt.localeCompare(a.addedAt)).slice(0, 400);
}

const canonical = (doc) => JSON.stringify({format: doc.format, generatedAt: doc.generatedAt, jobs: doc.jobs});
/** Publisher side (scheduled job): sign the cleaned list. */
export function signJobs(jobs, privateKeyPem, nowMs = Date.now()) {
  const doc = {format: JOBS_FORMAT, generatedAt: new Date(nowMs).toISOString(), jobs: cleanJobs(jobs, nowMs)};
  return {...doc, signature: edSign(null, Buffer.from(canonical(doc)), privateKeyPem).toString('base64')};
}
/** Approved notices for the next PhotoBG version (separately signed; older PhotoBG ignores them). */
const canonicalMore = (doc) => JSON.stringify({format: doc.format, generatedAt: doc.generatedAt, more: doc.more});
export function signMore(signedDoc, more, privateKeyPem) {
  const doc = {...signedDoc, more};
  return {...doc, moreSignature: edSign(null, Buffer.from(canonicalMore(doc)), privateKeyPem).toString('base64')};
}
/** PhotoBG side: returns the jobs only if the owner's signature is valid. */
export function verifyJobs(doc, publicKeyPem, nowMs = Date.now()) {
  try {
    if (!doc || doc.format !== JOBS_FORMAT || typeof doc.signature !== 'string' || !Array.isArray(doc.jobs)) return null;
    const ok = edVerify(null, Buffer.from(canonical(doc)), createPublicKey(publicKeyPem), Buffer.from(doc.signature, 'base64'));
    if (!ok) return null;
    // V2.0.5: the separately signed 'more' list joins in (still only official, dated notices).
    let more = [];
    try {
      if (Array.isArray(doc.more) && typeof doc.moreSignature === 'string' &&
        edVerify(null, Buffer.from(canonicalMore(doc)), createPublicKey(publicKeyPem), Buffer.from(doc.moreSignature, 'base64'))) more = doc.more;
    } catch { more = []; }
    return {generatedAt: String(doc.generatedAt), jobs: cleanJobs([...doc.jobs, ...more], nowMs)};
  } catch { return null; }
}
