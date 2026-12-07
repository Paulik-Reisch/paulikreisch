import {test} from 'node:test';import assert from 'node:assert/strict';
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
