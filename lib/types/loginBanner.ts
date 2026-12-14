export type ModoLoginContenido = 'contactos' | 'html' | 'vacio';

export interface CampanaHtmlHistorialItem {
  id: string;
  titulo: string;
  html: string;
  fecha: string;
}

export interface LoginBannerConfig {
  modo: ModoLoginContenido;
  tituloCampana?: string;
  htmlPersonalizado: string;
  fechaActualizacion?: string;
  historial?: CampanaHtmlHistorialItem[];
}

export interface PlantillaLogin {
  id: string;
  nombre: string;
  descripcion: string;
  html: string;
}

export const PLANTILLAS_PREDEFINIDAS: PlantillaLogin[] = [];
