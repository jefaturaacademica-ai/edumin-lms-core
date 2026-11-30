import { resolverTabInicial } from '@/lib/utils/tabSlug';
import ConfiguracionRolesPage from './ConfiguracionClient';

const ALLOWED_TABS = ['rbac', 'permisos', 'paquetes', 'simulador', 'login'] as const;

export default async function ConfiguracionPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialTab = resolverTabInicial(params?.tab, 'rbac', ALLOWED_TABS);
  return <ConfiguracionRolesPage initialTab={initialTab} />;
}
