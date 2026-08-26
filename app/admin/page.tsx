import { redirect } from 'next/navigation';
import { Dashboard } from '@/components/admin/Dashboard';
import { requireAdmin } from '@/lib/auth';
import { intentDashboard } from '@/lib/intent/service';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'wearIRL — Intent Engine', robots: { index: false, follow: false } };

export default async function AdminPage() {
  const access = await requireAdmin();
  if (!access.allowed) redirect('/admin/sign-in');
  return <Dashboard initial={await intentDashboard(30)} authConfigured={access.configured} />;
}
