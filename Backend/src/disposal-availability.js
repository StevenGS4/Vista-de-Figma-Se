// Las consultas que usan este predicado deben identificar el expediente con el alias e.
export const pendingDisposalExists = `EXISTS (
 SELECT 1 FROM propuesta_baja_expedientes be
 JOIN propuestas_baja b ON b.id=be.propuesta_id
 WHERE be.expediente_id=e.id AND b.estado='PROPUESTA'
)`;

export const disposalUnavailable = "Uno o más expedientes están en una propuesta de baja y no están disponibles.";

export async function hasPendingDisposal(db, ids) {
 const placeholders = ids.map(() => '?').join(',');
 const [[row]] = await db.execute(`SELECT e.id FROM expedientes e
  WHERE e.id IN (${placeholders}) AND ${pendingDisposalExists} LIMIT 1`, ids);
 return Boolean(row);
}
