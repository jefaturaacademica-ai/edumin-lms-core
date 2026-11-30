import { resolverTabInicial } from '@/lib/utils/tabSlug';
import CertificacionesAdminPage from './CertificacionesClient';

const ALLOWED_TABS = ['emitidos', 'modelos', 'editor', 'cip', 'emision'] as const;

export default async function CertificacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialTab = resolverTabInicial(params?.tab, 'emitidos', ALLOWED_TABS);
  return <CertificacionesAdminPage initialTab={initialTab} />;
}
