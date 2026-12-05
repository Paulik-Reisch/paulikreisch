import test from 'node:test';import assert from 'node:assert/strict';
import {MarketingService,MemoryStorage} from '../../src/marketing/service.mjs';import {createMarketingHandler} from '../../src/marketing/http.mjs';
const lp={kind:'lp',slug:'fixture',name:'Fixture',steps:[{slug:'start',title:'Test',body:'Test',bullets:[]}]};
function fixture(){const storage=new MemoryStorage(),service=new MarketingService(storage),auth={session:async r=>r.headers.get('cookie')==='fixture=yes'?{email:'local@example.invalid',csrf:'fixture-csrf'}:null,login:async()=>new Response('{}'),logout:async()=>new Response('{}')};return {service,handler:createMarketingHandler({service,auth,assets:{'/':{body:'<h1>Fixture</h1>',type:'text/html'}}})};}
const request=(path,method='GET',body=null,{host='m.paulikreisch.de',auth=true,origin=true,csrf=true}={})=>new Request('https://'+host+path,{method,headers:{...(auth?{cookie:'fixture=yes'}:{}),...(origin?{origin:'https://'+host}:{}),...(csrf?{'x-csrf-token':'fixture-csrf'}:{}),'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
test('anonymous API and draft preview denied',async()=>{const {handler,service}=fixture(),r=await service.create(lp,'fixture');for(const path of ['/api/marketing/documents','/preview/'+r.id])assert.equal((await handler(request(path,'GET',null,{auth:false}))).status,401);assert.equal((await handler(request('/fixture','GET',null,{host:'lp.paulikreisch.de',auth:false}))).status,404);});
test('mutations reject cross-origin and missing CSRF even when signed in',async()=>{const{handler}=fixture();for(const options of [{origin:false},{csrf:false},{auth:false}])assert.ok([401,403].includes((await handler(request('/api/marketing/documents','POST',{document:lp},options))).status));});
test('exact host isolation rejects unknown host and LP access to ads workspace',async()=>{const{handler,service}=fixture();assert.equal((await handler(request('/','GET',null,{host:'evil.paulikreisch.de'}))).status,404);const r=await service.create(lp,'fixture');assert.equal((await handler(request('/api/marketing/documents/'+r.id,'GET',null,{host:'ads.paulikreisch.de'}))).status,404);assert.deepEqual(await(await handler(request('/api/marketing/documents','GET',null,{host:'ads.paulikreisch.de'}))).json(),[]);});
test('auth-only preview is no-store and noindex, public uses snapshot',async()=>{const{handler,service}=fixture();const r=await service.create(lp,'fixture');const preview=await handler(request('/preview/'+r.id));assert.equal(preview.status,200);assert.match(preview.headers.get('cache-control'),/no-store/);assert.match(preview.headers.get('x-robots-tag'),/noindex/);await service.publish(r.id,1,'fixture');assert.equal((await handler(request('/fixture','GET',null,{host:'lp.paulikreisch.de',auth:false}))).status,200);});
test('streaming body limit enforced before parsing',async()=>{const{handler}=fixture();const response=await handler(request('/api/marketing/documents','POST',{document:{...lp,name:'x'.repeat(400001)}}));assert.equal(response.status,413);});

test('the staged Worthaft link appears on the manager landing only', async () => {
  const assets = { '/': { body: '<nav aria-label="Formate"></nav>', type: 'text/html' } };
  const enabled = createMarketingHandler({ assets, showWorthaftManagement: true });
  const disabled = createMarketingHandler({ assets });
  const manager = new Request('https://m.paulikreisch.de/');
  assert.match(await (await enabled(manager)).text(), /<a href="\/worthaft">Worthaft verwalten<\/a>/);
  assert.doesNotMatch(await (await disabled(manager)).text(), /href="\/worthaft"/);
  for (const host of ['lp.paulikreisch.de', 'ads.paulikreisch.de']) {
    assert.equal(await (await enabled(new Request('https://' + host))).text(), assets['/'].body);
  }
  assert.equal(await (await enabled(new Request(manager.url, { method: 'HEAD' }))).text(), '');
});
