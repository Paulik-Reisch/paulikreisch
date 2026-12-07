import {test} from 'node:test';import assert from 'node:assert/strict';
import {CONSENT_KEY,CONSENT_VERSION,GA_MEASUREMENT_ID,analyticsAllowed,googleAnalyticsAllowed} from '../../src/lib/analytics-consent';
import {clearGoogleAnalyticsCookies,cookieDomains,gaDisableKey,googleAnalyticsCookieNames} from '../../src/lib/google-analytics';
const store=(v:unknown)=>({getItem:(k:string)=>k===CONSENT_KEY&&v!==undefined?JSON.stringify(v):null});
test('Google Analytics needs the current consent version and analytics opt-in',()=>{
  assert.equal(googleAnalyticsAllowed(store(undefined)),false);
  assert.equal(googleAnalyticsAllowed(store({analytics:true})),false);
  assert.equal(googleAnalyticsAllowed(store({analytics:true,version:2})),false);
  assert.equal(googleAnalyticsAllowed(store({analytics:false,version:CONSENT_VERSION})),false);
  assert.equal(googleAnalyticsAllowed(store({analytics:true,version:CONSENT_VERSION})),true);
  assert.equal(googleAnalyticsAllowed({getItem:()=>{throw Error('blocked')}}),false);
});
test('the first-party tracker keeps accepting version 2 and the new version',()=>{
  assert.equal(analyticsAllowed(store({analytics:true,version:2})),true);
  assert.equal(analyticsAllowed(store({analytics:true,version:CONSENT_VERSION})),true);
  assert.equal(analyticsAllowed(store({analytics:true})),false);
});
test('measurement ID, disable key and cookie names match the GA4 stream',()=>{
  assert.equal(GA_MEASUREMENT_ID,'G-6WNHMF6WPD');
  assert.equal(gaDisableKey(GA_MEASUREMENT_ID),'ga-disable-G-6WNHMF6WPD');
  assert.deepEqual(googleAnalyticsCookieNames(GA_MEASUREMENT_ID),['_ga','_ga_6WNHMF6WPD']);
});
test('withdrawal expires GA cookies on the host and parent domains',()=>{
  assert.deepEqual(cookieDomains('www.paulikreisch.de'),['www.paulikreisch.de','paulikreisch.de']);
  const writes:string[]=[];const doc={set cookie(v:string){writes.push(v)},get cookie(){return ''}} as {cookie:string};
  clearGoogleAnalyticsCookies(doc,'paulikreisch.de',GA_MEASUREMENT_ID);
  assert.ok(writes.every(w=>w.includes('Max-Age=0')));
  assert.ok(writes.some(w=>w.startsWith('_ga_6WNHMF6WPD=')&&w.includes('domain=paulikreisch.de')));
});
