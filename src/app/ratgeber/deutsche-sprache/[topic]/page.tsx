import { notFound } from 'next/navigation';
import { GuideArticlePage } from '@/components/ratgeber/guide-page';
import { getGuidePillar, getGuideArticle, getGuideArticles } from '@/lib/ratgeber/registry';
import { guideMetadata } from '@/lib/ratgeber/seo';
import { activeGuideTitle } from '@/lib/ratgeber/title-test';
const pillar = getGuidePillar('deutsche-sprache')!;
export const dynamicParams = false;
export function generateStaticParams(){return getGuideArticles(pillar.slug).map(article=>({topic:article.slug}));}
// Hourly revalidation lets the title phases in lib/ratgeber/title-test.ts switch on their date.
export const revalidate = 3600;
export async function generateMetadata({params}:{params:Promise<{topic:string}>}){
 const {topic}=await params;const article=getGuideArticle(pillar.slug,topic);if(!article)notFound();
 const path='/ratgeber/deutsche-sprache/'+article.slug;
 return guideMetadata(activeGuideTitle(path,article.seoTitle??article.title),article.description,path,true);
}
export default async function Page({params}:{params:Promise<{topic:string}>}){
 const {topic}=await params;const article=getGuideArticle(pillar.slug,topic);if(!article)notFound();
 return <GuideArticlePage pillar={pillar} article={article}/>;
}
