import type { Metadata } from 'next';
import type { GuideArticle } from './types';
import { guideRevision, type GuidePillar } from './pillars';
export const guideSite = 'https://paulikreisch.de';
const publisher = { '@type':'Organization', '@id':`${guideSite}/#organization`, name:'Paulik & Reisch', url:guideSite };
export const guideImages: Record<string,{file:string;alt:string}> = {
  'satire-schreiben':{file:'satire-schreiben.jpg',alt:'Lachende Autorin an einer Schreibmaschine zwischen zerknüllten Papierkugeln: Satire schreiben'},
  zeugnissprache:{file:'zeugnissprache.jpg',alt:'Jugendlicher und Mutter lesen am Küchentisch schmunzelnd ein Zeugnis'},
  'geschenk-lehrer':{file:'geschenk-lehrer.jpg',alt:'Kleines Geschenk und Dankeskarte werden einer lächelnden Lehrerin überreicht'},
  abiturgeschenk:{file:'abiturgeschenk.jpg',alt:'Abiturientinnen und Abiturienten werfen Doktorhüte in die Luft, im Vordergrund ein Geschenk mit Umschlag'},
  schulalltag:{file:'schulalltag.jpg',alt:'Bunter Schulschreibtisch mit Heften, Stundenplan und Rucksack'},
  schulwitze:{file:'schulwitze.jpg',alt:'Lachende Schulklasse und ein Lehrer an der Tafel'},
  beamtendeutsch:{file:'beamtendeutsch.jpg',alt:'Stapel von Behördenformularen und Stempeln auf einem Amtsschreibtisch'},
  'deutsche-sprache':{file:'deutsche-sprache.jpg',alt:'Aufgeschlagenes Wörterbuch mit Haftnotizen und hölzernen Buchstabensteinen'},
  'typisch-deutsch':{file:'typisch-deutsch.jpg',alt:'Kleingarten mit Zaun, Fahrrad und Brotkorb am Abend'},
  'karneval':{file:'karneval.jpg',alt:'Bunte Papierschlangen, Narrenkappe, Augenmaske und Süßigkeiten auf einem Holztisch'},
  'brot':{file:'brot.jpg',alt:'Aufgeschnittenes dunkles Roggenbrot, Brezeln und Brötchen auf einem Holztisch'},
  'baustellen':{file:'baustellen.jpg',alt:'Gelber Bauhelm, Bauplan, Zollstock und kleine orangene Absperrung auf einem Holztisch'},
  'business-knigge':{file:'business-knigge.jpg',alt:'Lederner Notizblock, Füllfederhalter, Visitenkarten und Kaffeetasse auf einem Schreibtisch'},
  'satire-ironie':{file:'satire-ironie.jpg',alt:'Zwei Papiermasken auf einem Bücherstapel neben Zeitung, Notizbuch und Tee'},
  'deutlich-sprechen':{file:'deutlich-sprechen.jpg',alt:'Taschenspiegel, Smartphone-Aufnahme, Wasserglas und Skizzen von Lippenformen auf einem Holztisch'},
  etikette:{file:'etikette.jpg',alt:'Festlich gedeckter Tisch mit Suppenschale, Besteck und Serviette'},
};
const guideSlugFromPath = (path: string) => path.split('/')[2] ?? '';
export function guideImage(slug: string) {
  const image = guideImages[slug];
  return image ? {src:`/ratgeber/${image.file}`,url:`${guideSite}/ratgeber/${image.file}`,alt:image.alt,width:1200,height:630} : undefined;
}
export const guideTitle = (title: string) => {
  const full = `${title} | Paulik & Reisch`;
  return full.length <= 60 ? full : title;
};
export function guideMetadata(title: string, description: string, path: string, article = false): Metadata {
  const image = guideImage(guideSlugFromPath(path));
  const fallback = {url:`${guideSite}/hero-ab/hero-01-papier.jpg`,alt:'Hallo Welt – Satire von Paulik & Reisch',width:2100,height:900};
  const og = image ?? fallback;
  return {
    title:{absolute:guideTitle(title)}, description,
    alternates:{canonical:path}, robots:{index:true,follow:true,'max-image-preview':'large'},
    openGraph:{title,description,url:`${guideSite}${path}`,type:article?'article':'website',locale:'de_DE',siteName:'Paulik & Reisch',images:[{url:og.url,alt:og.alt,width:og.width,height:og.height}]},
    twitter:{card:'summary_large_image',title,description,images:[og.url]},
  };
}
export function guideBreadcrumbs(items: {name:string;path:string}[]) {
  return {'@type':'BreadcrumbList',itemListElement:items.map((item,index)=>({'@type':'ListItem',position:index+1,name:item.name,item:`${guideSite}${item.path}`}))};
}
export function guideSchema(pillar: GuidePillar, article?: GuideArticle, articles: GuideArticle[] = []) {
  const path = `/ratgeber/${pillar.slug}${article?`/${article.slug}`:''}`;
  const url = `${guideSite}${path}`;
  const title = article?.title ?? pillar.title;
  const description = article?.description ?? pillar.description;
  const breadcrumbs = [{name:'Startseite',path:'/'},{name:'Ratgeber',path:'/ratgeber'},{name:pillar.title,path:`/ratgeber/${pillar.slug}`}];
  if(article) breadcrumbs.push({name:article.title,path});
  const faq = article?.faqs ?? pillar.faqs ?? [];
  const image = guideImage(pillar.slug);
  const imageNode = image ? {'@type':'ImageObject','@id':`${url}#primaryimage`,url:image.url,contentUrl:image.url,width:image.width,height:image.height,caption:image.alt,inLanguage:'de-DE'} : undefined;
  return {'@context':'https://schema.org','@graph':[
    publisher,
    {'@type':article?'WebPage':'CollectionPage','@id':`${url}#webpage`,url,name:title,description,inLanguage:'de-DE',isPartOf:{'@id':`${guideSite}/ratgeber#collection`},...(imageNode?{primaryImageOfPage:{'@id':imageNode['@id']}}:{}),mainEntity:{'@id':`${url}${article?'#article':'#topics'}`}},
    guideBreadcrumbs(breadcrumbs),
    ...(imageNode?[imageNode]:[]),
    article ? {'@type':'Article','@id':`${url}#article`,url,headline:title,description,inLanguage:'de-DE',dateModified:guideRevision,...(imageNode?{image:{'@id':imageNode['@id']}}:{}),mainEntityOfPage:{'@id':`${url}#webpage`},author:publisher,publisher,articleSection:pillar.title}
      : {'@type':'ItemList','@id':`${url}#topics`,numberOfItems:articles.length,itemListElement:articles.map((item,index)=>({'@type':'ListItem',position:index+1,name:item.title,url:`${url}/${item.slug}`}))},
    ...(faq.length?[{'@type':'FAQPage','@id':`${url}#fragen`,isPartOf:{'@id':`${url}#webpage`},mainEntity:faq.map(item=>({'@type':'Question',name:item.question,acceptedAnswer:{'@type':'Answer',text:item.answer}}))}]:[]),
  ]};
}
export const serializeGuideSchema = (value: unknown) => JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
