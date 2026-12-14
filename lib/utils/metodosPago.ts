export const METODOS_PAGO = [
  'Yape / Plin',
  'Transferencia bancaria',
  'Tarjeta de débito',
  'Tarjeta de crédito',
  'Efectivo en caja',
] as const;

export type MetodoPago = (typeof METODOS_PAGO)[number];

export function normalizarMetodoPago(metodo?: string | null): MetodoPago | null {
  const valor = String(metodo || '').trim();
  const aliases: Record<string, MetodoPago> = {
    'Transferencia BCP': 'Transferencia bancaria',
    'Tarjeta BBVA / Interbank': 'Tarjeta de débito',
    'Tarjeta BBVA': 'Tarjeta de débito',
    'Tarjeta Interbank': 'Tarjeta de débito',
    'Efectivo en Caja': 'Efectivo en caja',
  };
  if ((METODOS_PAGO as readonly string[]).includes(valor)) return valor as MetodoPago;
  return aliases[valor] || null;
}
