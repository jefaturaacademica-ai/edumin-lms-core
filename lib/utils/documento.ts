export type TipoDocumento = 'DNI' | 'CE' | 'PASAPORTE' | 'OTRO';

export function normalizarTipoDocumento(tipo?: string | null): TipoDocumento {
  const valor = String(tipo || '').trim().toUpperCase();
  if (valor === 'CE' || valor.includes('EXTRANJER')) return 'CE';
  if (valor === 'PASAPORTE' || valor === 'PASSPORT') return 'PASAPORTE';
  if (valor === 'OTRO' || valor === 'OTHER') return 'OTRO';
  return 'DNI';
}

export function filtrarNumeroDocumento(valor: string, tipo: string): string {
  const tipoNormalizado = normalizarTipoDocumento(tipo);
  if (tipoNormalizado === 'DNI' || tipoNormalizado === 'CE') return valor.replace(/\D/g, '');
  if (tipoNormalizado === 'PASAPORTE') return valor.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
  return valor.replace(/[\r\n]/g, '').slice(0, 30);
}

export function validarNumeroDocumento(valor: string, tipo: string): string | null {
  const tipoNormalizado = normalizarTipoDocumento(tipo);
  if (tipoNormalizado === 'DNI' && !/^\d{8}$/.test(valor)) return 'El DNI debe contener exactamente 8 dígitos.';
  if (tipoNormalizado === 'CE' && !/^\d{6,12}$/.test(valor)) return 'El carné de extranjería debe contener entre 6 y 12 dígitos.';
  if (tipoNormalizado === 'PASAPORTE' && !/^[A-Z0-9-]{5,20}$/.test(valor)) return 'El pasaporte debe contener entre 5 y 20 letras, números o guiones.';
  if (tipoNormalizado === 'OTRO' && !/^.{2,30}$/.test(valor)) return 'El documento debe contener entre 2 y 30 caracteres.';
  return null;
}

export function formatearDocumentoOficial(tipo?: string | null, numero?: string | null): string {
  const num = String(numero || '').trim();
  if (!num) return '';
  const tipoNorm = normalizarTipoDocumento(tipo);
  const label = tipoNorm === 'PASAPORTE' ? 'Pasaporte' : tipoNorm === 'OTRO' ? 'Otro' : tipoNorm;
  return `${label} - ${num}`;
}
