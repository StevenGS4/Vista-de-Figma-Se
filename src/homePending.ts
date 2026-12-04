import { loanTiming } from "../Backend/src/loan-timing.js";
import { todayInTepic } from "./tepicTime";
import type { PersonalLoan } from "./api";
import type { Role, UserRecord } from "./data";
import type { ArchivalRecord } from "./records";
import type { DocumentaryTransfer } from "./transfers";
import { transferTask } from "./transferTask";

export function personalLoanTiming(loan: PersonalLoan, now: Date) {
  if (loan.status === "DEVUELTO") return { label: "Devuelto", reminder: false };
  if (!loan.dueDate) return { label: "Sin fecha prevista", reminder: false };
  const { days, overdue, upcoming } = loanTiming(loan.loanDate, loan.dueDate, now);
  const label = days < 0 ? `Vencido hace ${-days} ${days === -1 ? "día" : "días"}`
    : overdue ? "Vencido hoy" : days === 0 ? "Vence hoy" : `Faltan ${days} ${days === 1 ? "día" : "días"}`;
  return { label, reminder: overdue || upcoming };
}

export const homeToday = todayInTepic;

export function assignedTransferTasks(user: UserRecord, role: Role, transfers: DocumentaryTransfer[], permissions: string[]) {
  return transfers.filter(transfer => role === "Administrador / Coordinador"
    || (transfer.requestedBy === user.id || (transfer.areaId === user.areaId && role === "Encargado de área")))
    .map(transfer => ({ transfer, task: transferTask(transfer, user, role, permissions) }))
    .filter(({ task }) => task.mine);
}

export function lastActiveInventory(user: UserRecord, records: ArchivalRecord[]) {
  return records.filter(record => record.stage === "Archivo de trámite" && !record.transferReference
    && !record.recordDeletedAt && !record.inventoryDeletedAt
    && (record.inventoryCreatedBy ?? record.createdBy) === user.id)
    .sort((a, b) => b.inventoryDate.localeCompare(a.inventoryDate))[0];
}
