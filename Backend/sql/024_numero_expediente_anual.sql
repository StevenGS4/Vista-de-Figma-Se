USE semarnat_archivistico_academico_2026;

-- Reemplaza índices antiguos que comparan el número sin el año.
-- Una sola operación ALTER conserva los índices anteriores si hay datos incompatibles.
SET @limite_anterior = @@SESSION.group_concat_max_len;
SET SESSION group_concat_max_len = 16384;

SELECT GROUP_CONCAT(CONCAT('DROP INDEX `', REPLACE(INDEX_NAME, '`', '``'), '`')
                    ORDER BY INDEX_NAME SEPARATOR ', ')
INTO @indices_anteriores
FROM (
  SELECT INDEX_NAME
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'expedientes'
    AND NON_UNIQUE = 0 AND INDEX_NAME <> 'PRIMARY'
  GROUP BY INDEX_NAME
  HAVING COUNT(*) = COUNT(CASE WHEN COLUMN_NAME IN ('inventario_id', 'serie_id', 'numero_expediente') THEN 1 END)
     AND COUNT(CASE WHEN COLUMN_NAME = 'numero_expediente' THEN 1 END) = 1
) AS indices;

SELECT COUNT(*) INTO @tiene_indice_anual
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'expedientes'
  AND INDEX_NAME = 'uq_expediente_numero_anual';

SET @cambio_anual = IF(@tiene_indice_anual > 0, '',
  'ADD COLUMN anio_numero_expediente CHAR(4) GENERATED ALWAYS AS (
     CASE WHEN deleted_at IS NULL
          THEN COALESCE(RIGHT(NULLIF(codigo_clasificacion, ''''), 4), CAST(YEAR(apertura) AS CHAR(4)))
     END
   ) STORED,
   ADD UNIQUE INDEX uq_expediente_numero_anual (inventario_id, numero_expediente, anio_numero_expediente)');

SET @cambios = CONCAT_WS(', ', @indices_anteriores, NULLIF(@cambio_anual, ''));
SET @sentencia = IF(@cambios = '', 'SELECT ''El índice anual ya está aplicado'' AS resultado',
  CONCAT('ALTER TABLE expedientes ', @cambios));
PREPARE migracion_024 FROM @sentencia;
EXECUTE migracion_024;
DEALLOCATE PREPARE migracion_024;
SET SESSION group_concat_max_len = @limite_anterior;

SHOW INDEX FROM expedientes WHERE Key_name = 'uq_expediente_numero_anual';
