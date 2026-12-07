import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {guideNextStep} from '../../src/lib/ratgeber/next-step';
import {guidePillars} from '../../src/lib/ratgeber/pillars';
import {ctaEventParams,trackGoogleEvent} from '../../src/lib/google-analytics';
test('every guide pillar has exactly one next step with a local target',()=>{
  for(const pillar of guidePillars){const step=guideNextStep(pillar.slug);assert.ok(['leseprobe','buch','newsletter','tool'].includes(step.kind),pillar.slug);assert.match(step.href,/^(\/|#)/,pillar.slug);assert.ok(step.text.length>20&&step.button.length>3);}
});
test('topic decides the step: sample, book for gifts, newsletter for the rest',()=>{
  assert.equal(guideNextStep('deutsche-sprache').kind,'leseprobe');
  assert.equal(guideNextStep('geschenk-lehrer').kind,'buch');
  assert.equal(guideNextStep('etikette').kind,'newsletter');
  assert.equal(guideNextStep('deutlich-sprechen').kind,'tool');
});
test('CTA events accept only the known steps and need a loaded gtag',()=>{
  assert.deepEqual(ctaEventParams('buch','/ratgeber/x'),{cta:'buch',page_path:'/ratgeber/x'});
  assert.equal(ctaEventParams('evil','/x'),null);assert.equal(ctaEventParams(null,'/x'),null);
  assert.equal(trackGoogleEvent({},'e',{a:'b'}),false);
  const calls:unknown[][]=[];assert.equal(trackGoogleEvent({gtag:(...a)=>{calls.push(a)}},'e',{a:'b'}),true);assert.deepEqual(calls,[['event','e',{a:'b'}]]);
});

test('satire and knigge pillars point to their free tools and the tools are in the sitemaps',()=>{
  assert.equal(guideNextStep('satire-ironie').href,'/satire-ironie-quiz');
  assert.equal(guideNextStep('business-knigge').href,'/knigge-checkliste');
  const xml=readFileSync('src/app/sitemap.xml/route.ts','utf8');
  const html=readFileSync('src/app/sitemap/page.tsx','utf8');
  for(const path of ['/satire-ironie-quiz','/knigge-checkliste']){assert.ok(xml.includes(`path: '${path}'`),path);assert.ok(html.includes(`href: '${path}'`),path);}
});
