#!/usr/bin/env node
/**
 * SEO surface check — the front door must stay crawlable, canonical and honest.
 *
 * Two failures this exists to prevent, both of which were real before it was written:
 *
 *   1. CRAWLER FILES BEHIND THE GATE. `robots.txt` and `sitemap.xml` are new root files, and the
 *      static gate only serves files listed in `PUBLIC_FILES`. A `robots.txt` that answers 302/401
 *      is read by Google as "do not crawl this host" — the whole site disappears — and a sitemap it
 *      cannot fetch is never used. Leg S8 boots the server and asserts both files are served 200
 *      WITHOUT a session, exactly like liveness.
 *
 *   2. THE LANGUAGE GUESS ON A GERMAN PAGE. `core.js#initialLocale()` falls back to
 *      `navigator.languages`, and Googlebot reports `en-US`. Before the fix the landing page was
 *      therefore rendered — and indexed — as English with `<html lang="en">`, contradicting its
 *      German canonical URL and its German structured data. Leg S7 builds a real locale runtime with
 *      a browser that reports `en-US` and asserts `storedLocale()` still declines to guess, and it
 *      holds the companion rule that the read stays in `core.js` rather than in the public shell.
 *
 * The rest is metadata hygiene: one absolute canonical, complete Open Graph and Twitter cards whose
 * image files exist, a parseable JSON-LD graph whose FAQ answers are word-for-word the visible FAQ,
 * no rich-result types this product cannot back up, and a sitemap that lists exactly the canonical
 * URLs and nothing invented.
 *
 *   3. THE FREE WINDOW IS ONE VALUE, IN TWO PLACES. The landing page promises a date ("free until
 *      14 January 2027") while `compose.production.yaml` declares the one the runtime can read
 *      (`PILOT_FREE_UNTIL`, parsed by `server.js#readPilotFreeUntil()`). Two copies of a date is
 *      exactly how a promise goes stale: change one and the page keeps selling the old window. Leg
 *      S10 reads the date from the configuration and requires the page's FAQ — visible AND JSON-LD —
 *      to state that same date in German, and to state no other. It also proves the configured date
 *      is actually parseable, and rejects the whole check if the date is not a four-digit year, so an
 *      unvalidated value cannot make the leg vacuous. Nothing here enforces the window; enforcement
 *      is a separate slice.
 *
 *      The legs that read the page run against the MARKUP, which only tells the truth to a reader
 *      with JavaScript disabled — the shipped page replaces those leaves from the catalogue at boot.
 *      A date fixed in the markup but not in `public.pilot` would still be a stale promise for every
 *      real visitor, so S10 also holds the German hero kicker to the catalogue's own German value and
 *      requires both to carry the configured date. Keys whose whole value is copied into the copy,
 *      such as the FAQ answer, are read straight from the markup because the two must be identical.
 *
 *   4. THE LISTENING COPY AND THE EXAM PACKAGE. The front door told every visitor, in five languages,
 *      that listening "awaits suitable recordings" and was "not currently available in the pilot".
 *      That stopped being true when the HV recordings were built. Leg S11 reads the HV section out of
 *      `content/exams/telc-deutsch-b1/manifest.json` (each part `fixed_audio` with `mediaRequired:
 *      true`) and requires the copy to AGREE with it in either direction — no denial while the
 *      package ships the area, and no offer while it does not — and holds the markup tile to the
 *      catalogue's own German values, so the no-JavaScript page cannot keep a retired sentence.
 *
 *   5. THE GATE ANSWERED FOR FILES THAT DO NOT EXIST. The page surface is auth-gated, and the gate
 *      used to run BEFORE resolution: an unknown URL answered `302 -> /signin` for a navigation and
 *      `401` for a fetch (on a ready runtime; a no-database run answers 503 first, which is why S12
 *      runs offline and simply requires 404). A crawler reads both as "this exists, you just cannot
 *      have it", so a
 *      retired page, a typo'd link or a stale backlink could never drop out of the index, and
 *      `/nope.html` was indistinguishable from the app shell. Leg S12 requires a missing URL to
 *      answer 404 in both modes, while S9 keeps proving the app surface itself is still gated.
 *
 *   6. THE SNIPPET WAS WRITTEN BY HAND, AT ANY LENGTH. Title and description are the two strings a
 *      search result shows, and nothing measured them: the redesigned landing page arrived at a
 *      344-character description and a 73-character title, both truncated in results. Leg S13 holds
 *      every public page — and every locale, because site.js rewrites both from the catalogue — to
 *      15–70 characters of title and 25–160 of description. The description bound is recorded in the
 *      SEO-META-20261021 slice; the title ceiling is this check's own choice.
 *
 *   7. THE "AVAILABLE" CARD COULD LIE. Only `ENABLED_EXAM_IDS` decides which exams an account can
 *      select, and the landing page names them independently. Leg S14 requires the card marked
 *      `Jetzt verfügbar` to list exactly the enabled ids, so enabling an exam or marking a card
 *      available for one no account can choose both fail the check.
 *
 * Offline: no database, no provider call, no network. The child server is killed in `finally`.
 *
 * Usage: node tools/seo-check.mjs
 */

import { spawn } from 'node:child_process';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { jpegDimensions } from './redesign-image-dimensions.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.SEOCHECK_PORT || 4399);
const BASE = `http://127.0.0.1:${PORT}`;
const APEX = 'https://hatoove.com';
const READY_DEADLINE_MS = 20000;

const results = [];
function record(id, title, outcome, detail) {
  results.push({ id, outcome });
  console.log(`${outcome.padEnd(4)} ${id.padEnd(4)} ${title}`);
  if (detail) console.log(`     ${detail}`);
}
const pass = (id, t, d) => record(id, t, 'PASS', d);
const fail = (id, t, d) => record(id, t, 'FAIL', d);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Strip markup, decode the few entities these pages use, and normalise spacing around punctuation. */
function plain(html) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
}

async function exists(relPath) {
  try {
    const info = await stat(path.join(PUBLIC, relPath));
    return info.isFile();
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- static surface

const html = await readFile(path.join(PUBLIC, 'index.html'), 'utf8');
const robots = await readFile(path.join(PUBLIC, 'robots.txt'), 'utf8').catch(() => null);
const sitemap = await readFile(path.join(PUBLIC, 'sitemap.xml'), 'utf8').catch(() => null);
const siteJs = await readFile(path.join(PUBLIC, 'site.js'), 'utf8');
const serverJs = await readFile(path.join(ROOT, 'server.js'), 'utf8');

console.log(`\n=== SEO surface check ===\n`);

/* S1 — robots.txt exists and lets crawlers reach the page and everything it renders with. */
{
  if (!robots) {
    fail('S1', 'robots.txt exists and allows the front door', 'public/robots.txt is missing');
  } else {
    const lines = robots.split('\n').map((line) => line.trim());
    const disallows = lines.filter((line) => /^disallow:/i.test(line)).map((line) => line.replace(/^disallow:\s*/i, ''));
    const blocksEverything = disallows.some((value) => value === '/');
    const blocksRendering = disallows.some((value) => /^\/(assets|site\.(css|js)|index\.html)/i.test(value));
    const sitemapLine = lines.find((line) => /^sitemap:/i.test(line)) || '';
    if (blocksEverything) fail('S1', 'robots.txt exists and allows the front door', 'a `Disallow: /` line blocks the whole site');
    else if (blocksRendering) fail('S1', 'robots.txt exists and allows the front door', `a disallow rule blocks rendering assets: ${disallows.join(', ')}`);
    else if (sitemapLine !== `Sitemap: ${APEX}/sitemap.xml`) fail('S1', 'robots.txt exists and allows the front door', `expected \`Sitemap: ${APEX}/sitemap.xml\`, found \`${sitemapLine || '(none)'}\``);
    else pass('S1', 'robots.txt exists and allows the front door', `disallows only: ${disallows.join(', ') || '(none)'}`);
  }
}

/* S2 — the sitemap lists exactly the canonical URLs, on the apex, over https. */
{
  if (!sitemap) {
    fail('S2', 'sitemap.xml lists exactly the canonical URLs', 'public/sitemap.xml is missing');
  } else {
    const locs = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1].trim());
    const expected = [`${APEX}/`, `${APEX}/telc-deutsch-b1`, `${APEX}/dtz-a2-b1`, `${APEX}/goethe-zertifikat-b1`, `${APEX}/telc-deutsch-b2`, `${APEX}/goethe-zertifikat-b2`, `${APEX}/impressum`, `${APEX}/datenschutz`];
    const malformed = locs.filter((loc) => !loc.startsWith(`${APEX}/`) || loc !== loc.trim());
    if (!locs.length) fail('S2', 'sitemap.xml lists exactly the canonical URLs', 'no <loc> entries found');
    else if (malformed.length) fail('S2', 'sitemap.xml lists exactly the canonical URLs', `not absolute https apex URLs: ${malformed.join(', ')}`);
    else if (locs.length !== expected.length || locs.some((loc) => !expected.includes(loc))) {
      fail('S2', 'sitemap.xml lists exactly the canonical URLs', `sitemap has [${locs.join(', ')}], canonical set is [${expected.join(', ')}]`);
    } else pass('S2', 'sitemap.xml lists exactly the canonical URLs', locs.join(', '));
  }
}

/* S3 — exactly one canonical, absolute, on the apex, and it is the page itself. */
{
  const canonicals = [...html.matchAll(/<link[^>]+rel=["']canonical["'][^>]*>/gi)].map((match) => (match[0].match(/href=["']([^"']+)["']/i) || [])[1]);
  if (canonicals.length !== 1) fail('S3', 'exactly one absolute canonical', `found ${canonicals.length} canonical links`);
  else if (canonicals[0] !== `${APEX}/`) fail('S3', 'exactly one absolute canonical', `canonical is \`${canonicals[0]}\`, expected \`${APEX}/\``);
  else pass('S3', 'exactly one absolute canonical', canonicals[0]);
}

/* S4 — Open Graph and Twitter cards are complete, and the image they promise really exists. */
{
  const meta = (attr, key) => {
    const found = [...html.matchAll(new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]*>`, 'gi'))][0];
    return found ? (found[0].match(/content=["']([^"']*)["']/i) || [])[1] : undefined;
  };
  const required = [
    ['property', 'og:type'], ['property', 'og:site_name'], ['property', 'og:locale'], ['property', 'og:url'],
    ['property', 'og:title'], ['property', 'og:description'], ['property', 'og:image'],
    ['property', 'og:image:width'], ['property', 'og:image:height'], ['property', 'og:image:alt'],
    ['name', 'twitter:card'], ['name', 'twitter:title'], ['name', 'twitter:description'], ['name', 'twitter:image'],
  ];
  const missing = required.filter(([attr, key]) => !meta(attr, key)).map(([, key]) => key);
  const ogImage = meta('property', 'og:image') || '';
  const twitterImage = meta('name', 'twitter:image') || '';
  const localImage = (url) => (url.startsWith(`${APEX}/`) ? url.slice(APEX.length + 1) : null);
  if (missing.length) fail('S4', 'Open Graph and Twitter cards are complete', `missing: ${missing.join(', ')}`);
  else if (!ogImage.startsWith('https://')) fail('S4', 'Open Graph and Twitter cards are complete', `og:image is not absolute: ${ogImage}`);
  else if (ogImage !== twitterImage) fail('S4', 'Open Graph and Twitter cards are complete', `og:image (${ogImage}) and twitter:image (${twitterImage}) differ`);
  else if (!(await exists(localImage(ogImage) || ''))) fail('S4', 'Open Graph and Twitter cards are complete', `og:image file does not exist in public/: ${ogImage}`);
  else {
    // The declared dimensions are checked against the actual image header: a wrong size here is what
    // makes a social card render cropped or letterboxed, and it is invisible in the markup alone.
    const w = Number(meta('property', 'og:image:width'));
    const h = Number(meta('property', 'og:image:height'));
    const bytes = await readFile(path.join(PUBLIC, localImage(ogImage)));
    const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const jpeg = png ? null : jpegDimensions(bytes);
    const actualW = png ? bytes.readUInt32BE(16) : jpeg?.width;
    const actualH = png ? bytes.readUInt32BE(20) : jpeg?.height;
    if ((!png && !jpeg) || actualW !== w || actualH !== h) fail('S4', 'Open Graph and Twitter cards are complete', `${ogImage} is ${actualW}x${actualH} but the markup declares ${w}x${h}`);
    else pass('S4', 'Open Graph and Twitter cards are complete', `${ogImage} ${actualW}x${actualH}, card=${meta('name', 'twitter:card')}`);
  }
}

/* S13 — THE SNIPPET FITS. Title and description are the two strings a search result shows; an
 * over-long description is truncated and a short one wastes the result. The 25–160 character
 * description bound is recorded in the SEO-META-20261021 slice; the 70-character title ceiling is
 * this leg's own, stated here rather than claimed from a record. This exists because hand-written
 * metadata kept drifting past both bounds with nothing measuring it: the redesigned landing page
 * arrived at 344 characters and a 73-character title.
 *
 * The page list is DERIVED from the tree (any public/*.html carrying a canonical), because a
 * hardcoded pair would silently miss the next page — the drafted DTZ overview already has a
 * canonical and was not in the list. The catalogue is checked too: site.js writes title and
 * description from public-messages.js per locale, so the static markup matching German is not
 * enough; every locale has to fit, and the German catalogue value has to be the static one.
 */
{
  const decode = (value) => value
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const problems = [];
  const pages = [];
  for (const entry of await readdir(PUBLIC, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
    const source = await readFile(path.join(PUBLIC, entry.name), 'utf8').catch(() => null);
    if (source === null) continue;
    if (!/<link[^>]+rel=["']canonical["']/i.test(source)) continue;
    const title = decode(((source.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').trim());
    const desc = decode(((source.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i) || [])[1] || '').trim());
    pages.push({ name: entry.name, title, desc });
    if (title.length < 15 || title.length > 70) problems.push(`${entry.name}: title ${title.length} chars, expected 15–70`);
    if (desc.length < 25 || desc.length > 160) problems.push(`${entry.name}: description ${desc.length} chars, expected 25–160`);
  }
  if (!pages.length) problems.push('no public page with a canonical was found');
  const catalogue = await import(pathToFileURL(path.join(PUBLIC, 'assets', 'i18n', 'public-messages.js')).href)
    .then((module) => module.publicMessages).catch(() => null);
  if (catalogue === null) problems.push('public/assets/i18n/public-messages.js did not load');
  else {
    for (const [locale, values] of Object.entries(catalogue)) {
      if (values.title.length < 15 || values.title.length > 70) problems.push(`${locale}.title ${values.title.length} chars, expected 15–70`);
      if (values.description.length < 25 || values.description.length > 160) problems.push(`${locale}.description ${values.description.length} chars, expected 25–160`);
    }
    const index = pages.find((page) => page.name === 'index.html');
    if (!index) problems.push('index.html is missing, so the catalogue cannot be compared to it');
    else {
      if (index.title !== catalogue.de.title) problems.push(`index.html title "${index.title}" is not the catalogue's German value`);
      if (index.desc !== catalogue.de.description) problems.push('index.html description is not the catalogue German value');
    }
  }
  if (problems.length) fail('S13', 'title and description fit a search result', problems.join(' | '));
  else pass('S13', 'title and description fit a search result', `${pages.length} page(s) and ${Object.keys(catalogue || {}).length} locale(s) within 15–70 / 25–160 characters`);
}

/* S14 — THE "AVAILABLE" CARD AND THE ENABLED CATALOGUE AGREE.
 *
 * The card marked "Jetzt verfügbar" is a product claim: it says an account can select those exams.
 * `ENABLED_EXAM_IDS` (server/preparation-contract.mjs) is the only source of truth for that, and the
 * two live in separate files with nothing connecting them — enable an exam and the page keeps saying
 * the old thing, or mark a card available for an exam no account can choose. This leg maps the
 * available card's list items to exam ids and requires the set to equal the enabled ids.
 */
{
  const { ENABLED_EXAM_IDS } = await import(pathToFileURL(path.join(ROOT, 'server', 'preparation-contract.mjs')).href);
  const KEY_TO_EXAM = Object.freeze({
    'public.examTelcDeB1': 'telc-deutsch-b1',
    'public.examTelcDeB2': 'telc-deutsch-b2',
    'public.examDtz': 'dtz-a2-b1',
    'public.examGoetheDeB1': 'goethe-zertifikat-b1',
    'public.examGoetheDeB2': 'goethe-zertifikat-b2',
    'public.examTelcEnB1': 'telc-english-b1',
    'public.examTelcEnB2': 'telc-english-b2',
    'public.examCambridgeB1': 'cambridge-b1',
    'public.examCambridgeB2': 'cambridge-b2',
    'public.examToefl': 'toefl-ibt',
    'public.examIeltsAcademic': 'ielts-academic',
    'public.examIeltsGeneral': 'ielts-general',
  });
  const problems = [];
  const cards = html.split('<article class="track-card">').slice(1);
  const available = cards.filter((card) => card.includes('public.availableNow'));
  if (available.length !== 1) problems.push(`${available.length} cards carry the available marker, expected exactly 1`);
  else {
    const list = available[0].slice(available[0].indexOf('<ul class="track-exams">'));
    const keys = [...list.matchAll(/data-i18n="(public\.exam[A-Za-z0-9]+)"/g)].map((match) => match[1]);
    const unknown = keys.filter((key) => !KEY_TO_EXAM[key]);
    if (unknown.length) problems.push(`no exam id mapped for ${unknown.join(', ')}`);
    const mapped = keys.filter((key) => KEY_TO_EXAM[key]).map((key) => KEY_TO_EXAM[key]).sort();
    const enabled = [...ENABLED_EXAM_IDS].sort();
    if (mapped.join(',') !== enabled.join(',')) problems.push(`the available card lists [${mapped.join(', ')}], the enabled catalogue is [${enabled.join(', ')}]`);
  }
  if (problems.length) fail('S14', 'the available card matches the enabled exam catalogue', problems.join(' | '));
  else pass('S14', 'the available card matches the enabled exam catalogue', `${ENABLED_EXAM_IDS.join(', ')} — and nothing else`);
}

/* S5 — the JSON-LD graph parses, and its FAQ is word-for-word the visible FAQ.
 *
 * The parsed pair lists are computed ONCE, here, because leg S10 reads the same visible FAQ and the
 * same JSON-LD answer. Two independent extractions would be two chances to disagree with each other
 * rather than with the page. */
const visibleFaq = [...html.matchAll(/<details>([\s\S]*?)<\/details>/gi)].map((match) => {
  const block = match[1];
  const summary = (block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i) || [])[1] || '';
  return { name: plain(summary), text: plain(block.replace(/<summary[^>]*>[\s\S]*?<\/summary>/i, '')) };
});
let jsonLdGraph = null;
let jsonLdError = null;
try {
  jsonLdGraph = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => JSON.parse(match[1]))
    .flatMap((doc) => (Array.isArray(doc['@graph']) ? doc['@graph'] : [doc]));
} catch (error) {
  jsonLdError = error.message;
  jsonLdGraph = null;
}
{
  if (jsonLdError) fail('S5', 'JSON-LD FAQ matches the visible FAQ', `invalid JSON: ${jsonLdError}`);
  else if (!jsonLdGraph.length) fail('S5', 'JSON-LD FAQ matches the visible FAQ', 'no application/ld+json block found');
  else {
    const graph = jsonLdGraph;
    const faq = graph.find((node) => node['@type'] === 'FAQPage');
    if (!faq) fail('S5', 'JSON-LD FAQ matches the visible FAQ', 'no FAQPage node');
    else {
      const entries = Array.isArray(faq.mainEntity) ? faq.mainEntity : [];
      if (!visibleFaq.length) fail('S5', 'JSON-LD FAQ matches the visible FAQ', 'the page has no <details> FAQ to match');
      else if (entries.length !== visibleFaq.length) fail('S5', 'JSON-LD FAQ matches the visible FAQ', `JSON-LD has ${entries.length} questions, the page shows ${visibleFaq.length}`);
      else {
        const mismatched = visibleFaq
          .map((visible, index) => {
            const entry = entries[index] || {};
            const name = entry.name; const text = entry.acceptedAnswer && entry.acceptedAnswer.text;
            return name === visible.name && text === visible.text ? null : `#${index + 1} ${name === visible.name ? '' : `question differs: "${name}" vs "${visible.name}"`}${text === visible.text ? '' : ` answer differs: "${String(text).slice(0, 60)}…" vs "${visible.text.slice(0, 60)}…"`}`.trim();
          })
          .filter(Boolean);
        if (mismatched.length) fail('S5', 'JSON-LD FAQ matches the visible FAQ', mismatched.join(' | '));
        else {
          const types = graph.map((node) => node['@type']).filter(Boolean);
          if (!types.includes('WebSite') || !types.includes('Organization')) fail('S5', 'JSON-LD FAQ matches the visible FAQ', `graph lacks WebSite/Organization: ${types.join(', ')}`);
          else pass('S5', 'JSON-LD FAQ matches the visible FAQ', `${entries.length} entries word-for-word; graph: ${types.join(', ')}`);
        }
      }
    }
  }
}

/* S6 — no rich-result type this product cannot substantiate (no course, ratings, reviews or prices). */
{
  const forbidden = ['"Course"', '"AggregateRating"', '"Review"', '"offers"', '"price"', '"EducationalOccupationalProgram"'];
  const found = forbidden.filter((token) => html.includes(token));
  if (found.length) fail('S6', 'no unsupportable rich-result types', `found: ${found.join(', ')}`);
  else pass('S6', 'no unsupportable rich-result types', 'no Course, ratings, reviews, offers or prices');
}

/* S7 — the front door starts in German even for a visitor whose browser says otherwise.
 *
 * The rule lives in core.js: `storedLocale()` returns the visitor's OWN stored choice or null and
 * never guesses. This leg builds a REAL locale runtime whose browser reports `en-US` and whose
 * storage it controls, so the property is tested against the shipped code rather than a copy. It also
 * holds the companion house rule that the public shell never touches storage itself — the read
 * belongs to the runtime, and `tools/public-locale-check.mjs` fails a shell that does its own. */
{
  const core = await import(pathToFileURL(path.join(PUBLIC, 'assets', 'i18n', 'core.js')).href);
  // Comments in `site.js` NAME `initialLocale()` while explaining why it is not used, so the source
  // tests below run against the code with comments removed.
  const code = siteJs.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  const problems = [];
  if (typeof core.storedLocale !== 'function') problems.push('core.js does not export storedLocale()');
  if (/\blocalStorage\b/.test(code)) problems.push('public/site.js reaches storage itself instead of core.js storedLocale()');
  if (/initialLocale\s*\(/.test(code)) problems.push('public/site.js calls initialLocale(), which falls back to navigator.languages');
  // BOTH call sites, not merely one: the boot and the bfcache `pageshow` restore. Accepting a single
  // occurrence left the handler free to drift — changing it to `setLocale('de')` kept this leg green —
  // and that drift would silently drop a returning visitor's stored choice on every back-navigation.
  const bootCalls = code.match(/setLocale\(storedLocale\(\)\s*\?\?\s*'de'\)/g) || [];
  if (bootCalls.length !== 2) problems.push(`public/site.js has ${bootCalls.length} \`setLocale(storedLocale() ?? 'de')\` call(s); the boot and the bfcache restore must both use it`);
  if (core.LOCALES.join('|') !== 'de|en|uk|ar|tr') problems.push(`core.js LOCALES is "${core.LOCALES.join('|')}"`);

  if (problems.length) fail('S7', 'the landing page starts in German, not in the crawler language', problems.join(' | '));
  else {
    const runtimeFor = (getItem) => core.createLocaleRuntime({
      readStorage: () => ({ getItem }),
      readNavigator: () => ({ languages: ['en-US'] }),
      readDocument: () => null,
    }).storedLocale();
    const cases = [
      ['nothing stored (browser claims en-US)', () => null, null],
      ['stored German', () => 'de', 'de'],
      ['stored Ukrainian', () => 'uk', 'uk'],
      ['stored junk', () => 'klingon', null],
      ['storage denied', () => { throw new Error('denied'); }, null],
    ];
    const wrong = cases
      .filter(([, getItem, expected]) => runtimeFor(getItem) !== expected)
      .map(([label, getItem, expected]) => `${label}: got ${runtimeFor(getItem)}, expected ${expected}`);
    if (wrong.length) fail('S7', 'the landing page starts in German, not in the crawler language', wrong.join(' | '));
    else pass('S7', 'the landing page starts in German, not in the crawler language', `${cases.length} runtime cases with a browser reporting en-US; storage stays in core.js`);
  }
}

/* S10 — THE PILOT WINDOW DOES NOT DRIFT. The date is configured once
 * (`compose.production.yaml`: `PILOT_FREE_UNTIL`, the same value `server.js#readPilotFreeUntil()`
 * parses) and stated in the copy. Two copies of one commitment, in the two files a change is most
 * likely to touch separately: editing the copy alone leaves the page selling a window the runtime
 * does not agree with, and editing the configuration alone leaves the page stale. This leg fails on
 * either, and on a page that states a second, different date.
 *
 * It reads the CONFIGURATION as the source of truth rather than a third opinion: the assertion is
 * "the page states the configured date", so no run of this check can go green by the copy and the
 * checker agreeing while the deployment says something else.
 *
 * What it does NOT do: enforce anything. No route, entitlement or payment decision reads the date in
 * this slice; this is a copy/configuration agreement, not a gate on a learner.
 */
{
  const compose = await readFile(path.join(ROOT, 'compose.production.yaml'), 'utf8').catch(() => null);
  const declared = compose === null
    ? null
    : (compose.match(/^\s*(?:PILOT_FREE_UNTIL):\s*"?([^"#\r\n]*)"?\s*$/m) || [])[1]?.trim() ?? null;
  const shape = declared === null ? null : /^(\d{4})-(\d{2})-(\d{2})$/.exec(declared);
  const asDate = shape ? new Date(`${declared}T00:00:00.000Z`) : null;

  if (compose === null) {
    fail('S10', 'the landing page states the configured pilot free-until date', 'compose.production.yaml is missing');
  } else if (!shape) {
    fail('S10', 'the landing page states the configured pilot free-until date', `compose.production.yaml declares PILOT_FREE_UNTIL as "${declared ?? '(absent)'}"; expected an ISO YYYY-MM-DD date`);
  } else if (asDate.toISOString().slice(0, 10) !== declared) {
    fail('S10', 'the landing page states the configured pilot free-until date', `PILOT_FREE_UNTIL "${declared}" is not a real calendar day`);
  } else {
    // The date as the German page writes it — day before month, with the German month name. Derived
    // from the configured value, never typed here: S10 using its own literal would make the leg
    // unfailable and therefore decoration.
    const german = Object.fromEntries(new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      .formatToParts(asDate)
      .map((part) => [part.type, part.value]));
    const expected = `${german.day}. ${german.month} ${german.year}`;

    // A date in the day-month-year form the German copy uses, anchored so a longer year or a second
    // day digit cannot satisfy it by prefix. Matches inside a longer number are excluded.
    const dateInCopy = new RegExp(`(?<![\\d.])\\d{1,2}\\.\\s*[A-ZÄÖÜ][a-zäöüß]+\\s+\\d{4}(?![\\d.])`, 'g');
    const datesIn = (text) => [...String(text).matchAll(dateInCopy)].map((match) => match[0]);

    const freeFaq = visibleFaq.find((entry) => entry.name === 'Ist der Pilot kostenlos?');
    const ldFaq = jsonLdGraph === null ? null : jsonLdGraph.find((node) => node['@type'] === 'FAQPage');
    const ldFree = ldFaq && Array.isArray(ldFaq.mainEntity)
      ? ldFaq.mainEntity.find((entry) => entry.name === 'Ist der Pilot kostenlos?')
      : null;
    const ldText = ldFree && ldFree.acceptedAnswer && typeof ldFree.acceptedAnswer.text === 'string' ? ldFree.acceptedAnswer.text : null;

    // Both spellings are legitimate German for the same window; both are accepted, and nothing else.
    const statedCorrectly = (text) => typeof text === 'string'
      && (text.includes(expected) || text.includes(`bis zum ${expected}`));
    const correctForms = [expected, `bis zum ${expected}`];
    const wrongDates = [...new Set([...datesIn(freeFaq ? freeFaq.text : ''), ...datesIn(ldText ?? '')]
      .filter((date) => !correctForms.some((form) => form.includes(date))))];

    const problems = [];
    if (!freeFaq) problems.push('the visible FAQ has no "Ist der Pilot kostenlos?" entry');
    else if (!statedCorrectly(freeFaq.text)) problems.push(`the visible FAQ does not state ${expected}: "${datesIn(freeFaq.text).join(', ') || 'no date found'}"`);
    if (ldFaq === null) problems.push('the JSON-LD graph has no FAQPage node to read the answer from'); // S5 reports the parse failure
    else if (ldFree === null) problems.push('the JSON-LD FAQ has no "Ist der Pilot kostenlos?" entry');
    else if (ldText === null) problems.push('the JSON-LD "Ist der Pilot kostenlos?" entry has no answer text');
    else if (!statedCorrectly(ldText)) problems.push(`the JSON-LD FAQ does not state ${expected}: "${datesIn(ldText).join(', ') || 'no date found'}"`);
    if (wrongDates.length) problems.push(`the free FAQ states a different date: ${wrongDates.join(', ')}`);

    /*
     * The catalogue's German hero kicker is what a real visitor sees; the markup value is the
     * no-JavaScript fallback. Requiring the markup to equal the catalogue closes the gap this leg
     * would otherwise leave open: the copy's date corrected in `index.html` while the shipped
     * catalogue — the text `site.js` actually writes into the page — still states the old one.
     */
    const catalogue = await readFile(path.join(PUBLIC, 'assets', 'i18n', 'public-messages.js'), 'utf8').catch(() => null);
    const catalogueKicker = catalogue === null ? null : (catalogue.match(/^\s*pilot:\s*\[\s*'([^']*)'/m) || [])[1];
    const markupKicker = ((html.match(/<p class="kicker" data-i18n="public\.pilot">([\s\S]*?)<\/p>/) || [])[1] || '').trim();
    if (catalogueKicker === null) problems.push('public/assets/i18n/public-messages.js is missing or has no German `pilot` kicker');
    else if (markupKicker !== catalogueKicker) problems.push(`the markup kicker "${markupKicker}" is not the shipped catalogue's German value "${catalogueKicker}"`);
    else if (!statedCorrectly(catalogueKicker)) problems.push(`the shipped German kicker does not state ${expected}: "${catalogueKicker}"`);

    if (problems.length) fail('S10', 'the landing page states the configured pilot free-until date', problems.join(' | '));
    else pass('S10', 'the landing page states the configured pilot free-until date', `PILOT_FREE_UNTIL ${declared} = "${expected}" in the visible FAQ, the JSON-LD answer and the shipped catalogue kicker`);
  }
}

/* S11 — THE LISTENING COPY AND THE EXAM PACKAGE AGREE, IN BOTH DIRECTIONS.
 *
 * The landing page used to say, in all five languages, that listening "awaits suitable recordings"
 * and "is not currently available in the pilot". That was true while the pilot had no fixed
 * recordings. The exam package declares the HV section and every one of its parts is `fixed_audio`
 * with `mediaRequired: true`, so the sentence describes the product wrongly now — and no other leg
 * reads this copy, which is exactly how it would have shipped stale.
 *
 * The assertion is AGREEMENT rather than a fixed string, so it keeps working when the package moves:
 * a page that keeps selling an area the package does not ship is a broken promise in one direction,
 * and a page that advertises listening a package without HV does not ship is the same promise
 * broken in the other. The audio bytes are a separate slice (media rows + a private media root, not
 * files in this repository); this leg holds the copy to the package shape that does live here.
 */
{
  const blueprintPath = path.join(ROOT, 'content', 'exams', 'telc-deutsch-b1', 'manifest.json');
  const cataloguePath = path.join(PUBLIC, 'assets', 'i18n', 'public-messages.js');
  const blueprintSource = await readFile(blueprintPath, 'utf8').catch(() => null);
  const catalogue = await readFile(cataloguePath, 'utf8').catch(() => null);

  // The German value of a catalogue row, read from source (the module is not imported here: S10's
  // rule is that copied copy is read from the file a visitor actually receives).
  const german = (key) => {
    if (catalogue === null) return null;
    const row = catalogue.match(new RegExp(`^\\s*${key}:\\s*\\[\\s*'([^']*)'`, 'm'));
    return row === null ? null : row[1];
  };

  const problems = [];
  if (catalogue === null) problems.push('public/assets/i18n/public-messages.js is missing, so the shipped copy cannot be read');

  let hv = null;
  if (blueprintSource === null) problems.push('content/exams/telc-deutsch-b1/manifest.json is missing, so the exam package cannot be read');
  else {
    try {
      const blueprint = JSON.parse(blueprintSource).blueprint;
      const sections = blueprint && Array.isArray(blueprint.sections) ? blueprint.sections : [];
      hv = sections.find((section) => section && section.id === 'HV') || null;
    } catch (error) {
      problems.push(`content/exams/telc-deutsch-b1/manifest.json is not valid JSON: ${error.message}`);
    }
  }
  const fixedAudioParts = hv && Array.isArray(hv.parts)
    ? hv.parts.filter((part) => part && part.interaction === 'fixed_audio' && part.mediaRequired === true)
    : [];
  const shipsFixedAudio = fixedAudioParts.length > 0;

  const description = german('listeningDescription');
  const pack = german('listeningPack');
  const unavailable = german('faqUnavailableAnswer');

  // The sentences this leg exists to retire. Each one tells the visitor the area does not exist.
  const denials = [
    /wartet noch auf passende Aufnahmen/i,
    /Hörübungen sind im Pilot derzeit nicht verfügbar/i,
    /warten auf Aufnahmen/i,
    /awaits suitable recordings/i,
    /Listening practice is not currently available/i,
  ];
  // The copy offers listening when the German description names the fixed recordings and the tile's
  // chip names where they live. Both, because either alone is ambiguous wording rather than an offer.
  const offersListening = typeof description === 'string' && /Aufnahmen/.test(description)
    && typeof pack === 'string' && /Prüfungspass/i.test(pack);

  if (!problems.length) {
    if (shipsFixedAudio) {
      if (!offersListening) {
        problems.push(`manifest.json ships ${fixedAudioParts.length} HV fixed_audio part(s), but the German copy does not offer listening ("${description ?? '(missing)'}" / "${pack ?? '(missing)'}")`);
      }
      const denied = denials.filter((pattern) => pattern.test(String(description)) || pattern.test(String(unavailable)));
      if (denied.length) problems.push(`manifest.json ships ${fixedAudioParts.length} HV fixed_audio part(s), but the copy still denies the recordings exist: ${denied.map((pattern) => pattern.source).join(', ')}`);

      // The markup is the no-JavaScript page, and the catalogue is what every other visitor reads:
      // both are load-bearing, so the tile is held to the catalogue's own German values.
      const tile = (html.match(/<p data-i18n="public\.listeningDescription">([\s\S]*?)<\/p>/) || [])[1];
      const chip = (html.match(/<span class="chip" data-i18n="public\.listeningPack">([\s\S]*?)<\/span>/) || [])[1];
      if (tile === undefined) problems.push('public/index.html has no listening tile to read');
      else if (denials.some((pattern) => pattern.test(tile))) problems.push(`the listening tile still denies the recordings exist: "${plain(tile).slice(0, 90)}"`);
      else if (plain(tile) !== description) problems.push(`the listening tile "${plain(tile).slice(0, 90)}" is not the shipped catalogue's German value`);
      if (chip === undefined) problems.push('the listening tile carries no "public.listeningPack" chip');
      else if (plain(chip) !== pack) problems.push(`the listening pack chip "${plain(chip)}" is not the shipped catalogue's German value "${pack}"`);
    } else if (offersListening) {
      problems.push('the German copy offers listening, but the exam blueprint declares no HV fixed_audio part with mediaRequired: true');
    }
  }

  if (problems.length) fail('S11', 'the landing page agrees with the exam package about listening', problems.join(' | '));
  else if (shipsFixedAudio) pass('S11', 'the landing page agrees with the exam package about listening', `manifest.json ships ${fixedAudioParts.length} HV fixed_audio part(s); the copy offers listening in the exam pass and states no denial`);
  else pass('S11', 'the landing page agrees with the exam package about listening', 'the exam package ships no HV fixed_audio part and the copy does not offer listening');
}

// ---------------------------------------------------------------- served surface

/** A GET that never follows redirects, so the gate's own answer is observable. */
async function probe(pathname, { accept = null } = {}) {
  const headers = {};
  if (accept) headers.accept = accept;
  const res = await fetch(`${BASE}${pathname}`, { headers, redirect: 'manual' });
  const body = await res.text();
  return { status: res.status, location: res.headers.get('location'), type: res.headers.get('content-type'), robots: res.headers.get('x-robots-tag'), body };
}

const child = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: {
    ...process.env,
    B1PREP_SAAS: '1',
    B1PREP_ACCOUNTS: '1',
    B1PREP_PORT: String(PORT),
    B1PREP_PUBLIC_ORIGIN: BASE,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
child.stdout.on('data', (d) => { log += d; });
child.stderr.on('data', (d) => { log += d; });
const NAVIGATION = 'text/html,application/xhtml+xml';

try {
  const deadline = Date.now() + READY_DEADLINE_MS;
  let alive = false;
  while (Date.now() < deadline && !alive) {
    alive = await probe('/api/health').then((r) => r.status === 200).catch(() => false);
    if (!alive) await sleep(250);
  }

  if (!alive) {
    fail('S8', 'crawler files are public without a session', `server did not become live on ${BASE}; log tail: ${log.slice(-300)}`);
  } else {
    const robotsProbe = await probe('/robots.txt');
    const sitemapProbe = await probe('/sitemap.xml');
    const indexNowKey = '16a91221eb78411198dbd6254bf9e653';
    const indexNowProbe = await probe(`/${indexNowKey}.txt`);
    const indexNowSuffixProbe = await probe(`/${indexNowKey}.txt/private`);
    const rootProbe = await probe('/', { accept: NAVIGATION });
    const overviewProbe = await probe('/telc-deutsch-b1', { accept: NAVIGATION });
    const dtzOverviewProbe = await probe('/dtz-a2-b1', { accept: NAVIGATION });
    const goetheOverviewProbe = await probe('/goethe-zertifikat-b1', { accept: NAVIGATION });
    const telcB2OverviewProbe = await probe('/telc-deutsch-b2', { accept: NAVIGATION });
    const goetheB2OverviewProbe = await probe('/goethe-zertifikat-b2', { accept: NAVIGATION });
    const publicShellProbe = await probe('/public-shell.js');
    const impressumProbe = await probe('/impressum', { accept: NAVIGATION });
    const datenschutzProbe = await probe('/datenschutz', { accept: NAVIGATION });
    const appProbe = await probe('/app/', { accept: NAVIGATION });
    const problems = [];
    if (indexNowProbe.status !== 200 || indexNowProbe.body.trim() !== indexNowKey || !String(indexNowProbe.type || '').startsWith('text/plain')) problems.push('IndexNow key is not an exact public text response');
    if (indexNowSuffixProbe.status === 200 && indexNowSuffixProbe.body.trim() === indexNowKey) problems.push('IndexNow key exemption matches a suffixed path');
    if (robotsProbe.status !== 200) problems.push(`/robots.txt answered ${robotsProbe.status}`);
    if (!String(robotsProbe.type || '').startsWith('text/plain')) problems.push(`/robots.txt content-type ${robotsProbe.type}`);
    if (sitemapProbe.status !== 200) problems.push(`/sitemap.xml answered ${sitemapProbe.status}`);
    if (!/xml/.test(String(sitemapProbe.type || ''))) problems.push(`/sitemap.xml content-type ${sitemapProbe.type}`);
    if (rootProbe.status !== 200) problems.push(`/ answered ${rootProbe.status}`);
    if (rootProbe.robots) problems.push(`/ carries X-Robots-Tag: ${rootProbe.robots}`);
    if (overviewProbe.status !== 200) problems.push(`/telc-deutsch-b1 answered ${overviewProbe.status}`);
    if (overviewProbe.robots) problems.push(`/telc-deutsch-b1 carries X-Robots-Tag: ${overviewProbe.robots}`);
    if (!overviewProbe.body.includes(`<link rel="canonical" href="${APEX}/telc-deutsch-b1">`)) problems.push('/telc-deutsch-b1 is missing its canonical link');
    if (dtzOverviewProbe.status !== 200) problems.push(`/dtz-a2-b1 answered ${dtzOverviewProbe.status}`);
    if (dtzOverviewProbe.robots) problems.push(`/dtz-a2-b1 carries X-Robots-Tag: ${dtzOverviewProbe.robots}`);
    if (!dtzOverviewProbe.body.includes(`<link rel="canonical" href="${APEX}/dtz-a2-b1">`)) problems.push('/dtz-a2-b1 is missing its canonical link');
    if (goetheOverviewProbe.status !== 200) problems.push(`/goethe-zertifikat-b1 answered ${goetheOverviewProbe.status}`);
    if (goetheOverviewProbe.robots) problems.push(`/goethe-zertifikat-b1 carries X-Robots-Tag: ${goetheOverviewProbe.robots}`);
    if (!goetheOverviewProbe.body.includes(`<link rel="canonical" href="${APEX}/goethe-zertifikat-b1">`)) problems.push('/goethe-zertifikat-b1 is missing its canonical link');
    if (telcB2OverviewProbe.status !== 200) problems.push(`/telc-deutsch-b2 answered ${telcB2OverviewProbe.status}`);
    if (telcB2OverviewProbe.robots) problems.push(`/telc-deutsch-b2 carries X-Robots-Tag: ${telcB2OverviewProbe.robots}`);
    if (!telcB2OverviewProbe.body.includes(`<link rel="canonical" href="${APEX}/telc-deutsch-b2">`)) problems.push('/telc-deutsch-b2 is missing its canonical link');
    if (goetheB2OverviewProbe.status !== 200) problems.push(`/goethe-zertifikat-b2 answered ${goetheB2OverviewProbe.status}`);
    if (goetheB2OverviewProbe.robots) problems.push(`/goethe-zertifikat-b2 carries X-Robots-Tag: ${goetheB2OverviewProbe.robots}`);
    if (!goetheB2OverviewProbe.body.includes(`<link rel="canonical" href="${APEX}/goethe-zertifikat-b2">`)) problems.push('/goethe-zertifikat-b2 is missing its canonical link');
    if (publicShellProbe.status !== 200) problems.push(`/public-shell.js answered ${publicShellProbe.status}`);
    if (impressumProbe.status !== 200) problems.push(`/impressum answered ${impressumProbe.status}`);
    if (!impressumProbe.body.includes(`<link rel="canonical" href="${APEX}/impressum">`)) problems.push('/impressum is missing its canonical link');
    if (datenschutzProbe.status !== 200) problems.push(`/datenschutz answered ${datenschutzProbe.status}`);
    if (!datenschutzProbe.body.includes(`<link rel="canonical" href="${APEX}/datenschutz">`)) problems.push('/datenschutz is missing its canonical link');
    const offerSignupLinks = [...html.matchAll(/<div class="exam-grid">([\s\S]*?)<\/div>/g)][0]?.[1] || '';
    const offerHrefs = [...offerSignupLinks.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    if (!offerHrefs.length || offerHrefs.some((href) => href !== '/signin?mode=signup')) {
      problems.push(`offer-grid links must point to /signin?mode=signup, found: ${offerHrefs.join(', ') || '(none)'}`);
    }
    if (!html.includes('href="/telc-deutsch-b1"')) problems.push('index.html does not link to /telc-deutsch-b1');
    if (!html.includes('href="/dtz-a2-b1"')) problems.push('index.html does not link to /dtz-a2-b1');
    if (!html.includes('href="/goethe-zertifikat-b1"')) problems.push('index.html does not link to /goethe-zertifikat-b1');
    if (!html.includes('href="/telc-deutsch-b2"')) problems.push('index.html does not link to /telc-deutsch-b2');
    if (!html.includes('href="/goethe-zertifikat-b2"')) problems.push('index.html does not link to /goethe-zertifikat-b2');
    if (!html.includes('href="/impressum"')) problems.push('index.html does not link to /impressum');
    if (!html.includes('href="/datenschutz"')) problems.push('index.html does not link to /datenschutz');
    if (problems.length) fail('S8', 'crawler files are public without a session', problems.join(' | '));
    else pass('S8', 'crawler files are public without a session', `/robots.txt ${robotsProbe.type}, /sitemap.xml ${sitemapProbe.type}, / 200 with no noindex`);

    /* S9 — the gated app is not indexable even if a crawler follows a link into it. Without a
     * database the gate answers 503 (not ready) instead of 302 (redirect to sign-in): BOTH are
     * refusals to serve the shell, and both must carry `noindex`. */
    const appProblems = [];
    const gated = appProbe.status === 302 || appProbe.status === 503;
    if (!gated) appProblems.push(`/app/ answered ${appProbe.status}; a gated page answers 302 (ready) or 503 (not ready), never the shell`);
    if (!String(appProbe.robots || '').includes('noindex')) appProblems.push(`/app/ X-Robots-Tag is "${appProbe.robots}" — every gated response must be noindex`);
    if (/<title>Hatoove<\/title>/.test(appProbe.body)) appProblems.push('/app/ served the application shell');
    const signin = await probe('/signin', { accept: NAVIGATION });
    if (signin.status !== 200) appProblems.push(`/signin answered ${signin.status}`);
    if (!/<meta[^>]+name=["']robots["'][^>]*noindex/i.test(signin.body)) appProblems.push('/signin has no noindex meta');
    // The 401 branch cannot be reached offline: with no database the gate answers 503 before it looks
    // at identity. This one STRUCTURAL assertion stands in for that branch — all three refusals must
    // set the header — because the alternative is no guard at all. The ready-path 401 behaviour was
    // verified out-of-band against a stub, and this is stated as structure, not as behaviour.
    const refusalHeaders = (serverJs.match(/['"]X-Robots-Tag['"]/g) || []).length;
    if (refusalHeaders !== 3) appProblems.push(`server.js sets X-Robots-Tag ${refusalHeaders} time(s); the 503, 302 and 401 refusals must each set it`);
    if (appProblems.length) fail('S9', 'the gated app stays out of the index', appProblems.join(' | '));
    else pass('S9', 'the gated app stays out of the index', `/app/ ${appProbe.status} + X-Robots-Tag noindex, /signin noindex, all three refusals carry the header`);

    /* S12 — A URL WITH NO FILE BEHIND IT IS A 404, NOT A LOCKED PAGE.
     *
     * S9 proves the gate still refuses the APP. This leg proves the gate STOPS WHERE THE FILES STOP:
     * before the fix, resolution ran after the gate, so a URL that does not exist answered exactly
     * like the app -- `302 -> /signin` for a navigation, `401` for a fetch on a ready runtime (and
     * 503 offline, because readiness refuses before the gate). Both tell a crawler the
     * URL exists and is merely locked, which is how a retired page or a typo'd backlink stays in the
     * index as "Page with redirect" / "Blocked due to unauthorized request (401)" forever. The two
     * modes are checked separately because a fix that only taught the navigation path would pass a
     * single-probe leg while still mislabelling every fetch.
     */
    const M1 = '/this-page-does-not-exist-xyz';
    const M2 = '/this-page-does-not-exist-xyz.html';
    // A DIRECTORY WITH NO index.html is the same bug one level down: resolution used to synthesise
    // `<dir>/index.html` without checking it, so `/js/` and `/fonts/` still answered as gated.
    const absent = [
      ['a navigation to a missing URL', await probe(M1, { accept: NAVIGATION }), 404],
      ['a fetch of a missing URL', await probe(M1), 404],
      ['a missing .html file', await probe(M2, { accept: NAVIGATION }), 404],
      ['a directory with no index (/js/)', await probe('/js/', { accept: NAVIGATION }), 404],
      ['a directory fetch with no index (/fonts/)', await probe('/fonts/'), 404],
      // The boundary INSIDE the gated tree: a future `/app/*` catch-all would serve the shell for
      // any path and leave this leg green while the app's own URLs stopped telling the truth.
      ['a missing file inside the gated tree (/app/)', await probe('/app/this-page-does-not-exist.js', { accept: NAVIGATION }), 404],
    ];
    const said = (p) => `${p.status}${p.location ? ` -> ${p.location}` : ''}`;
    const absentProblems = absent
      .filter(([, p, expected]) => p.status !== expected)
      .map(([label, p, expected]) => `${label} answered ${said(p)}, expected ${expected}${[302, 401].includes(p.status) ? ' (the gate answered for a file that does not exist)' : ''}`);
    if (absentProblems.length) fail('S12', 'a URL with no file behind it answers 404', absentProblems.join(' | '));
    else pass('S12', 'a URL with no file behind it answers 404', absent.map(([label, p]) => `${label} ${said(p)}`).join(', '));
  }
} finally {
  child.kill('SIGTERM');
  await sleep(150);
  if (!child.killed) child.kill('SIGKILL');
}

const failed = results.filter((row) => row.outcome === 'FAIL');
console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? ` — FAILED: ${failed.map((row) => row.id).join(', ')}` : ''}\n`);
process.exitCode = failed.length ? 1 : 0;
