USE semarnat_archivistico_academico_2026;

-- Conserva la llave foránea y el tipo definido en esta instalación.
SELECT IF(IS_NULLABLE='NO', CONCAT('ALTER TABLE usuarios MODIFY COLUMN area_id ',COLUMN_TYPE,' NULL'), 'SELECT 1')
INTO @cambio_area FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='usuarios' AND COLUMN_NAME='area_id';
PREPARE migracion_area FROM @cambio_area;
EXECUTE migracion_area;
DEALLOCATE PREPARE migracion_area;

-- Las nuevas ediciones pueden establecer valor documental técnico.
SELECT COLUMN_TYPE, DATA_TYPE INTO @tipo_valor, @familia_valor
FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
AND TABLE_NAME='expediente_valores' AND COLUMN_NAME='valor';
SET @cambio_valor=IF(@familia_valor='enum' AND LOCATE('''TECNICO''',@tipo_valor)=0,
  CONCAT('ALTER TABLE expediente_valores MODIFY COLUMN valor ',LEFT(@tipo_valor,CHAR_LENGTH(@tipo_valor)-1),',''TECNICO'') NOT NULL'),
  'SELECT 1');
PREPARE migracion_valor FROM @cambio_valor;
EXECUTE migracion_valor;
DEALLOCATE PREPARE migracion_valor;
