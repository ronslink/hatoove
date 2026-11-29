/** Public exam publication: source checks and optional isolated Compose/Chromium evidence.
 * No database, account, provider or production endpoint is used. Device acceptance is separate.
 * Run: node tools/public-exam-check.mjs [--browser]
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { publicMessages } from '../public/assets/i18n/public-messages.js';
import { launchBrowser, connectToPage, sleep } from './cdp.js';
import { copyBrowserSource, browserEnvironment } from './a11y-browser.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const slugs = ['goethe-zertifikat-b2', 'ielts-academic'];
const locales = ['de', 'en', 'uk', 'ar', 'tr'];
const decode = text => text.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&lt;', '<');
for (const slug of slugs) {
  const html = read('public/' + slug + '.html');
  assert.ok(html.includes('href="https://hatoove.com/' + slug + '"'));
  assert.ok(read('server.js').includes("path.join(PUBLIC_DIR, '" + slug + ".html')"));
  assert.ok(read('public/sitemap.xml').includes('https://hatoove.com/' + slug + '</loc>'));
  assert.ok(read('public/index.html').includes('href="/' + slug + '"'));
  for (const [, fragment] of html.matchAll(/href="\/#([^"]+)"/g)) assert.ok(read('public/index.html').includes('id="' + fragment + '"'), 'missing discovery anchor: ' + fragment);
  assert.ok(!html.includes('<main id="main" lang="de"'), 'interface must inherit selected RTL/language');
  assert.ok(!/answer_key|correctAnswer|grading_notes/.test(html), 'no assessment payload in public page');
  const bindings = [...html.matchAll(/data-i18n="public\.([^"]+)"[^>]*>([^<]*)</g)];
  assert.ok(bindings.length > 25);
  for (const [, key, value] of bindings) {
    assert.equal(decode(value), publicMessages.de[key], slug + ':' + key);
    for (const locale of locales) assert.ok(publicMessages[locale][key]?.trim(), locale + ':' + key);
  }
  for (const key of ['examPracticeOriginal', 'examPracticeNoSpeaking', 'examPracticeFeedback']) assert.ok(html.includes('public.' + key));
  if (slug === 'ielts-academic') for (const key of ['examIeltsCoverage','examIeltsBands','examIeltsTiming']) assert.ok(html.includes('public.' + key));
}
assert.match(publicMessages.en.examIeltsCoverage, /British synthetic voices and multiple choice only/);
assert.match(publicMessages.en.examIeltsBands, /does not provide official IELTS band scores/);
assert.match(publicMessages.en.examGoetheB2ListenText, /parts 1 and 3 play once; parts 2 and 4 play twice/);
assert.match(publicMessages.en.examGoetheB2WriteText, /Both tasks/);
assert.match(publicMessages.en.examIeltsWriteText, /Both texts/);
for (const locale of locales) {
  assert.ok(publicMessages[locale].feedbackNotice.includes('DeepSeek'));
  assert.ok(publicMessages[locale].faqWritingAnswer.includes('DeepSeek'));
}
assert.match(publicMessages.en.feedbackNotice, /remains unassessed/);
assert.match(publicMessages.en.faqWritingAnswer, /self-review/);
assert.doesNotMatch(read('public/index.html'), /Live-KI-Bewertung.*nicht freigeschaltet|gekennzeichnete Beispiel-Rückmeldungen/);
console.log('PASS public exam routes, discovery, five-locale bindings and scope disclosures');
if (!process.argv.includes('--browser')) process.exit(0);
const project = 'hatoove-public-exams-' + Date.now() + '-' + process.pid;
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), project + '-'));
const source = path.join(scratch, 'source');
const shots = path.join(root, '.qa', project);
fs.mkdirSync(shots, { recursive: true });
copyBrowserSource(root, source);
assert.ok(!fs.existsSync(path.join(source, '.env')));
const freePort = () => new Promise((resolve, reject) => { const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));}); });
const port = await freePort(), debugPort = await freePort();
assert.ok(port !== debugPort && ![4300,4321,55440].includes(port));
const base = 'http://127.0.0.1:' + port;
const config = path.join(scratch, 'compose.json');
fs.writeFileSync(config, JSON.stringify({services:{app:{image:'node:22-bookworm',working_dir:'/app',command:['node','server.js'],user:'1000:1000',read_only:true,cap_drop:['ALL'],security_opt:['no-new-privileges:true'],environment:{NODE_ENV:'test',B1PREP_SAAS:'1',B1PREP_ACCOUNTS:'1',B1PREP_FORCE_OFFLINE:'1',B1PREP_BIND:'0.0.0.0',B1PREP_PORT:'4321',B1PREP_PUBLIC_ORIGIN:base},ports:['127.0.0.1:'+port+':4321'],volumes:[{type:'bind',source,target:'/app',read_only:true}]}}}));
const command = args => execFileSync('docker',args,{cwd:scratch,env:browserEnvironment(),encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:120000});
const compose = args => command(['compose','--project-name',project,'-f',config,...args]);
let started=false,browser,cdp;
try {
  started=true; compose(['up','-d','--pull','never']);
  const id=compose(['ps','-q','app']).trim();
  const container=JSON.parse(command(['inspect',id]))[0];
  assert.equal(container.Config.Labels['com.docker.compose.project'],project);
  assert.equal(container.NetworkSettings.Ports['4321/tcp'][0].HostIp,'127.0.0.1');
  assert.equal(container.NetworkSettings.Ports['4321/tcp'][0].HostPort,String(port));
  for(let attempt=0;attempt<80;attempt++){if(await fetch(base+'/api/health').then(r=>r.ok).catch(()=>false))break;await sleep(250);}
  for(const slug of slugs){const response=await fetch(base+'/'+slug);assert.equal(response.status,200);assert.equal(response.headers.get('x-robots-tag'),null);}
  browser=await launchBrowser(debugPort);cdp=await connectToPage(debugPort);
  const outcomes=[];
  for(const slug of slugs) for(const width of [1440,390,320]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:width===1440?1000:844,deviceScaleFactor:1,mobile:width<500});
    await cdp.evaluate("document.documentElement.dataset.fixtureLeaving='yes'");
    await cdp.send('Page.navigate',{url:base+'/'+slug});
    await cdp.waitFor("document.documentElement.dataset.fixtureLeaving!=='yes' && document.readyState==='complete' && document.querySelector('#hero-start') && document.querySelector('#interface-language')");
    for(const locale of locales) {
      await cdp.evaluate("const select=document.querySelector('#interface-language');select.value="+JSON.stringify(locale)+";select.dispatchEvent(new Event('change',{bubbles:true}));");
      await cdp.waitFor("document.documentElement.lang==="+JSON.stringify(locale));
      await cdp.evaluate('return document.fonts.ready.then(()=>true)');
      const state=await cdp.evaluate("return {overflow:document.documentElement.scrollWidth>innerWidth+1,dir:document.documentElement.dir,missing:document.body.innerText.includes('Translation unavailable.'),title:document.querySelector('.hero-intro').textContent,links:[...document.querySelectorAll('#hero-start,.start-strip .btn')].map(a=>a.getAttribute('href'))}");
      assert.equal(state.overflow,false,slug+':'+width+':'+locale);
      assert.equal(state.dir,locale==='ar'?'rtl':'ltr');assert.equal(state.missing,false);
      assert.equal(state.title,publicMessages[locale].examPracticeTitle);
      assert.deepEqual(state.links,['/signin?mode=signup','/signin?mode=signup']);
      outcomes.push({slug,width,locale});
      if(locale==='de'||(locale==='ar'&&width===390)|| (locale==='en'&&width===1440)){
        const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
        fs.writeFileSync(path.join(shots,slug+'-'+width+'-'+locale+'.png'),Buffer.from(shot.data,'base64'));
      }
    }
  }
  await cdp.evaluate("document.documentElement.dataset.fixtureLeaving='yes'");
  await cdp.send('Page.navigate',{url:base+'/'});
  await cdp.waitFor("document.documentElement.dataset.fixtureLeaving!=='yes' && document.readyState==='complete'");
  await cdp.waitFor("document.querySelector('a[href=\"/ielts-academic\"]')");
  assert.equal(await cdp.evaluate("return [...document.querySelectorAll('.track-card')].filter(c=>c.querySelector('[data-i18n=\"public.availableNow\"]')).length"),2);
  for (const width of [1440,390]) {
    await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
    await cdp.evaluate("const select=document.querySelector('#interface-language');select.value='de';select.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#pruefungen').scrollIntoView({behavior:'instant'})");
    await cdp.waitFor("document.querySelector('#pruefungen').getBoundingClientRect().top>=0 && document.querySelector('#pruefungen').getBoundingClientRect().top<=110");
    const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(shots,'catalogue-'+width+'.png'),Buffer.from(shot.data,'base64'));
  }
  await cdp.send('Page.navigate',{url:base+'/ielts-academic'});
  await cdp.waitFor("document.querySelector('#hero-start') && location.pathname==='/ielts-academic' && document.readyState==='complete'");
  await cdp.click('#hero-start');
  await cdp.waitFor("location.pathname==='/signin' && location.search==='?mode=signup'");
  fs.writeFileSync(path.join(shots,'receipt.json'),JSON.stringify({sourceRoot:root,base,project,outcomes,signupNavigation:true,physicalDevices:false},null,2));
  console.log('PASS '+outcomes.length+' rendered page/viewport/locale combinations; screenshots: '+shots);
} finally {
  if(cdp)cdp.ws.close();if(browser)await browser.cleanup();
  if(started)compose(['down','--remove-orphans']);
  assert.ok(path.resolve(scratch).startsWith(path.resolve(os.tmpdir())+path.sep)&&path.basename(scratch).startsWith(project));
  fs.rmSync(scratch,{recursive:true,force:true});
}
