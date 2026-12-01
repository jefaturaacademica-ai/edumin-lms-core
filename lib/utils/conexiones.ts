/**
 * Utilidad para registrar y calcular la última conexión de los usuarios en `profiles`.
 */

export async function registrarConexionUsuario(
  admin: any,
  profile: any,
  origen: string = 'Aula virtual',
  _userAgent?: string | null
): Promise<void> {
  if (!profile?.id) return;

  try {
    let ultimaCon = profile.ultima_conexion;

    if (ultimaCon === undefined) {
      const { data: conData, error: conErr } = await admin
        .from('profiles')
        .select('ultima_conexion')
        .eq('id', profile.id)
        .maybeSingle();
      if (conErr) return; // Columna aún no migrada
      ultimaCon = conData?.ultima_conexion ?? null;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const lastMs = ultimaCon ? new Date(ultimaCon).getTime() : 0;

    // Evitar escrituras repetidas en consultas frecuentes del aula virtual (ventana de 15 min)
    const minIntervalMs = origen === 'Inicio de sesión' ? 60 * 1000 : 15 * 60 * 1000;
    if (lastMs && !isNaN(lastMs) && now.getTime() - lastMs < minIntervalMs) {
      return;
    }

    const { error } = await admin
      .from('profiles')
      .update({ ultima_conexion: nowIso })
      .eq('id', profile.id);

    if (error && !error.message?.includes('ultima_conexion')) {
      console.warn('Advertencia registrando conexión:', error.message);
    }
  } catch {
    // Silencioso si la migración aún no se ha aplicado en Supabase
  }
}

export function calcularDiasInactivo(ultimaConexion?: string | null): number | null {
  if (!ultimaConexion) return null;
  const ts = new Date(ultimaConexion).getTime();
  if (isNaN(ts)) return null;
  const diff = Date.now() - ts;
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}
