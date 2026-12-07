# SEMARNAT — Respaldos y recuperación de MySQL

## Alcance y puesta en servicio
El panel de Administración > Mantenimiento > Respaldos y recuperación requiere infraestructura aprobada. El servicio web nativo de Render no tiene actualmente un disco persistente; no utilizar su sistema de archivos efímero como destino. No se incluye una migración SQL nueva ni se crea almacenamiento, claves o cuentas automáticamente.

1. Provisionar un destino persistente privado independiente del volumen de datos de MySQL (por ejemplo, un disco del servicio web, con una copia adicional en otro proveedor o almacenamiento institucional). Revisar costo, cuotas, permisos, retención y efectos del disco sobre los despliegues. Usar un subdirectorio propiedad de la cuenta del servicio, permisos 0700; nunca dentro del repositorio, /tmp, /var/tmp ni /var/lib/mysql. El indicador de persistencia es una declaración del operador, no una comprobación del proveedor.
2. Instalar y comprobar un cliente Oracle MySQL 8 compatible con el servidor y sus opciones de mysqldump, con ruta absoluta. En Render nativo se necesita un mecanismo de instalación soportado o migrar esta operación a un servicio dedicado; no se presupone que mysqldump esté instalado.
3. Crear una cuenta exclusiva de respaldo con los permisos mínimos necesarios para exportar TODA la base de datos, vistas, triggers, rutinas y eventos. Consultar los requisitos para la versión real: SELECT, SHOW VIEW, TRIGGER, EVENT y acceso a definiciones de rutinas (SHOW_ROUTINE según corresponda). No otorgar privilegios de escritura sobre registros de la aplicación. Validar cobertura de todos los objetos mediante una restauración de prueba. No usar root ni enviar secretos por chat.
4. Generar una clave aleatoria de 32 bytes con un generador criptográfico y guardarla en el gestor de secretos de la institución. Por ejemplo, en una terminal privada: `openssl rand -base64 32`. Conservar una copia de recuperación de la clave por separado, con acceso controlado. No guardarla en GitHub ni en los archivos de respaldo.
5. Configurar estas variables de entorno en el servicio que ejecutará el respaldo:
   - SEMARNAT_BACKUP_DIR: ruta absoluta del directorio persistente privado.
   - SEMARNAT_BACKUP_PERSISTENT=true: solo después de verificar que el destino es realmente persistente.
   - SEMARNAT_MYSQLDUMP: ruta absoluta del ejecutable MySQL compatible.
   - SEMARNAT_BACKUP_DB_USER y SEMARNAT_BACKUP_DB_PASSWORD: cuenta exclusiva.
   - SEMARNAT_BACKUP_KEY: clave base64 de 32 bytes.
   - SEMARNAT_BACKUP_SSL_MODE: REQUIRED (predeterminado). PREFERRED solo tras evaluar la red privada y sus riesgos; no garantiza cifrado de la conexión. La verificación estricta de identidad TLS requiere configuración especializada adicional.
   - Se reutilizan DB_HOST, DB_PORT y DB_NAME de la aplicación, no la contraseña de la cuenta operativa.
6. Desplegar, comprobar requisitos en el panel, generar una primera copia manual y verificarla. Descargar el archivo cifrado y conservar una copia externa; hacer una restauración aislada antes de activar el respaldo diario.

## Garantías y límites
El formato SMBACK1 contiene metadatos autenticados, SQL comprimido gzip y cifrado AES-256-GCM. Solo se publica una copia tras finalizar mysqldump con éxito y verificar autenticación y descompresión. Se usa un archivo de opciones temporal privado, sin contraseña en la línea de comandos. Se limita cada archivo cifrado a 1 GiB y se reserva aproximadamente 256 MiB libres en el destino; el límite se revisa antes y durante la escritura, no sustituye cuotas del proveedor. Tiempo máximo del proceso de exportación: 15 minutos. Se coordinan diagnósticos, ANALYZE y respaldos con el mismo bloqueo MySQL; no impide cambios de esquema realizados fuera de estos mecanismos. Evitar DDL durante el respaldo. Se rechazan tablas no InnoDB. La coherencia de los datos transaccionales depende de las condiciones de mysqldump --single-transaction. El respaldo no contiene usuarios/grants del servidor MySQL, variables de Render, secretos, binlogs, archivos fuera de MySQL ni código del repositorio. Los definidores de vistas/rutinas/eventos deben revisarse en la recuperación.

Los respaldos incluyen información sensible, incluso hashes de contraseñas y sesiones. Solo administradores pueden solicitar o descargar copias cifradas; no existe una ruta para descargar SQL plano ni restaurar producción. Los intentos y política se registran en el directorio persistente; las acciones manuales se registran en auditoría, y se intenta registrar el resultado. La verificación no certifica que un SQL pueda importarse ni que las aplicaciones funcionen. El historial muestra hasta las 50 copias más recientes y la última operación; no elimina archivos. Si el proceso se interrumpe, revisar archivos .partial y su espacio con un técnico antes de limpiar. No reutilizar una clave para otros fines. Planificar rotación y conservar claves anteriores con su catálogo de copias. No se expone la clave por API.

El horario automático se expresa en UTC y se comprueba cada minuto mientras el servicio está disponible; reclama un intento por fecha UTC después de la hora indicada, evita repetición acumulada y no reintenta automáticamente un fallo de esa fecha. Conservar espacio y alertar ante fallos; la programación no equivale a alta disponibilidad. Pausar no elimina copias. No se activa por defecto.

## Recuperación de prueba (fuera de producción)
Utilizar una estación o instancia separada, almacenamiento cifrado, permisos restrictivos y suficiente espacio. Descargar el archivo .smbak. Cargar la clave correspondiente al respaldo en el entorno privado sin mostrarla. Con Node compatible y el repositorio en un entorno de recuperación:
```sh
node Backend/scripts/recover-backup.mjs verify copia.smbak
node Backend/scripts/recover-backup.mjs extract copia.smbak recuperacion.sql
```
La extracción comprueba autenticación y no sobrescribe el destino; el SQL temporal se elimina si falla. El comando no se conecta a ninguna base de datos. La huella SHA-256 permite cotejar copias, pero no sustituye la autenticación criptográfica.

Después, un DBA debe crear una instancia MySQL aislada y vacía con EVENT_SCHEDULER desactivado, credenciales distintas y sin rutas hacia producción. Comprobar versión, collation, definidores y requisitos de la aplicación. Inspeccionar el SQL, importar usando el cliente mysql contra ese destino confirmado (nunca contra la dirección de producción), validar conteos de tablas y registros, claves foráneas, procedimientos, vistas, triggers, expedientes y flujos por rol. Deshabilitar sesiones restauradas antes de dar acceso a un sistema recuperado. Registrar resultados y tiempo de recuperación. No ejecutar rutinas de limpieza/prueba ni eventos importados sin revisión. El SQL extraído contiene datos sensibles: custodiar y eliminar de manera autorizada al concluir.

Para un incidente real, coordinar con responsables institucionales, detener escrituras de forma controlada, preservar la base dañada y recuperar primero en una instancia nueva. Solo tras comprobar datos y flujos, autorizar el cambio de servicio. No hay botón de restauración directa ni política de borrado automática. Render desaconseja restaurar un disco de MySQL como procedimiento de recuperación.

## Continuidad de largo plazo
Aplicar 3-2-1: producción y dos copias, al menos dos medios/dominios de fallo y una copia externa; considerar una copia inmutable. Una copia diaria exitosa puede apoyar un objetivo de pérdida máxima (RPO) de 24 h, no garantiza ese objetivo si hay fallos o copias externas atrasadas. Para recuperación a un instante concreto se requiere un diseño adicional de binlogs y pruebas. Medir RTO mediante simulacros trimestrales. Mantener manifiestos, fechas, versiones, claves, procedimientos, código y configuración (secretos por separado). Definir retención autorizada, revisión de capacidad, alertas de copias fallidas y migración tecnológica periódica. No esperar 50 años sin actualizaciones.

## Futuro: documentos digitales e IA (no implementado)
Mantener documentos originales grandes en almacenamiento de objetos separado de MySQL, con claves de objeto, versiones, tamaños, hashes, tipo MIME, permisos y relación con el expediente. Versionar/retener originales según política. Mantener metadatos, estado de procesamiento, modelo y versión de resumen en MySQL; no almacenar secretos de IA ni confiar en resúmenes como sustituto del original. Diseñar manifiestos de respaldo coordinados con referencias a versiones inmutables de objetos, comprobaciones de existencia e integridad, copias externas y pruebas de recuperación de ambas capas. Considerar OCR y escaneo antimalware, controles de acceso y privacidad antes de transmitir documentos a una API de IA. No enviar datos institucionales a terceros sin autorización. No se crean tablas de archivos, rutas de carga, servicios de IA ni cuentas externas en esta intervención.

Referencias:
- https://render.com/docs/disks
- https://render.com/docs/deploy-mysql
- https://dev.mysql.com/doc/refman/8.0/en/mysqldump.html
