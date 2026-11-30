import { resolverTabInicial } from '@/lib/utils/tabSlug';
import AlumnosRiesgoPage from './AlumnosRiesgoClient';

const ALLOWED_TABS = ['todos', 'deuda', 'bloqueado'] as const;

export default async function AlumnosRiesgoRoutePage({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialTab = resolverTabInicial(params?.filtro, 'todos', ALLOWED_TABS);
  return <AlumnosRiesgoPage initialTab={initialTab} />;
}
