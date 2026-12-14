export const METODOS_PAGO = [
  'Yape / Plin',
  'Transferencia bancaria',
  'Tarjeta de débito',
  'Tarjeta de crédito',
  'Efectivo',
] as const;

export type MetodoPago = (typeof METODOS_PAGO)[number];

export function normalizarMetodoPago(metodo?: string | null): MetodoPago | null {
  const valor = String(metodo || '').trim();
  const aliases: Record<string, MetodoPago> = {
    yape: 'Yape / Plin',
    plin: 'Yape / Plin',
    'yape/plin': 'Yape / Plin',
    'transferencia bcp': 'Transferencia bancaria',
    'transferencia bancaria bcp': 'Transferencia bancaria',
    'tarjeta bbva / interbank': 'Tarjeta de débito',
    'tarjeta bbva': 'Tarjeta de débito',
    'tarjeta interbank': 'Tarjeta de débito',
    'tarjeta de débito bbva': 'Tarjeta de débito',
    'tarjeta de débito interbank': 'Tarjeta de débito',
    'efectivo en caja': 'Efectivo',
    'efectivo caja': 'Efectivo',
  };
  if ((METODOS_PAGO as readonly string[]).includes(valor)) return valor as MetodoPago;
  return aliases[valor.toLocaleLowerCase('es-PE')] || null;
}
