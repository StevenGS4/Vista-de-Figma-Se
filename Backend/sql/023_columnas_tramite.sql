USE semarnat_archivistico_academico_2026;

CREATE TABLE IF NOT EXISTS usuario_columnas_tramite (
 usuario_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 anchos JSON NOT NULL,
 FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
