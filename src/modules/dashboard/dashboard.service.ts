import { Injectable } from '@nestjs/common';
import {
  AccountStatus,
  AttendanceStatus,
  CorrectionStatus,
  EmploymentStatus,
  PayPeriodStatus,
  Role,
} from '@prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(caller: AuthUser) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const dayStart = new Date(`${todayStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${todayStr}T23:59:59.999Z`);

    if (caller.role === Role.WORKER) {
      const [openShift, recentLogs, pendingCorrections, latestPayslip] =
        await Promise.all([
          this.prisma.attendanceLog.findFirst({
            where: {
              employeeId: caller.employeeId,
              clockOutAt: null,
              status: AttendanceStatus.ON_SHIFT,
            },
            include: { site: { select: { id: true, name: true } } },
          }),
          this.prisma.attendanceLog.findMany({
            where: {
              employeeId: caller.employeeId,
              status: AttendanceStatus.COMPLETED,
              clockInAt: {
                gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
              },
            },
          }),
          this.prisma.correctionRequest.count({
            where: {
              requestedBy: caller.employeeId,
              status: CorrectionStatus.PENDING,
            },
          }),
          this.prisma.payrollRecord.findFirst({
            where: { employeeId: caller.employeeId },
            orderBy: { createdAt: 'desc' },
            include: {
              payPeriod: {
                select: { periodStart: true, periodEnd: true, status: true },
              },
            },
          }),
        ]);

      return {
        role: caller.role,
        currentShift: openShift,
        completedShiftsLast30Days: recentLogs.length,
        pendingCorrectionRequests: pendingCorrections,
        latestPayslip,
      };
    }

    if (caller.role === Role.SUPERVISOR) {
      const [crewCount, todayLogs, pendingWorkerApprovals, pendingCorrections, latestPeriod] =
        await Promise.all([
          this.prisma.employee.count({
            where: {
              supervisorId: caller.employeeId,
              deletedAt: null,
              employmentStatus: EmploymentStatus.ACTIVE,
            },
          }),
          this.prisma.attendanceLog.findMany({
            where: {
              clockInAt: { gte: dayStart, lte: dayEnd },
              status: { not: AttendanceStatus.VOIDED },
              employee: { supervisorId: caller.employeeId },
            },
          }),
          this.prisma.user.count({
            where: { role: Role.WORKER, accountStatus: AccountStatus.PENDING },
          }),
          this.prisma.correctionRequest.count({
            where: {
              status: CorrectionStatus.PENDING,
              requester: { supervisorId: caller.employeeId },
            },
          }),
          this.prisma.payPeriod.findFirst({
            orderBy: { periodStart: 'desc' },
          }),
        ]);

      const lateCount = todayLogs.filter((l) => l.lateMinutes > 0).length;
      const presentCount = todayLogs.length;

      let crewPayrollTotals: { headcount: number; totalNetPay: number } | null = null;
      if (latestPeriod) {
        const records = await this.prisma.payrollRecord.findMany({
          where: {
            payPeriodId: latestPeriod.id,
            employee: { supervisorId: caller.employeeId },
          },
          select: { netPay: true },
        });
        crewPayrollTotals = {
          headcount: records.length,
          totalNetPay: records.reduce((s, r) => s + Number(r.netPay), 0),
        };
      }

      return {
        role: caller.role,
        date: todayStr,
        crew: {
          totalActive: crewCount,
          presentCount,
          lateCount,
          absentCount: Math.max(0, crewCount - presentCount),
        },
        pendingWorkerApprovals,
        pendingCorrectionRequests: pendingCorrections,
        latestCrewPayrollTotals: crewPayrollTotals,
      };
    }

    if (caller.role === Role.PAYROLL_OFFICER) {
      const [pendingPeriods, processingPeriods, activeEmployees, missingRateCount] =
        await Promise.all([
          this.prisma.payPeriod.count({ where: { status: PayPeriodStatus.PENDING } }),
          this.prisma.payPeriod.count({ where: { status: PayPeriodStatus.PROCESSING } }),
          this.prisma.employee.count({
            where: { deletedAt: null, employmentStatus: EmploymentStatus.ACTIVE },
          }),
          this.prisma.employee.count({
            where: {
              deletedAt: null,
              employmentStatus: EmploymentStatus.ACTIVE,
              dailyRate: null,
            },
          }),
        ]);

      return {
        role: caller.role,
        pendingPayPeriods: pendingPeriods,
        processingPayPeriods: processingPeriods,
        activeEmployees,
        employeesMissingDailyRate: missingRateCount,
      };
    }

    // ADMIN
    const [pendingApprovals, activeEmployees, activeSites, todayShifts, pendingPayPeriods] =
      await Promise.all([
        this.prisma.user.count({ where: { accountStatus: AccountStatus.PENDING } }),
        this.prisma.employee.count({
          where: { deletedAt: null, employmentStatus: EmploymentStatus.ACTIVE },
        }),
        this.prisma.mineSite.count({ where: { isActive: true } }),
        this.prisma.attendanceLog.count({
          where: {
            clockInAt: { gte: dayStart, lte: dayEnd },
            status: { not: AttendanceStatus.VOIDED },
          },
        }),
        this.prisma.payPeriod.count({ where: { status: PayPeriodStatus.PENDING } }),
      ]);

    return {
      role: caller.role,
      pendingAccountApprovals: pendingApprovals,
      activeEmployees,
      activeMineSites: activeSites,
      shiftsToday: todayShifts,
      pendingPayPeriods,
    };
  }
}
