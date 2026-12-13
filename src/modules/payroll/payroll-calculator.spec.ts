import { computeEmployeePayroll, computeShiftHours } from './payroll-calculator';

describe('PayrollCalculator', () => {
  describe('computeShiftHours', () => {
    it('computes 8 regular hours and 0 overtime for a 9-hour shift with 60-min break', () => {
      const result = computeShiftHours({
        clockInAt: new Date('2026-10-16T06:00:00.000Z'),
        clockOutAt: new Date('2026-10-16T15:00:00.000Z'),
        breakMinutes: 60,
      });

      expect(result.workedHours).toBe(8);
      expect(result.regularHours).toBe(8);
      expect(result.overtimeHours).toBe(0);
    });

    it('computes 8 regular hours and 2 overtime hours when 10 hours worked (11h span - 1h break)', () => {
      const result = computeShiftHours({
        clockInAt: new Date('2026-10-16T06:00:00.000Z'),
        clockOutAt: new Date('2026-10-16T17:00:00.000Z'),
        breakMinutes: 60,
      });

      expect(result.workedHours).toBe(10);
      expect(result.regularHours).toBe(8);
      expect(result.overtimeHours).toBe(2);
    });

    it('handles overnight shifts across midnight', () => {
      const result = computeShiftHours({
        clockInAt: new Date('2026-10-16T18:00:00.000Z'),
        clockOutAt: new Date('2026-10-17T03:00:00.000Z'),
        breakMinutes: 60,
      });

      expect(result.workedHours).toBe(8);
      expect(result.regularHours).toBe(8);
      expect(result.overtimeHours).toBe(0);
    });

    it('does not deduct break for short shifts of 5 hours or less', () => {
      const result = computeShiftHours({
        clockInAt: new Date('2026-10-16T06:00:00.000Z'),
        clockOutAt: new Date('2026-10-16T07:00:00.000Z'),
        breakMinutes: 60,
      });

      expect(result.workedHours).toBe(1);
      expect(result.regularHours).toBe(1);
      expect(result.overtimeHours).toBe(0);
    });
  });

  describe('computeEmployeePayroll', () => {
    it('computes basic pay at dailyRate/8 and overtime at 125%', () => {
      const dailyRate = 800; // 100/hr regular, 125/hr overtime
      const result = computeEmployeePayroll(dailyRate, [
        {
          clockInAt: new Date('2026-10-16T06:00:00.000Z'),
          clockOutAt: new Date('2026-10-16T17:00:00.000Z'), // 10h worked = 8 reg + 2 OT
          breakMinutes: 60,
        },
      ]);

      expect(result.daysWorked).toBe(1);
      expect(result.regularHours).toBe(8);
      expect(result.overtimeHours).toBe(2);
      expect(result.basicPay).toBe(800);
      expect(result.overtimePay).toBe(250);
    });
  });
});
