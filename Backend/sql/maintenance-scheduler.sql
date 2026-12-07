-- Instalar una sola vez en la base de datos de SEMARNAT, tras verificar el respaldo.
-- No modifica tablas existentes ni inicia tareas automáticamente.
CREATE TABLE IF NOT EXISTS mantenimiento_programas (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
 nombre VARCHAR(100) NOT NULL,
 intervalo_dias SMALLINT UNSIGNED NOT NULL,
 antiguedad_dias SMALLINT UNSIGNED NOT NULL,
 siguiente_utc DATETIME NOT NULL,
 habilitado TINYINT(1) NOT NULL DEFAULT 0,
 creado_por BIGINT UNSIGNED NOT NULL,
 creado_utc DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (id),
 KEY ix_mantenimiento_pendiente (habilitado,siguiente_utc,id),
 CONSTRAINT chk_mant_intervalo CHECK (intervalo_dias IN (1,7,30)),
 CONSTRAINT chk_mant_antiguedad CHECK (antiguedad_dias IN (30,60,90,180,365))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS mantenimiento_ejecuciones (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
 programa_id BIGINT UNSIGNED NOT NULL,
 programada_utc DATETIME NOT NULL,
 inicio_utc DATETIME NOT NULL,
 fin_utc DATETIME NULL,
 estado ENUM('EN_CURSO','COMPLETADA','PARCIAL','FALLIDA','INTERRUMPIDA') NOT NULL,
 resumen JSON NULL,
 PRIMARY KEY (id),
 UNIQUE KEY uq_mant_ejecucion (programa_id,programada_utc),
 KEY ix_mant_estado (estado),
 CONSTRAINT fk_mant_ejecucion_programa FOREIGN KEY (programa_id) REFERENCES mantenimiento_programas(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
