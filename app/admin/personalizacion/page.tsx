import { resolverTabInicial } from '@/lib/utils/tabSlug';
import PersonalizacionClient from './PersonalizacionClient';

const ALLOWED_TABS = ['login', 'portada'] as const;

export default async function PersonalizacionPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialTab = resolverTabInicial(params?.tab, 'login', ALLOWED_TABS);
  return <PersonalizacionClient initialTab={initialTab} />;
}
