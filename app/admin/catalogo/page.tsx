import { resolverTabInicial } from '@/lib/utils/tabSlug';
import CatalogoAdminPage from './CatalogoClient';

const ALLOWED_TABS = ['diplomados', 'cursos', 'talleres'] as const;

export default async function CatalogoPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialTab = resolverTabInicial(params?.tab, 'diplomados', ALLOWED_TABS);
  return <CatalogoAdminPage initialTab={initialTab} />;
}
