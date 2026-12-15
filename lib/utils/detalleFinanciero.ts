/**
 * Helper centralizado para leer y construir el campo `detalle_financiero` (`jsonb` puro en `public.pagos`,
 * con compatibilidad retroactiva para strings legacy `PAGARE_X|{...}`, `CREDITO_X|{...}` y `CARGO_EXTRA|{...}`).
 */

export interface DetalleFinancieroParseado {
  esCargoExtra: boolean;
  data: Record<string, any> | null;
  textoPlano: string | null;
}

export function parsearDetalleFinanciero(raw: any): DetalleFinancieroParseado {
  if (!raw) {
    return { esCargoExtra: false, data: null, textoPlano: null };
  }

  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const tipo = String(raw.tipo || '').toUpperCase();
    const esCargoExtra = tipo === 'CARGO_EXTRA' || Boolean(raw.concepto && !Array.isArray(raw.cuotas));
    return { esCargoExtra, data: raw, textoPlano: null };
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { esCargoExtra: false, data: null, textoPlano: null };

    if (trimmed.startsWith('CARGO_EXTRA|')) {
      const rest = trimmed.slice('CARGO_EXTRA|'.length).trim();
      if (rest.startsWith('{')) {
        try {
          return { esCargoExtra: true, data: JSON.parse(rest), textoPlano: null };
        } catch {
          return { esCargoExtra: true, data: { concepto: rest }, textoPlano: null };
        }
      }
      return { esCargoExtra: true, data: { concepto: rest }, textoPlano: null };
    }

    if (trimmed.startsWith('PAGARE_') || trimmed.startsWith('CREDITO_')) {
      const pipeIdx = trimmed.indexOf('|');
      if (pipeIdx !== -1) {
        try {
          return { esCargoExtra: false, data: JSON.parse(trimmed.slice(pipeIdx + 1).trim()), textoPlano: null };
        } catch {
          return { esCargoExtra: false, data: null, textoPlano: null };
        }
      }
    }

    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        const tipo = String(parsed?.tipo || '').toUpperCase();
        const esCargoExtra = tipo === 'CARGO_EXTRA' || Boolean(parsed?.concepto && !Array.isArray(parsed?.cuotas));
        return { esCargoExtra, data: parsed, textoPlano: null };
      } catch {
        return { esCargoExtra: false, data: null, textoPlano: trimmed };
      }
    }

    return { esCargoExtra: false, data: null, textoPlano: trimmed };
  }

  return { esCargoExtra: false, data: null, textoPlano: null };
}

/**
 * Construye un objeto limpio para guardar en `pagos.detalle_financiero` (`jsonb`),
 * sin campos redundantes (`num_pagare`, `nro_pagare`, `paquete`, `paquete_nombre`, `ultimo_pago`).
 */
export function construirDetallePagare(params: {
  programa?: string | null;
  fecha_compra?: string | null;
  cuotas: string[];
  plan_cuotas?: string[] | null;
  cuotas_recibos?: Record<number, any>;
  fechas_vencimiento?: string[] | null;
  total_pagado: number;
  total_deuda: number;
}): Record<string, any> {
  return {
    tipo: 'PAGARE',
    ...(params.programa ? { programa: params.programa } : {}),
    ...(params.fecha_compra ? { fecha_compra: params.fecha_compra } : {}),
    cuotas: params.cuotas,
    ...(params.plan_cuotas ? { plan_cuotas: params.plan_cuotas } : {}),
    ...(params.cuotas_recibos ? { cuotas_recibos: params.cuotas_recibos } : {}),
    ...(params.fechas_vencimiento ? { fechas_vencimiento: params.fechas_vencimiento } : {}),
    total_pagado: params.total_pagado,
    total_deuda: params.total_deuda,
  };
}

export function construirDetalleCargoExtra(params: {
  concepto: string;
  nro_recibo?: string | null;
  nro_operacion?: string | null;
  metodo_pago?: string | null;
  fecha?: string;
}): Record<string, any> {
  return {
    tipo: 'CARGO_EXTRA',
    concepto: params.concepto,
    ...(params.nro_recibo ? { nro_recibo: params.nro_recibo } : {}),
    ...(params.nro_operacion ? { nro_operacion: params.nro_operacion } : {}),
    ...(params.metodo_pago ? { metodo_pago: params.metodo_pago } : {}),
    fecha: params.fecha || new Date().toISOString(),
  };
}
