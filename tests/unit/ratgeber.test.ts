import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { guidePillars, getGuideArticles, guidePaths } from '../../src/lib/ratgeber/registry';
import { guideImage, guideMetadata, guideSchema, guideTitle, serializeGuideSchema } from '../../src/lib/ratgeber/seo';
import plan from '../../src/lib/ratgeber/cluster-plan.json';
import { activeGuideTitle, guideTitleTests } from '../../src/lib/ratgeber/title-test';
import { legacyGuideRedirect, legacyGuideRedirects } from '../../src/lib/legacy-guide-redirects';
import type { GuideArticle } from '../../src/lib/ratgeber/types';
const visibleText = (article:GuideArticle) => [article.answer,...article.sections.flatMap(section=>[section.title,...section.paragraphs,...(section.bullets??[]),...(section.table?.rows.flat()??[])]),...article.faqs.flatMap(faq=>[faq.question,faq.answer])].join(' ');

test('all 159 planned cluster routes exist once and remain linked to their pillar',()=>{
  assert.equal(guidePillars.length,16);
  let total=0;
  for(const pillar of guidePillars){
    const articles=getGuideArticles(pillar.slug);
    const expected=plan[pillar.slug].map(item=>item.slug);
    assert.deepEqual(articles.map(article=>article.slug).sort(),expected.sort(),pillar.slug);
    assert.equal(new Set(articles.map(article=>article.slug)).size,articles.length);
    total+=articles.length;
  }
  assert.equal(total,159);
  assert.equal(new Set(guidePaths()).size,175);
});

test('every cluster answers a distinct question with useful sections, examples and FAQs',()=>{
  const titles=new Set<string>();
  const paragraphs=new Map<string,string>();
  for(const pillar of guidePillars){
    const articles=getGuideArticles(pillar.slug);
    for(const article of articles){
      const label=`${pillar.slug}/${article.slug}`;
      assert.match(article.slug,/^[a-z0-9-]+$/,label);
      assert.ok(article.title.length>12,label);
      assert.ok((article.seoTitle??article.title).length<=60,`SEO title over 60 characters: ${label}`);
      assert.ok(!titles.has(article.title),`duplicate title: ${article.title}`);titles.add(article.title);
      assert.ok(article.description.length>=70&&article.description.length<=160,`description: ${label}`);
      assert.ok(article.answer.length>=100,`answer: ${label}`);
      assert.ok(visibleText(article).split(/\s+/u).length>=400,`article under400words: ${label}`);
      assert.ok(article.sections.length>=4,`sections: ${label}`);
      const ids=article.sections.map(section=>section.id);
      assert.equal(new Set(ids).size,ids.length,label);
      for(const section of article.sections){
        assert.match(section.id,/^[a-z0-9-]+$/);
        assert.ok(!['kurzantwort','fragen','quellen','ratgeber-inhalt'].includes(section.id),label);
        assert.ok(section.paragraphs.length>=1,label);
        for(const paragraph of section.paragraphs){
          assert.ok(!/[<>]/.test(paragraph),`unexpected HTML: ${label}`);
          if(paragraph.length>180){assert.ok(!paragraphs.has(paragraph),`repeated paragraph in ${label} and ${paragraphs.get(paragraph)}`);paragraphs.set(paragraph,label);}
        }
        if(section.table) for(const row of section.table.rows) assert.equal(row.length,section.table.headers.length,`table: ${label}`);
      }
      assert.ok(article.faqs.length>=2,`FAQ: ${label}`);
      for(const source of article.sources??[]) assert.equal(new URL(source.url).protocol,'https:');
      for(const related of article.related??[]) assert.ok(articles.some(item=>item.slug===related&&item.slug!==article.slug),`related link: ${label}/${related}`);
    }
  }
});

test('schema, canonical metadata and visible FAQs share the same article data',()=>{
  for(const pillar of guidePillars) for(const article of getGuideArticles(pillar.slug)){
    const path=`/ratgeber/${pillar.slug}/${article.slug}`;
    const metadata=guideMetadata(article.title,article.description,path,true);
    assert.deepEqual(metadata.title,{absolute:guideTitle(article.title)});
    assert.ok(guideTitle(article.title).length<=Math.max(60,article.title.length),path);
    const ogImages=[metadata.openGraph?.images??[]].flat() as {url:string}[];
    assert.match(ogImages[0].url,new RegExp(`/ratgeber/${pillar.slug}\\.jpg$`));
    assert.equal(metadata.alternates?.canonical,path);
    const graph=guideSchema(pillar,article)['@graph'];
    const faq=graph.find(item=>item['@type']==='FAQPage') as {mainEntity:{name:string;acceptedAnswer:{text:string}}[]};
    assert.deepEqual(faq.mainEntity.map(item=>({question:item.name,answer:item.acceptedAnswer.text})),article.faqs);
    assert.equal(graph.filter(item=>item['@type']==='Article').length,1);
    const breadcrumb=graph.find(item=>item['@type']==='BreadcrumbList') as {itemListElement:unknown[]};
    assert.equal(breadcrumb.itemListElement.length,4);
  }
});

test('JSON-LD escapes script termination and round-trips Unicode safely',()=>{
  const value={text:'</script><script>alert(1)</script>\u2028\u2029'};
  const serialized=serializeGuideSchema(value);
  assert.ok(!serialized.includes('<'));
  assert.deepEqual(JSON.parse(serialized),value);
});

test('XML sitemap includes registry paths and old editorial scaffolding is removed',()=>{
  const sitemap=readFileSync('src/app/sitemap.xml/route.ts','utf8');
  assert.match(sitemap,/guidePaths\(\)/);
  assert.match(sitemap,/path: '\/leseprobe'/);
  assert.doesNotMatch(sitemap,/buchhandlung-paulik-reisch|path: '\/(games|sudoku|worthaft\/ueber)'/);
  for(const pillar of guidePillars){
    const page=readFileSync(`src/app/ratgeber/${pillar.slug}/page.tsx`,'utf8');
    assert.doesNotMatch(page,/CLUSTER-PLAN|PROMO-HOOKS|VERLINKUNGS-PFLICHTEN/);
    assert.match(page,/GuidePillarPage/);
    const route=readFileSync(`src/app/ratgeber/${pillar.slug}/[topic]/page.tsx`,'utf8');
    assert.match(route,/dynamicParams = false/);
    assert.match(route,/notFound\(\)/);
  }
});

test('every pillar has a real optimized image that is referenced in JSON-LD with alt text',()=>{
  for(const pillar of guidePillars){
    const image=guideImage(pillar.slug);
    assert.ok(image,pillar.slug);
    assert.ok(image.alt.length>=20,pillar.slug);
    const size=statSync(`public${image.src}`).size;
    assert.ok(size>20_000&&size<250_000,`${pillar.slug} image size ${size}`);
    const graph=guideSchema(pillar,getGuideArticles(pillar.slug)[0])['@graph'] as {'@type':string;url?:string}[];
    assert.equal(graph.find(item=>item['@type']==='ImageObject')?.url,image.url);
  }
});

test('the guide title keeps the site suffix only when the whole title stays under 60 characters',()=>{
  assert.equal(guideTitle('Kurzer Titel'),'Kurzer Titel | Paulik & Reisch');
  const long='Ein sehr langer Ratgebertitel, der mit Suffix deutlich über die Grenze hinausgehen würde';
  assert.equal(guideTitle(long),long);
});

test('every article links to at least two other articles of its pillar',()=>{
  for(const pillar of guidePillars){
    const articles=getGuideArticles(pillar.slug);
    const slugs=new Set(articles.map(a=>a.slug));
    for(const a of articles){
      const rel=a.related??[];
      assert.ok(rel.length>=2,`${pillar.slug}/${a.slug} needs related links`);
      for(const s of rel){assert.ok(slugs.has(s)&&s!==a.slug,`${pillar.slug}/${a.slug} has bad related ${s}`);}
    }
  }
});

test('title tests only cover live guide pages and stay inside the 60 character limit',()=>{
  const paths=new Set(guidePaths());
  for(const [path,phases] of Object.entries(guideTitleTests)){
    assert.ok(paths.has(path),`unknown title test path: ${path}`);
    assert.ok(phases.length>=2,`a test needs two phases: ${path}`);
    for(const phase of phases){
      assert.match(phase.from,/^\d{4}-\d{2}-\d{2}$/,path);
      assert.ok(phase.title.length<=60,`title over 60 characters: ${path}`);
    }
    assert.equal(new Set(phases.map(phase=>phase.title)).size,phases.length,`duplicate phase title: ${path}`);
    const dates=phases.map(phase=>phase.from);
    assert.deepEqual(dates,[...dates].sort(),`phases must be chronological: ${path}`);
    const first=phases[0];
    const last=phases[phases.length-1];
    assert.equal(activeGuideTitle(path,'fallback',new Date(`${first.from}T12:00:00Z`)),first.title,path);
    assert.equal(activeGuideTitle(path,'fallback',new Date('2027-03-01T12:00:00Z')),last.title,path);
  }
  assert.equal(activeGuideTitle('/ratgeber/karneval','Karneval',new Date('2027-03-01T12:00:00Z')),'Karneval');
});

test('the folded articles are gone and redirect permanently to their hubs',()=>{
  const folded=new Map([
    ['/ratgeber/typisch-deutsch/karneval-erklaerung','/ratgeber/karneval'],
    ['/ratgeber/typisch-deutsch/deutsche-brot-sorten','/ratgeber/brot'],
    ['/ratgeber/etikette/business-knigge','/ratgeber/business-knigge'],
  ]);
  const live=new Set(guidePaths());
  for(const [source,destination] of folded){
    assert.ok(!live.has(source),`${source} is still a live route`);
    assert.equal(legacyGuideRedirect(source),destination,source);
    assert.equal(legacyGuideRedirect(source+'/'),destination,`${source}/ must redirect too`);
    assert.ok(live.has(destination),`${destination} must be a live hub`);
  }
  for(const source of Object.keys(legacyGuideRedirects)) assert.ok(!live.has(source),`${source} is still a live route`);
});
