import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { GuideArticle, GuideSection } from '@/lib/ratgeber/types';
import { guidePillars, getGuideArticles } from '@/lib/ratgeber/registry';
import { guideRevision, guideRelatedPillars, type GuidePillar } from '@/lib/ratgeber/pillars';
import { guideImage, guideSchema, serializeGuideSchema } from '@/lib/ratgeber/seo';
import { guideNextStep } from '@/lib/ratgeber/next-step';
import styles from './ratgeber.module.css';

export function GuideBreadcrumb({pillar,article}:{pillar?:GuidePillar;article?:GuideArticle}) {
  const links=[{name:'Startseite',href:'/'},{name:'Ratgeber',href:'/ratgeber'},...(pillar?[{name:pillar.title,href:`/ratgeber/${pillar.slug}`}]:[]),...(article&&pillar?[{name:article.title,href:`/ratgeber/${pillar.slug}/${article.slug}`}]:[])];
  return <nav className={`${styles.wrap} ${styles.breadcrumb}`} aria-label="Brotkrumennavigation"><ol>{links.map((link,index)=><li key={link.href}>{index===links.length-1?<span aria-current="page">{link.name}</span>:<Link href={link.href}>{link.name}</Link>}</li>)}</ol></nav>;
}
export function GuideBookNote(){return <aside className={`${styles.wrap} ${styles.bookNote}`} aria-label="Aus unserem Verlag"><p>Lieber Satire am Stück? In „Hallo Welt“ nehmen Paulik &amp; Reisch den Schulalltag auseinander.</p><Link className={styles.button} href="/shop">Buch &amp; Leseprobe <ArrowUpRight size={16} aria-hidden="true"/></Link></aside>;}
export function GuideNextStepNote({pillar}:{pillar:GuidePillar}){
  const step=guideNextStep(pillar.slug);
  return <aside className={`${styles.wrap} ${styles.bookNote}`} aria-label={step.label}><p>{step.text}</p><Link className={styles.button} href={step.href} data-ga-cta={step.kind}>{step.button} <ArrowUpRight size={16} aria-hidden="true"/></Link></aside>;
}
function GuideRelated({pillar,article}:{pillar:GuidePillar;article?:GuideArticle}){
  const siblings=getGuideArticles(pillar.slug).filter(item=>item.slug!==article?.slug);
  const selected=article?.related?.length?siblings.filter(item=>article.related?.includes(item.slug)).slice(0,3):siblings.slice(0,3);
  const others=(guideRelatedPillars[pillar.slug]??[]).flatMap(slug=>guidePillars.filter(item=>item.slug===slug));
  return <aside className={styles.related} aria-label="Weiterlesen"><div className={styles.wrap}><p className={styles.eyebrow}>Der nächste Gedanke</p><h2>Hier geht es weiter.</h2><div className={styles.relatedLinks}>{article?selected.map(item=><Link key={item.slug} href={`/ratgeber/${pillar.slug}/${item.slug}`}>{item.title} ↗</Link>):others.map(item=><Link key={item.slug} href={`/ratgeber/${item.slug}`}>{item.title} ↗</Link>)}</div><Link className={styles.textLink} href={article?`/ratgeber/${pillar.slug}`:'/ratgeber'}>{article?`Zum Überblick: ${pillar.title}`:'Alle Themen entdecken'} <ArrowUpRight size={16} aria-hidden="true"/></Link></div></aside>;
}
function Section({section}:{section:GuideSection}){
  return <section id={section.id} aria-labelledby={`${section.id}-titel`}><h2 id={`${section.id}-titel`}>{section.title}</h2>{section.paragraphs.map((paragraph,index)=><p key={index}>{paragraph}</p>)}{section.bullets?.length?<ul>{section.bullets.map((item,index)=><li key={index}>{item}</li>)}</ul>:null}{section.table?<div className={styles.tableWrap} role="region" aria-label={`Tabelle: ${section.title}`} tabIndex={0}><table><caption className="sr-only">{section.title}</caption><thead><tr>{section.table.headers.map((header,index)=><th scope="col" key={index}>{header}</th>)}</tr></thead><tbody>{section.table.rows.map((row,index)=><tr key={index}>{row.map((cell,col)=><td key={col}>{cell}</td>)}</tr>)}</tbody></table></div>:null}</section>;
}
function GuideFigure({pillar}:{pillar:GuidePillar}){
  const image=guideImage(pillar.slug);
  if(!image) return null;
  return <figure className={`${styles.wrap} ${styles.guideImage}`}><img src={image.src} alt={image.alt} width={image.width} height={image.height} decoding="async" fetchPriority="high"/></figure>;
}
function Toc({items,faq=false,sources=false}:{items:{id:string;title:string}[];faq?:boolean;sources?:boolean}){
  return <nav className={styles.toc} aria-label="Inhaltsverzeichnis"><h2>In diesem Ratgeber</h2><ol><li><a href="#kurzantwort">Die kurze Antwort</a></li>{items.map(item=><li key={item.id}><a href={`#${item.id}`}>{item.title}</a></li>)}{faq&&<li><a href="#fragen">Häufige Fragen</a></li>}{sources&&<li><a href="#quellen">Quellen &amp; Weiterlesen</a></li>}</ol></nav>;
}
export function GuidePillarPage({pillar}:{pillar:GuidePillar}){
  const articles=getGuideArticles(pillar.slug);
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{__html:serializeGuideSchema(guideSchema(pillar,undefined,articles))}}/><main id="ratgeber-inhalt" tabIndex={-1}><GuideBreadcrumb pillar={pillar}/><header className={`${styles.wrap} ${styles.hero}`}><p className={styles.eyebrow}>{pillar.category} · Themenüberblick</p><h1>{pillar.title}</h1><p className={styles.intro}>{pillar.description}</p><p className={styles.byline}><span>Paulik &amp; Reisch · Redaktion</span><span>{articles.length} vertiefende Leitfäden</span><span>Überarbeitet: <time dateTime={guideRevision}>18. Oktober 2026</time></span></p></header><GuideFigure pillar={pillar}/><div className={`${styles.wrap} ${styles.articleGrid}`}><Toc items={articles.map(item=>({id:item.slug,title:item.title}))}/><article className={styles.article} aria-label={pillar.title}><section id="kurzantwort" className={styles.answer}><h2>Das Wichtigste vorweg</h2><p>{pillar.answer}</p></section><p className={styles.note}>Die folgenden Kurzüberblicke führen zu eigenständigen Leitfäden mit Beispielen und Antworten. Humorvolle Beispiele sind keine Belege für allgemeine Regeln.</p>{articles.map(item=><section id={item.slug} key={item.slug} aria-labelledby={`${item.slug}-titel`}><h2 id={`${item.slug}-titel`}><Link href={`/ratgeber/${pillar.slug}/${item.slug}`}>{item.title}</Link></h2><p>{item.answer}</p>{item.sections[0]?.paragraphs[0]&&<p>{item.sections[0].paragraphs[0]}</p>}<Link className={styles.textLink} href={`/ratgeber/${pillar.slug}/${item.slug}`}>Zum vollständigen Leitfaden <ArrowUpRight size={16} aria-hidden="true"/></Link></section>)}</article></div><GuideRelated pillar={pillar}/><GuideNextStepNote pillar={pillar}/></main></>;
}
export function GuideArticlePage({pillar,article}:{pillar:GuidePillar;article:GuideArticle}){
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{__html:serializeGuideSchema(guideSchema(pillar,article))}}/><main id="ratgeber-inhalt" tabIndex={-1}><GuideBreadcrumb pillar={pillar} article={article}/><header className={`${styles.wrap} ${styles.hero}`}><p className={styles.eyebrow}>{pillar.category} · Leitfaden</p><h1>{article.title}</h1><p className={styles.intro}>{article.description}</p><p className={styles.byline}><span>Paulik &amp; Reisch · Redaktion</span><span>Überarbeitet: <time dateTime={guideRevision}>18. Oktober 2026</time></span><Link href={`/ratgeber/${pillar.slug}`}>Zum Themenüberblick ↗</Link></p></header><GuideFigure pillar={pillar}/><div className={`${styles.wrap} ${styles.articleGrid}`}><Toc items={article.sections} faq={article.faqs.length>0} sources={Boolean(article.sources?.length)}/><article className={styles.article} aria-label={article.title}><section id="kurzantwort" className={styles.answer}><h2>Die kurze Antwort</h2><p>{article.answer}</p></section>{article.sections.map(section=><Section key={section.id} section={section}/>)}{article.faqs.length>0&&<section id="fragen" className={styles.faq}><h2>Häufige Fragen</h2>{article.faqs.map(faq=><details key={faq.question}><summary>{faq.question}</summary><p>{faq.answer}</p></details>)}</section>}{article.sources?.length?<section id="quellen" className={styles.sources}><h2>Quellen &amp; Weiterlesen</h2><ul>{article.sources.map(source=><li key={source.url}><a href={source.url}>{source.label}</a></li>)}</ul><p className={styles.note}>Die verlinkten Originalquellen ermöglichen dir, die Angaben und ihren jeweiligen Kontext nachzulesen.</p></section>:null}</article></div><GuideRelated pillar={pillar} article={article}/><GuideNextStepNote pillar={pillar}/></main></>;
}
