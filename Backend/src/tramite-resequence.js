import { codeFor, parseArchiveNumber } from './archive-numbering.js';

// El alias e corresponde al expediente del que se comprueba la reserva.
export const activeTransferExists = `EXISTS (
 SELECT 1 FROM transferencia_expedientes_v link JOIN transferencias t ON t.id=link.transferencia_id
 WHERE link.expediente_id=e.id AND t.estado<>'OBSERVACIONES' AND NOT EXISTS (
  SELECT 1 FROM transferencia_documentos d WHERE d.transferencia_id=t.id AND d.tipo='CANCELACION'
 )
)`;

const byOrder = (a, b) => a.order - b.order || Number(a.row.id) - Number(b.row.id);

export function planRowNumbers(rows) {
 const active = rows.filter(row => !row.deleted_at && !row.inactive)
  .map(row => ({row, order: Number(row.orden_tramite ?? row.consecutivo)})).sort(byOrder);
 return active.map(({row, order}, index) => ({row, order, number: index + 1}));
}

export function planArchiveNumbers(rows, seriesCode, years) {
 const groups = new Map();
 for (const row of rows) {
  const parsed = parseArchiveNumber(row.clave_papelera_tramite || row.codigo_clasificacion, seriesCode);
  if (!parsed || !years.has(parsed.year)) continue;
  if (!groups.has(parsed.year)) groups.set(parsed.year, []);
  groups.get(parsed.year).push({row, parsed, order: Number(row.orden_clave_tramite ?? parsed.index)});
 }
 const changes = [];
 for (const [year, group] of groups) {
  const fixed = new Set(group.filter(({row}) => row.fixed).map(({parsed}) => parsed.index));
  let index = 0;
  for (const {row, order} of group.sort(byOrder)) {
   if (row.fixed) continue;
   if (row.deleted_at) {
    changes.push({row, order, code: null, trashCode: row.clave_papelera_tramite || row.codigo_clasificacion, year});
   } else {
    do { index++; } while (fixed.has(index));
    changes.push({row, order, code: codeFor(seriesCode, index, year), trashCode: null, year});
   }
  }
 }
 return changes;
}

export async function resequenceRows(conn, inventoryId) {
 const [rows] = await conn.execute(`SELECT e.id, e.consecutivo, e.orden_tramite, e.deleted_at,
   (e.etapa<>'TRAMITE' OR ${activeTransferExists}) AS inactive
  FROM expedientes e WHERE e.inventario_id=? ORDER BY e.id FOR UPDATE`, [inventoryId]);
 const active = planRowNumbers(rows);
 // Desocupa los números de las filas que se van a mover antes de reusar sus posiciones.
 const moving = active.filter(({row, number}) => Number(row.consecutivo) !== number);
 const target = new Set(moving.map(({number}) => number));
 const displaced = rows.filter(row => (row.deleted_at || row.inactive) && target.has(Number(row.consecutivo)));
 let spare = rows.reduce((max, row) => Math.max(max, Number(row.consecutivo)), 0);
 for (const row of [...moving.map(change => change.row), ...displaced]) {
  await conn.execute(`UPDATE expedientes SET orden_tramite=COALESCE(orden_tramite, consecutivo), consecutivo=? WHERE id=?`,
   [++spare, row.id]);
 }
 for (const row of rows) {
  if (row.inactive && row.orden_tramite == null)
   await conn.execute('UPDATE expedientes SET orden_tramite=COALESCE(orden_tramite, consecutivo) WHERE id=?', [row.id]);
 }
 for (const {row, order, number} of active) {
  if (row.orden_tramite == null || Number(row.consecutivo) !== number)
   await conn.execute('UPDATE expedientes SET orden_tramite=?, consecutivo=? WHERE id=?', [order, number, row.id]);
 }
}

export async function resequenceArchive(conn, seriesId, seriesCode, affectedIds) {
 const [rows] = await conn.execute(`SELECT e.id, e.codigo_clasificacion, e.clave_papelera_tramite,
   e.orden_clave_tramite, e.deleted_at,
   (e.serie_id<>? OR e.etapa<>'TRAMITE' OR i.estado<>'TRAMITE' OR i.deleted_at IS NOT NULL
    OR ${activeTransferExists}
    OR EXISTS (SELECT 1 FROM prestamo_expedientes pe WHERE pe.expediente_id=e.id)) AS fixed
  FROM expedientes e JOIN inventarios i ON i.id=e.inventario_id
  WHERE e.serie_id=? OR e.codigo_clasificacion LIKE ? FOR UPDATE`,
  [seriesId, seriesId, 'SEMARNAT.' + seriesCode + '.%']);
 const affected = new Set(affectedIds.map(String));
 const years = new Set(rows.filter(row => affected.has(String(row.id)))
  .map(row => parseArchiveNumber(row.clave_papelera_tramite || row.codigo_clasificacion, seriesCode)?.year)
  .filter(Boolean));
 const changes = planArchiveNumbers(rows, seriesCode, years)
  .filter(({row, code, trashCode, order}) =>
   row.codigo_clasificacion !== code || row.clave_papelera_tramite !== trashCode || Number(row.orden_clave_tramite) !== order);
 // Conserva el sufijo anual durante el cambio para que el índice por número/año
 // siga comprobando el año original, incluso para un expediente abierto en otro año.
 for (const {row, code, year} of changes) {
  if (row.codigo_clasificacion !== code && row.codigo_clasificacion)
   await conn.execute('UPDATE expedientes SET codigo_clasificacion=? WHERE id=?', ['~tramite-' + row.id + '.' + year, row.id]);
 }
 for (const {row, order, code, trashCode} of changes)
  await conn.execute(`UPDATE expedientes SET orden_clave_tramite=?, codigo_clasificacion=?, clave_papelera_tramite=? WHERE id=?`,
   [order, code, trashCode, row.id]);
}
