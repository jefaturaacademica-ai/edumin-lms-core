import fs from 'fs';
import path from 'path';
import { unstable_noStore as noStore } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { 
  type ModoLoginContenido, 
  type LoginBannerConfig, 
  type PlantillaLogin,
  PLANTILLAS_PREDEFINIDAS 
} from '@/lib/types/loginBanner';

export type { ModoLoginContenido, LoginBannerConfig, PlantillaLogin };
export { PLANTILLAS_PREDEFINIDAS };

const CONFIG_FILE_PATH = path.join(process.cwd(), 'lib', 'data', 'loginBannerConfig.json');

const DEFAULT_CONFIG: LoginBannerConfig = {
  modo: 'contactos',
  tituloCampana: 'Canales de soporte institucional',
  htmlPersonalizado: '',
  fechaActualizacion: new Date().toISOString()
};

/**
 * Obtiene la configuración activa del login desde Supabase o archivo local
 */
export async function obtenerConfiguracionLogin(): Promise<LoginBannerConfig> {
  noStore();
  // 1. Intentar desde Supabase Storage (bucket configuraciones) sin caché
  try {
    const admin = createAdminClient();
    const { data: signed } = await admin.storage
      .from('configuraciones')
      .createSignedUrl('login-banner-config.json', 60);

    if (signed?.signedUrl) {
      const res = await fetch(`${signed.signedUrl}&cb=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const parsed = await res.json();
        if (parsed && typeof parsed === 'object') {
          return { ...DEFAULT_CONFIG, ...(parsed as LoginBannerConfig) };
        }
      }
    }

    const { data, error } = await admin.storage
      .from('configuraciones')
      .download('login-banner-config.json');

    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        return { ...DEFAULT_CONFIG, ...(parsed as LoginBannerConfig) };
      }
    }
  } catch {
    // Fallback local si aún no existe en Storage
  }

  // 2. Fallback persistente a archivo local
  try {
    if (fs.existsSync(CONFIG_FILE_PATH)) {
      const raw = fs.readFileSync(CONFIG_FILE_PATH, 'utf-8');
      return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    }
  } catch (err) {
    console.error('Error leyendo loginBannerConfig.json:', err);
  }

  return DEFAULT_CONFIG;
}

/**
 * Guarda la configuración en Supabase y sincroniza con el archivo local
 */
export async function guardarConfiguracionLogin(config: LoginBannerConfig): Promise<boolean> {
  const configFinal: LoginBannerConfig = {
    ...config,
    fechaActualizacion: new Date().toISOString()
  };

  // 1. Guardar en archivo local
  try {
    const dir = path.dirname(CONFIG_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(configFinal, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error escribiendo loginBannerConfig.json:', err);
  }

  // 2. Guardar en Supabase Storage (bucket configuraciones)
  const admin = createAdminClient();
  const payload = Buffer.from(JSON.stringify(configFinal, null, 2), 'utf-8');
  let { error } = await admin.storage
    .from('configuraciones')
    .upload('login-banner-config.json', payload, {
      contentType: 'application/json',
      upsert: true,
      cacheControl: '0',
    });

  if (error && /bucket not found/i.test(error.message || '')) {
    await admin.storage.createBucket('configuraciones', { public: false });
    const retry = await admin.storage
      .from('configuraciones')
      .upload('login-banner-config.json', payload, {
        contentType: 'application/json',
        upsert: true,
        cacheControl: '0',
      });
    error = retry.error;
  }

  if (error) {
    console.error('Error guardando login-banner-config.json en Storage:', error);
    return false;
  }
  return true;
}
