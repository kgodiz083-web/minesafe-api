export interface ShiftAttendanceInput {
  clockInAt: Date;
  clockOutAt: Date;
  breakMinutes?: number;
}

export interface ComputedShiftHours {
  workedHours: number;
  regularHours: number;
  overtimeHours: number;
}

export interface ComputedEmployeePayroll {
  daysWorked: number;
  regularHours: number;
  overtimeHours: number;
  basicPay: number;
  overtimePay: number;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeShiftHours(input: ShiftAttendanceInput): ComputedShiftHours {
  const breakMinutes = input.breakMinutes ?? 60;
  const rawHours = (input.clockOutAt.getTime() - input.clockInAt.getTime()) / 3_600_000;
  const breakDeduction = rawHours > 5 ? breakMinutes / 60 : 0;
  const workedHours = Math.max(0, round2(rawHours - breakDeduction));
  const regularHours = round2(Math.min(8, workedHours));
  const overtimeHours = round2(Math.max(0, workedHours - 8));

  return { workedHours, regularHours, overtimeHours };
}

export function computeEmployeePayroll(
  dailyRate: number,
  shifts: ShiftAttendanceInput[],
): ComputedEmployeePayroll {
  let totalRegular = 0;
  let totalOvertime = 0;
  const distinctDays = new Set<string>();

  for (const shift of shifts) {
    const { workedHours, regularHours, overtimeHours } = computeShiftHours(shift);
    if (workedHours > 0) {
      distinctDays.add(shift.clockInAt.toISOString().slice(0, 10));
    }
    totalRegular += regularHours;
    totalOvertime += overtimeHours;
  }

  const regularHours = round2(totalRegular);
  const overtimeHours = round2(totalOvertime);
  const hourlyRate = dailyRate / 8;
  const basicPay = round2(regularHours * hourlyRate);
  const overtimePay = round2(overtimeHours * hourlyRate * 1.25);

  return {
    daysWorked: distinctDays.size,
    regularHours,
    overtimeHours,
    basicPay,
    overtimePay,
  };
}
