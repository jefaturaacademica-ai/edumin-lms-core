import { resolverTabInicial } from '@/lib/utils/tabSlug';
import AdminDashboard360 from './AdminDashboardClient';

const ALLOWED_TABS = ['analitica', 'tesoreria'] as const;

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialTab = resolverTabInicial(params?.tab, 'analitica', ALLOWED_TABS);
  return <AdminDashboard360 initialTab={initialTab} />;
}
