export function loanTiming(loanDate: string, dueDate: string, now?: Date): {
  days: number;
  overdue: boolean;
  upcoming: boolean;
};

export function loanReminderStartsAt(loanDate: string, dueDate: string): string;

export const loanOfficeHours: { opens: string; closes: string };
export function isLoanWorkday(day: string): boolean;
export function isLoanOfficeOpen(now?: Date): boolean;
export function isLoanOverdue(dueDate: string, now?: Date): boolean;
export function loanOverdueBefore(now?: Date): string;

export const loanGraceDays: number;
export function loanGracePeriod(dueDate: string, now?: Date): {
  deadline: string;
  daysLeft: number;
  remainingMs: number;
  expired: boolean;
};
