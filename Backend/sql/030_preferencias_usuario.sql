USE semarnat_archivistico_academico_2026;

CREATE TABLE IF NOT EXISTS preferencias_usuario (
  usuario_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  preferencias JSON NOT NULL,
  CONSTRAINT fk_preferencias_usuario FOREIGN KEY (usuario_id)
    REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
