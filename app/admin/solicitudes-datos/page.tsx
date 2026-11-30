import { resolverTabInicial } from '@/lib/utils/tabSlug';
import SolicitudesDatosAdminPage from './SolicitudesDatosClient';

const ALLOWED_TABS = ['estudiantes', 'solicitudes'] as const;

export default async function SolicitudesDatosPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialTab = resolverTabInicial(params?.tab, 'estudiantes', ALLOWED_TABS);
  return <SolicitudesDatosAdminPage initialTab={initialTab} />;
}
