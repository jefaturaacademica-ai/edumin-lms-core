/**
 * Resuelve la pestaña inicial en el servidor a partir de `searchParams`
 * para evitar el parpadeo de la primera pestaña al recargar la página (F5).
 */
export function resolverTabInicial<T extends string>(
  rawParam: string | string[] | undefined,
  defaultTab: T,
  allowedTabs: readonly T[]
): T {
  const val = Array.isArray(rawParam) ? rawParam[0] : rawParam;
  if (val && (allowedTabs as readonly string[]).includes(val)) {
    return val as T;
  }
  return defaultTab;
}
