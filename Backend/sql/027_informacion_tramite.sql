USE semarnat_archivistico_academico_2026;

SET @titulos_sql = IF(EXISTS(
 SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
 AND TABLE_NAME='usuarios' AND COLUMN_NAME='tratamiento'
), 'SELECT 1', 'ALTER TABLE usuarios ADD COLUMN tratamiento VARCHAR(120) NULL');
PREPARE agregar_tratamiento FROM @titulos_sql;
EXECUTE agregar_tratamiento;
DEALLOCATE PREPARE agregar_tratamiento;

CREATE TABLE IF NOT EXISTS configuracion_archivo_tramite (
 id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
 contenido JSON NOT NULL
);
