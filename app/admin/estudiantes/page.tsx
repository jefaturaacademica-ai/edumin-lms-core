import { resolverTabInicial } from '@/lib/utils/tabSlug';
import AdminEstudiantesPage from './EstudiantesClient';

const ALLOWED_TABS = ['directorio', 'nuevo', 'masivo', 'solicitudes'] as const;

export default async function EstudiantesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialTab = resolverTabInicial(params?.tab, 'directorio', ALLOWED_TABS);
  return <AdminEstudiantesPage initialTab={initialTab} />;
}
