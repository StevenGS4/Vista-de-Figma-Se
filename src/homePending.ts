import { loanTiming, loanReminderStartsAt, loanOfficeHours } from "../Backend/src/loan-timing.js";
import { todayInTepic, TEPIC_ZONE, utcInstant } from "./tepicTime";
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

/** Compare local civil timestamps using one chronological order across all modules. */
export function pendingDate(value?: string | null): string {
  if (!value) return "";
  const match = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?$/.exec(value);
  if (!match) return "";
  return match[1] + " " + (match[2] || "00:00:00").padEnd(8, ":00");
}

export function orderPendingCards<T extends { date: string; key: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const left = pendingDate(a.date), right = pendingDate(b.date);
    return right.localeCompare(left) || b.key.localeCompare(a.key, "es", { numeric: true });
  });
}

export function transferPendingDate(transfer: DocumentaryTransfer): string {
  return [transfer.pendingUpdatedAt, transfer.createdAt, transfer.submittedAt,
    transfer.areaApprovedAt, transfer.reviewedAt, transfer.acceptedAt,
    ...transfer.history.map(event => event.date), ...(transfer.documents ?? []).map(doc => doc.date)]
    .map(pendingDate).sort().pop() || "";
}

const inventoryClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TEPIC_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
export function inventoryPendingDate(record: ArchivalRecord): string {
  const updated = record.inventoryUpdatedAt;
  if (updated && updated.length > 10) {
    const instant = utcInstant(updated);
    if (Number.isFinite(instant.getTime())) return inventoryClock.format(instant);
  }
  return pendingDate(updated || record.inventoryDate);
}
export function personalLoanPendingDate(loan: PersonalLoan): string {
  return loan.dueDate ? loanReminderStartsAt(loan.loanDate, loan.dueDate) : "";
}
export function overdueLoanPendingDate(dueDate: string): string {
  return dueDate ? dueDate + " " + loanOfficeHours.closes + ":00" : "";
}
