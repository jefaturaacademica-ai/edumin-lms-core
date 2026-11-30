import { resolverTabInicial } from '@/lib/utils/tabSlug';
import AdminExamenesPage from './ExamenesClient';

const ALLOWED_TABS = ['banco', 'configuracion'] as const;

export default async function ExamenesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialTab = resolverTabInicial(params?.tab, 'banco', ALLOWED_TABS);
  return <AdminExamenesPage initialTab={initialTab} />;
}
