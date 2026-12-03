import test from 'node:test';import assert from 'node:assert/strict';
import {MarketingService,MemoryStorage} from '../../src/marketing/service.mjs';
import {createMarketingHandler} from '../../src/marketing/http.mjs';
import {renderPage,renderFrame,NEWSLETTER_WEB_HEADERS} from '../../src/marketing/render.mjs';
import {validateDocument} from '../../src/marketing/model.mjs';
import {seoAudit,sitemapXml,llmsTxt,robotsTxt} from '../../src/marketing/seo.mjs';

const IMG='https://static.paulikreisch.de/f/11111111-2222-3333-4444-555555555555';
const seo={index:true,title:'Hallo Welt: das Buch für alle, die Schule überlebt haben',description:'Die Schulsatire von Paulik & Reisch: Leseprobe, Autoren und Antworten auf die häufigsten Fragen zum Buch Hallo Welt.',ogImage:IMG,ogImageAlt:'Cover',faq:[{q:'Worum geht es?',a:'Um die Schulzeit, mit Humor erzählt, in kurzen Kapiteln und mit vielen erkennbaren Szenen.'}]};
const structured={kind:'lp',slug:'fixture',name:'Fixture',steps:[{slug:'start',title:'Start',body:'Text',bullets:[],next:'zwei',ctaLabel:'Weiter'},{slug:'zwei',title:'Zwei',body:'Text',bullets:[]}]};
const custom={kind:'lp',mode:'custom',slug:'multi',name:'Multi',title:'Startseite',code:{html:'<h1>Start</h1><a href="{{page:ueber}}">Über</a><p>Text</p>',css:'',js:''},files:[],pages:[{slug:'ueber',title:'Über uns',seoTitle:'Über Paulik & Reisch',seoDescription:'Wer hinter dem Buch steckt.',code:{html:'<h1>Über</h1><a href="{{page:home}}">Start</a>',css:'',js:''}}]};
function fixture(){const storage=new MemoryStorage(),service=new MarketingService(storage),auth={session:async r=>r.headers.get('cookie')==='fixture=yes'?{email:'local@example.invalid',csrf:'c'}:null,login:async()=>new Response('{}'),logout:async()=>new Response('{}')};return {service,handler:createMarketingHandler({service,auth,assets:{'/':{body:'x',type:'text/html'}}})};}
const get=(handler,path,host='lp.paulikreisch.de',auth=false)=>handler(new Request('https://'+host+path,{headers:auth?{cookie:'fixture=yes'}:{}}));
const publish=async(service,doc)=>{const r=await service.create(doc,'t');return service.publish(r.id,1,'t');};

test('indexing is off by default: noindex header and meta, no canonical or Open Graph',async()=>{
  const {service,handler}=fixture();await publish(service,structured);
  const res=await get(handler,'/fixture');assert.equal(res.status,200);
  assert.match(res.headers.get('x-robots-tag'),/^noindex/);
  const html=await res.text();assert.match(html,/<meta name="robots" content="noindex,nofollow">/);assert.doesNotMatch(html,/canonical|og:title|ld\+json/);
});
test('indexing on: index header, canonical, Open Graph, JSON-LD with FAQPage, visible FAQ',async()=>{
  const {service,handler}=fixture();await publish(service,{...structured,seo,favicon:IMG});
  const res=await get(handler,'/fixture');assert.match(res.headers.get('x-robots-tag'),/^index,follow/);
  const html=await res.text();
  assert.match(html,/<link rel="canonical" href="https:\/\/lp\.paulikreisch\.de\/fixture">/);
  assert.match(html,/property="og:image" content="https:\/\/static\.paulikreisch\.de\/f\//);
  assert.match(html,new RegExp('<link rel="icon" href="'+IMG));
  const ld=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(ld['@graph'].map(n=>n['@type']),['WebPage','FAQPage']);
  assert.match(html,/<details><summary>Worum geht es\?<\/summary>/);
});
test('structured funnel steps after the first stay noindex and carry no FAQ',async()=>{
  const {service,handler}=fixture();await publish(service,{...structured,seo});
  const res=await get(handler,'/fixture/zwei');assert.match(res.headers.get('x-robots-tag'),/^noindex/);
  assert.doesNotMatch(await res.text(),/class="faq"/);
  assert.match((await get(handler,'/fixture/start')).headers.get('x-robots-tag'),/^index/);
});
test('previews are always noindex even with indexing on',async()=>{
  const {service,handler}=fixture();const r=await service.create({...structured,seo},'t');
  const res=await get(handler,'/preview/'+r.id,'m.paulikreisch.de',true);assert.match(res.headers.get('x-robots-tag'),/noindex/);
  assert.doesNotMatch(await res.text(),/rel="canonical"|og:title/);
});
test('JSON-LD cannot break out of its script element',()=>{
  const doc=validateDocument({...structured,seo:{...seo,title:'A </script><script>alert(1)</script>',faq:[{q:'Q </script>?',a:'A <img src=x onerror=alert(1)> und genug Text für die Antwort hier.'}]}});
  const html=renderPage(doc);assert.doesNotMatch(html,/<\/script><script>alert/);assert.doesNotMatch(html,/<img src=x/);
  assert.equal([...html.matchAll(/<script type="application\/ld\+json">/g)].length,1);
});
test('favicon and social image must be files from static.paulikreisch.de',()=>{
  assert.throws(()=>validateDocument({...structured,favicon:'https://evil.example/x.png'}));
  assert.throws(()=>validateDocument({...structured,seo:{...seo,ogImage:'https://evil.example/x.png'}}));
  assert.throws(()=>validateDocument({...structured,seo:{...seo,ogImageAlt:''}}),/Bildbeschreibung/);
  assert.equal(validateDocument({...structured,favicon:IMG}).favicon,IMG);
});
test('publishing with indexing on needs SEO title and description',async()=>{
  const {service}=fixture();const r=await service.create({...structured,seo:{index:true}},'t');
  await assert.rejects(()=>service.publish(r.id,1,'t'),/SEO-Titel und Meta-Beschreibung/);
  const ok=await service.create({...structured,slug:'ok',seo:{index:false}},'t');await service.publish(ok.id,1,'t');
});
test('older documents without seo fields still validate and render as noindex',()=>{
  const old={kind:'lp',mode:'custom',slug:'old',name:'Old',title:'T',code:{html:'<h1>x</h1>',css:'',js:''},files:[]};
  const doc=validateDocument(old);assert.equal(doc.seo.index,false);assert.deepEqual(doc.pages,[]);assert.match(renderPage(doc),/noindex,nofollow/);
});
test('multi-page custom LP: pages route, tokens resolve to real URLs, unknown page is 404',async()=>{
  const {service,handler}=fixture();await publish(service,custom);
  const home=await (await get(handler,'/multi')).text();assert.ok(home.includes('https://lp.paulikreisch.de/multi/ueber'));
  const page=await get(handler,'/multi/ueber');assert.equal(page.status,200);const html=await page.text();
  assert.match(html,/<title>Über Paulik &amp; Reisch<\/title>/);assert.ok(html.includes('https://lp.paulikreisch.de/multi'));
  assert.equal((await get(handler,'/multi/gibt-es-nicht')).status,404);
});
test('preview tokens navigate inside the preview and never leave the studio',async()=>{
  const {service,handler}=fixture();const r=await service.create(custom,'t');
  const home=await (await get(handler,'/preview/'+r.id,'m.paulikreisch.de',true)).text();assert.ok(home.includes('#pr-page=ueber'));
  assert.ok(home.includes('var PREVIEW_ID="'+r.id+'"'));
  const sub=await get(handler,'/preview/'+r.id+'?page=ueber','m.paulikreisch.de',true);assert.equal(sub.status,200);assert.ok((await sub.text()).includes('&lt;h1&gt;Über&lt;/h1&gt;'));
});
test('unknown {{page:x}} tokens, duplicate or reserved page URLs are rejected',()=>{
  assert.throws(()=>validateDocument({...custom,code:{html:'<a href="{{page:nope}}">x</a>',css:'',js:''}}),/keine vorhandene Seite/);
  assert.throws(()=>validateDocument({...custom,pages:[custom.pages[0],custom.pages[0]]}),/doppelt/);
  assert.throws(()=>validateDocument({...custom,pages:[{...custom.pages[0],slug:'home'}]}),/reserviert/);
  assert.throws(()=>validateDocument({...custom,pages:Array.from({length:12},(_,i)=>({...custom.pages[0],slug:'p'+i}))}),/maximal 11/);
});
test('indexed custom LP is served through a crawlable frame document, others stay inline',async()=>{
  const {service,handler}=fixture();await publish(service,{...custom,seo});await publish(service,{...custom,slug:'private',seo:{index:false}});
  const page=await (await get(handler,'/multi')).text();assert.ok(page.includes('src="/_frame/multi"'));assert.doesNotMatch(page,/srcdoc=/);
  const frame=await get(handler,'/_frame/multi/ueber');assert.equal(frame.status,200);
  assert.match(frame.headers.get('x-robots-tag'),/indexifembedded/);assert.match(frame.headers.get('content-security-policy'),/sandbox allow-scripts/);assert.match(frame.headers.get('content-security-policy'),/connect-src 'none'/);
  assert.match(await frame.text(),/<h1>Über<\/h1>/);
  assert.equal((await get(handler,'/_frame/private')).status,404);
  assert.ok((await (await get(handler,'/private')).text()).includes('srcdoc='));
  assert.throws(()=>renderFrame(validateDocument({...custom,seo:{index:false}})));
});
test('sitemap, llms.txt and robots.txt list only published LPs with indexing on',async()=>{
  const {service,handler}=fixture();await publish(service,{...custom,seo});await publish(service,{...structured,slug:'hidden'});
  const draft=await service.create({...custom,slug:'draftonly',seo},'t');
  const map=await (await get(handler,'/sitemap.xml')).text();
  assert.ok(map.includes('<loc>https://lp.paulikreisch.de/multi</loc>')&&map.includes('<loc>https://lp.paulikreisch.de/multi/ueber</loc>'));
  assert.doesNotMatch(map,/hidden|draftonly/);
  const llms=await (await get(handler,'/llms.txt')).text();assert.match(llms,/\[Hallo Welt/);assert.doesNotMatch(llms,/hidden/);
  const robots=await (await get(handler,'/robots.txt')).text();assert.match(robots,/Sitemap: https:\/\/lp\.paulikreisch\.de\/sitemap\.xml/);
  assert.equal(await (await get(handler,'/robots.txt','m.paulikreisch.de')).text(),'User-agent: *\nDisallow: /\n');
  assert.equal((await get(handler,'/sitemap.xml','ads.paulikreisch.de')).status,404);
  assert.equal(draft.published,null);
});
test('favicon.ico falls back to the site icon on lp, never on the manager host',async()=>{
  const {handler}=fixture();const res=await get(handler,'/favicon.ico');assert.equal(res.status,302);assert.equal(res.headers.get('location'),'https://paulikreisch.de/favicon-32x32.png');
  assert.equal((await get(handler,'/favicon.ico','m.paulikreisch.de')).status,404);
});
test('SEO audit flags missing basics, ok when complete, and orphan pages',()=>{
  const bad=seoAudit(validateDocument({...custom,seo:{index:true},pages:[{...custom.pages[0],code:{html:'<p>kurz</p>',css:'',js:''}}],code:{html:'<p>kurz</p>',css:'',js:''}}));
  assert.equal(bad.indexable,false);const ids=bad.checks.map(c=>c.id);
  for(const id of ['title','description','faq','og-image','favicon','h1:','h1:ueber','orphans'])assert.ok(ids.includes(id),id);
  const good=seoAudit(validateDocument({...structured,seo:{...seo,faq:[...seo.faq,...seo.faq,...seo.faq]},favicon:IMG}));
  assert.equal(good.indexable,true);assert.equal(good.checks.filter(c=>c.level==='error').length,0);
});
test('GET seo-check is private to the studio session and uses the saved draft',async()=>{
  const {service,handler}=fixture();const r=await service.create({...structured,seo},'t');
  assert.equal((await get(handler,'/api/marketing/documents/'+r.id+'/seo-check','m.paulikreisch.de',false)).status,401);
  const res=await get(handler,'/api/marketing/documents/'+r.id+'/seo-check','m.paulikreisch.de',true);assert.equal(res.status,200);assert.ok((await res.json()).checks.length>5);
});
test('ads are noindex by default: header, meta and robots.txt',async()=>{
  const {service,handler}=fixture();await publish(service,{kind:'google',slug:'ad',name:'Ad',target:'https://paulikreisch.de/',headlines:['A','B','C'],descriptions:['Beschreibung eins','Beschreibung zwei']});
  const res=await get(handler,'/ad','ads.paulikreisch.de');assert.equal(res.status,200);assert.equal(res.headers.get('x-robots-tag'),'noindex, nofollow');assert.match(await res.text(),/name="robots" content="noindex,nofollow"/);assert.match(await (await get(handler,'/robots.txt','ads.paulikreisch.de')).text(),/Disallow: \//);
});

test('breadcrumb uses the public SEO title, never the internal studio name',async()=>{
  const {service,handler}=fixture();await publish(service,{...custom,name:'INTERN-ARBEITSTITEL',seo});
  const html=await (await get(handler,'/multi/ueber')).text();
  assert.doesNotMatch(html,/INTERN-ARBEITSTITEL/);
  assert.match(html,/BreadcrumbList/);
});
test('custom canonical is used consistently and the start page leaves the sitemap',async()=>{
  const {service,handler}=fixture();await publish(service,{...structured,seo:{...seo,canonical:'https://example.com/original'}});
  const html=await (await get(handler,'/fixture')).text();
  assert.match(html,/rel="canonical" href="https:\/\/example\.com\/original"/);
  assert.match(html,/property="og:url" content="https:\/\/example\.com\/original"/);
  assert.doesNotMatch(await (await get(handler,'/sitemap.xml')).text(),/\/fixture</);
});
test('public pages allow the site icon fallback in img-src; total size limit only applies with pages',async()=>{
  const {service,handler}=fixture();await publish(service,structured);
  assert.match((await get(handler,'/fixture')).headers.get('content-security-policy'),/img-src[^;]*https:\/\/paulikreisch\.de/);
  const big='x'.repeat(100000);
  assert.doesNotThrow(()=>validateDocument({...custom,pages:[],code:{html:big,css:big,js:big}}));
});

test('custom LP fallback text is rendered in noscript per page and escaped',async()=>{
  const {service,handler}=fixture();
  await publish(service,{...custom,seo:{...seo,fallback:'Startseite <b>Text</b>'},pages:[{...custom.pages[0],fallback:'Unterseite Text'}]});
  const home=await (await get(handler,'/multi')).text();
  assert.match(home,/<noscript><div class="lp-fallback"><p>Startseite &lt;b&gt;Text&lt;\/b&gt;<\/p><\/div><\/noscript>/);
  assert.match(await (await get(handler,'/multi/ueber')).text(),/lp-fallback"><p>Unterseite Text/);
});
test('newsletter web pages stay noindex',()=>{
  assert.match(NEWSLETTER_WEB_HEADERS['x-robots-tag'],/noindex/);
});
