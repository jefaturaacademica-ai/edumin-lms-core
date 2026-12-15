/**
 * Utilidad institucional para gestión de correlativos únicos de pagarés EDUMIN.
 * Formato oficial único: YYYY-XXXXXXX (ej: 2026-0000001, 2026-0000002)
 */

export function parsearCorrelativoPagare(
  pagareStr: string | null | undefined,
  anioObjetivo?: number
): number | null {
  if (!pagareStr || typeof pagareStr !== 'string') return null;
  const match = pagareStr.trim().match(/^(\d{4})-(\d+)$/);
  if (!match) return null;

  const anio = parseInt(match[1], 10);
  const num = parseInt(match[2], 10);
  if (anioObjetivo && anio !== anioObjetivo) return null;
  if (isNaN(num) || num <= 0) return null;
  return num;
}

export function formatearNroPagare(numero: number, anio: number = new Date().getFullYear()): string {
  const correlativo = Math.max(1, numero);
  const pad = String(correlativo).padStart(7, '0');
  return `${anio}-${pad}`;
}

export function obtenerSiguientePagare(
  pagosRegistrados: any[] = [],
  auditLogs: any[] = [],
  anio: number = new Date().getFullYear()
): string {
  let maxCorrelativo = 0;

  const evaluar = (valor: any) => {
    const num = parsearCorrelativoPagare(valor, anio);
    if (num && num > maxCorrelativo) {
      maxCorrelativo = num;
    }
  };

  pagosRegistrados.forEach((pago) => {
    if (!pago) return;
    evaluar(pago.nro_pagare);

    const rawDetalle = pago.detalle_financiero ?? pago.metodo;
    if (typeof rawDetalle === 'string' && (rawDetalle.startsWith('PAGARE_') || rawDetalle.startsWith('CREDITO_'))) {
      try {
        const jsonStr = rawDetalle.substring(rawDetalle.indexOf('|') + 1).trim();
        const parsed = JSON.parse(jsonStr);
        evaluar(parsed?.nro_pagare);
      } catch {
        // ignore JSON parse error
      }
    }
  });

  auditLogs.forEach((log) => {
    evaluar(log?.detalles?.nro_pagare);
  });

  return formatearNroPagare(maxCorrelativo + 1, anio);
}
