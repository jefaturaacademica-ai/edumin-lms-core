-- Normalize historic payment names in the receipt JSON stored in pagos.metodo,
-- along with any legacy plain-text payment methods.
UPDATE public.pagos
SET metodo = CASE
  WHEN BTRIM(metodo) ~* '^Transferencia BCP$' THEN 'Transferencia bancaria'
  WHEN BTRIM(metodo) ~* '^Tarjeta BBVA( / Interbank)?$' THEN 'Tarjeta de débito'
  WHEN BTRIM(metodo) ~* '^Tarjeta Interbank$' THEN 'Tarjeta de débito'
  WHEN BTRIM(metodo) ~* '^Efectivo en caja$' THEN 'Efectivo'
  ELSE REGEXP_REPLACE(
    REGEXP_REPLACE(
      REGEXP_REPLACE(
        REGEXP_REPLACE(metodo,
          '(("metodo"|"metodo_pago")\s*:\s*")Transferencia BCP(")',
          '\1Transferencia bancaria\3', 'gi'),
        '(("metodo"|"metodo_pago")\s*:\s*")Tarjeta BBVA( / Interbank)?(")',
        '\1Tarjeta de débito\4', 'gi'),
      '(("metodo"|"metodo_pago")\s*:\s*")Tarjeta Interbank(")',
      '\1Tarjeta de débito\3', 'gi'),
    '(("metodo"|"metodo_pago")\s*:\s*")Efectivo en caja(")',
    '\1Efectivo\3', 'gi')
END
WHERE metodo ~* 'Transferencia BCP|Tarjeta BBVA|Tarjeta Interbank|Efectivo en caja';
