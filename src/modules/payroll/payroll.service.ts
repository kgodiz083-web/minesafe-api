import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  AttendanceStatus,
  EmploymentStatus,
  PayPeriodStatus,
  PayrollItemType,
  Prisma,
  Role,
} from '@prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreatePayPeriodDto,
  CreatePayrollItemDto,
  CrewTotalsQueryDto,
  ListPayPeriodsQueryDto,
  ListPayrollRecordsQueryDto,
  UpdatePayPeriodDto,
  UpdatePayrollItemDto,
} from './dto/payroll.dto';
import { computeEmployeePayroll, round2 } from './payroll-calculator';

@Injectable()
export class PayrollService {
  constructor(private readonly prisma: PrismaService) {}

  async createPayPeriod(dto: CreatePayPeriodDto, caller: AuthUser) {
    const start = new Date(dto.periodStart);
    const end = new Date(dto.periodEnd);

    if (end < start) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'periodEnd cannot be earlier than periodStart.',
      });
    }

    return this.prisma.payPeriod.create({
      data: {
        periodStart: start,
        periodEnd: end,
        status: PayPeriodStatus.PENDING,
        createdBy: caller.userId,
      },
    });
  }

  async findAllPayPeriods(query: ListPayPeriodsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.PayPeriodWhereInput = {};
    if (query.status) where.status = query.status;

    const [items, total] = await Promise.all([
      this.prisma.payPeriod.findMany({
        where,
        orderBy: { periodStart: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: { select: { payrollRecords: true } },
        },
      }),
      this.prisma.payPeriod.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findOnePayPeriod(id: string) {
    const period = await this.prisma.payPeriod.findUnique({
      where: { id },
      include: {
        payrollRecords: {
          include: {
            employee: {
              select: { id: true, employeeNo: true, firstName: true, lastName: true },
            },
          },
        },
      },
    });

    if (!period) {
      throw new NotFoundException({
        code: 'PAY_PERIOD_NOT_FOUND',
        message: 'Pay period not found.',
      });
    }

    const totals = period.payrollRecords.reduce(
      (acc, r) => ({
        headcount: acc.headcount + 1,
        totalGrossPay: round2(acc.totalGrossPay + Number(r.grossPay)),
        totalDeductions: round2(acc.totalDeductions + Number(r.totalDeductions)),
        totalNetPay: round2(acc.totalNetPay + Number(r.netPay)),
      }),
      { headcount: 0, totalGrossPay: 0, totalDeductions: 0, totalNetPay: 0 },
    );

    return { ...period, totals };
  }

  async updatePayPeriod(id: string, dto: UpdatePayPeriodDto) {
    const existing = await this.prisma.payPeriod.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'PAY_PERIOD_NOT_FOUND',
        message: 'Pay period not found.',
      });
    }
    if (existing.status !== PayPeriodStatus.PENDING) {
      throw new ConflictException({
        code: 'PERIOD_NOT_PENDING',
        message: 'Only PENDING pay periods can be edited.',
      });
    }

    const start = dto.periodStart ? new Date(dto.periodStart) : existing.periodStart;
    const end = dto.periodEnd ? new Date(dto.periodEnd) : existing.periodEnd;
    if (end < start) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'periodEnd cannot be earlier than periodStart.',
      });
    }

    return this.prisma.payPeriod.update({
      where: { id },
      data: { periodStart: start, periodEnd: end },
    });
  }

  async deletePayPeriod(id: string) {
    const existing = await this.prisma.payPeriod.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'PAY_PERIOD_NOT_FOUND',
        message: 'Pay period not found.',
      });
    }
    if (existing.status !== PayPeriodStatus.PENDING) {
      throw new ConflictException({
        code: 'PERIOD_NOT_PENDING',
        message: 'Only PENDING pay periods can be deleted.',
      });
    }

    return this.prisma.payPeriod.delete({ where: { id } });
  }

  async computePayPeriod(id: string) {
    const period = await this.prisma.payPeriod.findUnique({ where: { id } });
    if (!period) {
      throw new NotFoundException({
        code: 'PAY_PERIOD_NOT_FOUND',
        message: 'Pay period not found.',
      });
    }
    if (period.status === PayPeriodStatus.COMPLETED) {
      throw new ConflictException({
        code: 'PERIOD_LOCKED',
        message: 'Completed pay periods cannot be recomputed.',
      });
    }

    const periodStartTs = new Date(`${period.periodStart.toISOString().slice(0, 10)}T00:00:00.000Z`);
    const periodEndTs = new Date(`${period.periodEnd.toISOString().slice(0, 10)}T23:59:59.999Z`);

    return this.prisma.$transaction(async (tx) => {
      const employees = await tx.employee.findMany({
        where: {
          deletedAt: null,
          employmentStatus: EmploymentStatus.ACTIVE,
        },
        include: {
          shift: true,
          attendanceLogs: {
            where: {
              status: AttendanceStatus.COMPLETED,
              clockInAt: { gte: periodStartTs, lte: periodEndTs },
              clockOutAt: { not: null },
            },
          },
        },
      });

      const recordsCreatedOrUpdated: string[] = [];

      for (const emp of employees) {
        const dailyRate = emp.dailyRate ? Number(emp.dailyRate) : 800;
        const computed = computeEmployeePayroll(
          dailyRate,
          emp.attendanceLogs.map((log) => ({
            clockInAt: log.clockInAt,
            clockOutAt: log.clockOutAt!,
            breakMinutes: emp.shift?.breakMinutes ?? 60,
          })),
        );

        const existingRecord = await tx.payrollRecord.findUnique({
          where: {
            payPeriodId_employeeId: { payPeriodId: period.id, employeeId: emp.id },
          },
          include: { items: true },
        });

        let allowances = 0;
        let deductions = 0;

        if (existingRecord) {
          for (const item of existingRecord.items) {
            if (item.type === PayrollItemType.ALLOWANCE) {
              allowances += Number(item.amount);
            } else if (item.type === PayrollItemType.DEDUCTION) {
              deductions += Number(item.amount);
            }
          }
        }

        const grossPay = round2(computed.basicPay + computed.overtimePay + allowances);
        const totalDeductions = round2(deductions);
        const netPay = round2(grossPay - totalDeductions);

        const record = existingRecord
          ? await tx.payrollRecord.update({
              where: { id: existingRecord.id },
              data: {
                dailyRateUsed: dailyRate,
                daysWorked: computed.daysWorked,
                regularHours: computed.regularHours,
                overtimeHours: computed.overtimeHours,
                grossPay,
                totalDeductions,
                netPay,
              },
            })
          : await tx.payrollRecord.create({
              data: {
                payPeriodId: period.id,
                employeeId: emp.id,
                dailyRateUsed: dailyRate,
                daysWorked: computed.daysWorked,
                regularHours: computed.regularHours,
                overtimeHours: computed.overtimeHours,
                grossPay,
                totalDeductions,
                netPay,
              },
            });

        await tx.payrollItem.deleteMany({
          where: {
            payrollRecordId: record.id,
            type: { in: [PayrollItemType.BASIC, PayrollItemType.OVERTIME] },
          },
        });

        const newItems: Prisma.PayrollItemCreateManyInput[] = [
          {
            payrollRecordId: record.id,
            type: PayrollItemType.BASIC,
            description: `Basic pay (${computed.regularHours} hrs)`,
            amount: computed.basicPay,
          },
        ];

        if (computed.overtimePay > 0) {
          newItems.push({
            payrollRecordId: record.id,
            type: PayrollItemType.OVERTIME,
            description: `Overtime pay (${computed.overtimeHours} hrs @ 125%)`,
            amount: computed.overtimePay,
          });
        }

        await tx.payrollItem.createMany({ data: newItems });
        recordsCreatedOrUpdated.push(record.id);
      }

      const updatedPeriod = await tx.payPeriod.update({
        where: { id: period.id },
        data: { status: PayPeriodStatus.PROCESSING },
      });

      return {
        payPeriod: updatedPeriod,
        processedEmployees: recordsCreatedOrUpdated.length,
      };
    });
  }

  async recomputeOpenPeriodForDate(targetDate: Date): Promise<void> {
    const dateOnly = new Date(targetDate.toISOString().slice(0, 10));
    const openPeriod = await this.prisma.payPeriod.findFirst({
      where: {
        status: { in: [PayPeriodStatus.PENDING, PayPeriodStatus.PROCESSING] },
        periodStart: { lte: dateOnly },
        periodEnd: { gte: dateOnly },
      },
    });

    if (openPeriod) {
      await this.computePayPeriod(openPeriod.id);
    }
  }

  async completePayPeriod(id: string, caller: AuthUser) {
    const period = await this.prisma.payPeriod.findUnique({ where: { id } });
    if (!period) {
      throw new NotFoundException({
        code: 'PAY_PERIOD_NOT_FOUND',
        message: 'Pay period not found.',
      });
    }
    if (period.status !== PayPeriodStatus.PROCESSING) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: 'Only PROCESSING pay periods can be completed.',
      });
    }

    return this.prisma.payPeriod.update({
      where: { id },
      data: {
        status: PayPeriodStatus.COMPLETED,
        completedBy: caller.userId,
        completedAt: new Date(),
      },
    });
  }

  async exportPayPeriodCsv(id: string): Promise<string> {
    const period = await this.prisma.payPeriod.findUnique({
      where: { id },
      include: {
        payrollRecords: {
          include: {
            employee: {
              select: { employeeNo: true, firstName: true, lastName: true },
            },
          },
          orderBy: { employee: { employeeNo: 'asc' } },
        },
      },
    });

    if (!period) {
      throw new NotFoundException({
        code: 'PAY_PERIOD_NOT_FOUND',
        message: 'Pay period not found.',
      });
    }

    const header =
      'Employee No,Name,Daily Rate,Days Worked,Regular Hours,Overtime Hours,Gross Pay,Total Deductions,Net Pay';
    const rows = period.payrollRecords.map((r) => {
      const fullName = `"${r.employee.firstName} ${r.employee.lastName}"`;
      return [
        r.employee.employeeNo,
        fullName,
        Number(r.dailyRateUsed).toFixed(2),
        r.daysWorked,
        Number(r.regularHours).toFixed(2),
        Number(r.overtimeHours).toFixed(2),
        Number(r.grossPay).toFixed(2),
        Number(r.totalDeductions).toFixed(2),
        Number(r.netPay).toFixed(2),
      ].join(',');
    });

    return [header, ...rows].join('\n');
  }

  async findAllRecords(query: ListPayrollRecordsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.PayrollRecordWhereInput = {};
    if (query.payPeriodId) where.payPeriodId = query.payPeriodId;
    if (query.employeeId) where.employeeId = query.employeeId;

    const [items, total] = await Promise.all([
      this.prisma.payrollRecord.findMany({
        where,
        include: {
          payPeriod: { select: { id: true, periodStart: true, periodEnd: true, status: true } },
          employee: {
            select: { id: true, employeeNo: true, firstName: true, lastName: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.payrollRecord.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findMyRecords(query: PaginationQueryDto, caller: AuthUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.PayrollRecordWhereInput = { employeeId: caller.employeeId };

    const [items, total] = await Promise.all([
      this.prisma.payrollRecord.findMany({
        where,
        include: {
          payPeriod: { select: { id: true, periodStart: true, periodEnd: true, status: true } },
          items: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.payrollRecord.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findOneRecord(id: string, caller: AuthUser) {
    const record = await this.prisma.payrollRecord.findUnique({
      where: { id },
      include: {
        payPeriod: true,
        employee: {
          select: { id: true, employeeNo: true, firstName: true, lastName: true },
        },
        items: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!record) {
      throw new NotFoundException({
        code: 'PAYROLL_RECORD_NOT_FOUND',
        message: 'Payroll record not found.',
      });
    }

    if (
      caller.role !== Role.PAYROLL_OFFICER &&
      caller.role !== Role.ADMIN &&
      record.employeeId !== caller.employeeId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_ROLE',
        message: 'You may only view your own payslip.',
      });
    }

    return record;
  }

  private async recalculateRecordTotals(tx: Prisma.TransactionClient, payrollRecordId: string) {
    const items = await tx.payrollItem.findMany({ where: { payrollRecordId } });

    let gross = 0;
    let deductions = 0;
    for (const item of items) {
      const amt = Number(item.amount);
      if (item.type === PayrollItemType.DEDUCTION) {
        deductions += amt;
      } else {
        gross += amt;
      }
    }

    const grossPay = round2(gross);
    const totalDeductions = round2(deductions);
    const netPay = round2(grossPay - totalDeductions);

    return tx.payrollRecord.update({
      where: { id: payrollRecordId },
      data: { grossPay, totalDeductions, netPay },
      include: { items: true },
    });
  }

  async addItem(payrollRecordId: string, dto: CreatePayrollItemDto) {
    const record = await this.prisma.payrollRecord.findUnique({
      where: { id: payrollRecordId },
      include: { payPeriod: true },
    });

    if (!record) {
      throw new NotFoundException({
        code: 'PAYROLL_RECORD_NOT_FOUND',
        message: 'Payroll record not found.',
      });
    }

    if (record.payPeriod.status !== PayPeriodStatus.PROCESSING) {
      throw new ConflictException({
        code: 'PERIOD_NOT_PROCESSING',
        message: 'Items can only be modified while the pay period is PROCESSING.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.payrollItem.create({
        data: {
          payrollRecordId,
          type: dto.type,
          description: dto.description.trim(),
          amount: dto.amount,
        },
      });

      return this.recalculateRecordTotals(tx, payrollRecordId);
    });
  }

  async updateItem(itemId: string, dto: UpdatePayrollItemDto) {
    const item = await this.prisma.payrollItem.findUnique({
      where: { id: itemId },
      include: { payrollRecord: { include: { payPeriod: true } } },
    });

    if (!item) {
      throw new NotFoundException({
        code: 'PAYROLL_ITEM_NOT_FOUND',
        message: 'Payroll item not found.',
      });
    }

    if (item.payrollRecord.payPeriod.status !== PayPeriodStatus.PROCESSING) {
      throw new ConflictException({
        code: 'PERIOD_NOT_PROCESSING',
        message: 'Items can only be updated while the pay period is PROCESSING.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.payrollItem.update({
        where: { id: itemId },
        data: {
          ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
          ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
        },
      });

      return this.recalculateRecordTotals(tx, item.payrollRecordId);
    });
  }

  async removeItem(itemId: string) {
    const item = await this.prisma.payrollItem.findUnique({
      where: { id: itemId },
      include: { payrollRecord: { include: { payPeriod: true } } },
    });

    if (!item) {
      throw new NotFoundException({
        code: 'PAYROLL_ITEM_NOT_FOUND',
        message: 'Payroll item not found.',
      });
    }

    if (item.payrollRecord.payPeriod.status !== PayPeriodStatus.PROCESSING) {
      throw new ConflictException({
        code: 'PERIOD_NOT_PROCESSING',
        message: 'Items can only be removed while the pay period is PROCESSING.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.payrollItem.delete({ where: { id: itemId } });
      return this.recalculateRecordTotals(tx, item.payrollRecordId);
    });
  }

  async getCrewTotals(query: CrewTotalsQueryDto, caller: AuthUser) {
    const where: Prisma.PayrollRecordWhereInput = {
      payPeriodId: query.payPeriodId,
    };

    if (caller.role === Role.SUPERVISOR) {
      where.employee = { supervisorId: caller.employeeId };
    }

    const records = await this.prisma.payrollRecord.findMany({
      where,
      select: {
        daysWorked: true,
        regularHours: true,
        overtimeHours: true,
        grossPay: true,
        totalDeductions: true,
        netPay: true,
      },
    });

    return records.reduce(
      (acc, r) => ({
        payPeriodId: query.payPeriodId,
        headcount: acc.headcount + 1,
        totalDaysWorked: acc.totalDaysWorked + r.daysWorked,
        totalRegularHours: round2(acc.totalRegularHours + Number(r.regularHours)),
        totalOvertimeHours: round2(acc.totalOvertimeHours + Number(r.overtimeHours)),
        totalGrossPay: round2(acc.totalGrossPay + Number(r.grossPay)),
        totalDeductions: round2(acc.totalDeductions + Number(r.totalDeductions)),
        totalNetPay: round2(acc.totalNetPay + Number(r.netPay)),
      }),
      {
        payPeriodId: query.payPeriodId,
        headcount: 0,
        totalDaysWorked: 0,
        totalRegularHours: 0,
        totalOvertimeHours: 0,
        totalGrossPay: 0,
        totalDeductions: 0,
        totalNetPay: 0,
      },
    );
  }
}
