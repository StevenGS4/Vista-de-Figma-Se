USE semarnat_archivistico_academico_2026;

-- Conserva el orden lógico y la clave que tenía una fila al ir a papelera.
-- Los registros existentes se inicializan al operar sobre su inventario o serie.
DROP PROCEDURE IF EXISTS migrar_orden_papelera_025;
DELIMITER $$
CREATE PROCEDURE migrar_orden_papelera_025()
BEGIN
 IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='expedientes' AND COLUMN_NAME='orden_tramite') THEN
   ALTER TABLE expedientes
    ADD COLUMN orden_tramite BIGINT UNSIGNED NULL,
    ADD COLUMN orden_clave_tramite BIGINT UNSIGNED NULL,
    ADD COLUMN clave_papelera_tramite VARCHAR(110) NULL;
 END IF;
END$$
DELIMITER ;
CALL migrar_orden_papelera_025();
DROP PROCEDURE migrar_orden_papelera_025;
