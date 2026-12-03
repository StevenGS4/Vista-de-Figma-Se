import type { DocumentaryTransfer } from "./transfers";
import type { UserRecord, Role } from "./data";

export function transferTask(transfer: DocumentaryTransfer, user: UserRecord, role: Role, permissions: string[]) {
  const documents = transfer.documents ?? [];
  const has = (kind: string) => documents.some(doc => doc.kind === kind);
  const own = transfer.requestedBy === user.id;
  const manager = role === "Encargado de área" && transfer.areaId === user.areaId;
  const admin = role === "Administrador / Coordinador";
  const areaOperator = transfer.submitterRole === "Administrador / Coordinador" ? admin && own : manager || (!transfer.submitterRole && admin && own);
  const areaOwner = transfer.submitterRole === "Administrador / Coordinador" || !transfer.submitterRole && admin && own ? "Administrador" : "Encargado del área";
  const document = (step: number, kind: string, label: string, mine: boolean, owner: string) =>
    ({ step, kind, label, mine, owner });
  if (transfer.status === "Cancelada") return { step: -1, label: "Solicitud cancelada", owner: "", mine: false };
  if (transfer.status === "Con observaciones") return { step: -1, label: "Cerrada con observaciones", owner: "", mine: false };
  if (transfer.receptionStatus === "Recibida") return { step: 5, label: "Recepción completada", owner: "", mine: false };
  if (admin && transfer.pendingCancellation) return { step: transfer.status === "Aceptada" ? 3 : 2, label: "Atender solicitud de cancelación", owner: "Administrador", mine: true };
  if (transfer.status === "Pendiente de visto bueno del área") {
    return { step: 1, label: "Dar visto bueno", owner: admin && own ? "Administrador" : transfer.assignedAreaManagerName || "Encargado del área", mine: admin || (manager && permissions.includes("approve-area-transfers")) };
  }
  if (transfer.status === "Pendiente de revisión administrativa")
    return { step: 2, label: "Revisar y emitir dictamen", owner: "Administrador", mine: admin && permissions.some(permission => ["review-transfers", "accept-transfers"].includes(permission)) };
  if (transfer.status === "Aceptada") {
    if (role === "Personal de área") return transfer.deliveryComplete
      ? { step: 4, label: "Recepción física pendiente", owner: "Administrador", mine: false }
      : { step: 3, label: "Traslado y entrega", owner: areaOwner, mine: false };
    if (transfer.verdict || has("DICTAMEN_FAVORABLE")) {
      const area = areaOwner;
      if (!has("NOTA_TRASLADO")) return document(3, "NOTA_TRASLADO", "Registrar nota de traslado", areaOperator, area);
      if (!has("ACUSE_TRASLADO")) return document(3, "ACUSE_TRASLADO", "Adjuntar acuse de traslado", areaOperator, area);
      if (!has("ENTREGA")) return document(3, "ENTREGA", "Registrar entrega", areaOperator, area);
      if (!has("FORMATO_FIRMADO")) return document(4, "FORMATO_FIRMADO", "Adjuntar formato firmado", admin, "Administrador");
    }
    return { step: 4, label: "Registrar recepción física", owner: "Administrador", mine: admin && permissions.includes("update-location") };
  }
  return { step: 0, label: "Preparar envío", owner: areaOwner, mine: areaOperator };
}
