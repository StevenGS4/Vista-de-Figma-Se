USE semarnat_archivistico_academico_2026;

CREATE TABLE IF NOT EXISTS expedientes_acceso_bloqueado (
  expediente_id BIGINT UNSIGNED NOT NULL,
  usuario_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (expediente_id, usuario_id),
  FOREIGN KEY (expediente_id) REFERENCES expedientes(id) ON DELETE CASCADE,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
