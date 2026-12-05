import { redirect } from 'next/navigation';
import { getWorthaftManagementSession } from '@/lib/worthaft-management-session';
import { WorthaftEditorPage } from './editor-page';

export default async function AdminWorthaftPage() {
  if (!await getWorthaftManagementSession()) redirect('/login');
  return <WorthaftEditorPage />;
}
