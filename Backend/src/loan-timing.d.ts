export function loanTiming(loanDate: string, dueDate: string, now?: Date): {
  days: number;
  overdue: boolean;
  upcoming: boolean;
};
