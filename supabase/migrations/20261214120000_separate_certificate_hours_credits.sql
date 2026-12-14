-- Keep academic hours and credits in their dedicated columns while preserving existing values.
UPDATE public.certificaciones
SET
  creditos = COALESCE(
    NULLIF(BTRIM(creditos), ''),
    (REGEXP_MATCH(horas_lectivas, '(\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b.*)$', 'i'))[1]
  ),
  horas_lectivas = BTRIM(REGEXP_REPLACE(
    horas_lectivas,
    '\s+y\s+\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b.*$',
    '',
    'i'
  ))
WHERE horas_lectivas ~* '\s+y\s+\d+(?:[.,]\d+)?\s+cr[eé]ditos?\b';
