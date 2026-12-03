USE semarnat_archivistico_academico_2026;

CREATE TABLE IF NOT EXISTS configuracion_ubicaciones_fisicas (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  salas JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO configuracion_ubicaciones_fisicas (id,salas) VALUES (1,JSON_ARRAY());
