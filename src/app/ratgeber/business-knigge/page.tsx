import { GuidePillarPage } from '@/components/ratgeber/guide-page';
import { getGuidePillar } from '@/lib/ratgeber/registry';
import { guideMetadata } from '@/lib/ratgeber/seo';
const pillar = getGuidePillar('business-knigge')!;
export const metadata = guideMetadata(pillar.title,pillar.description,'/ratgeber/business-knigge');
export default function Page(){ return <GuidePillarPage pillar={pillar}/>; }
