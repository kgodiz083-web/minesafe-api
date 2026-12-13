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
  Prisma,
  Role,
} from '@prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { PayrollService } from '../payroll/payroll.service';
import {
  ClockInDto,
  DailyAttendanceQueryDto,
  ListAttendanceQueryDto,
  UpdateAttendanceDto,
} from './dto/attendance.dto';

const SIXTEEN_HOURS_MS = 16 * 60 * 60 * 1000;

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payrollService: PayrollService,
  ) {}

  private decorateLog<
    T extends {
      clockInAt: Date;
      clockOutAt: Date | null;
      status: AttendanceStatus;
      employee?: { shift?: { breakMinutes: number } | null };
    },
  >(log: T) {
    const now = Date.now();
    const isMissingClockOut =
      log.status === AttendanceStatus.ON_SHIFT &&
      log.clockOutAt === null &&
      now - log.clockInAt.getTime() > SIXTEEN_HOURS_MS;

    let workedHours = 0;
    if (log.clockOutAt) {
      const breakMinutes = log.employee?.shift?.breakMinutes ?? 60;
      const rawHours = (log.clockOutAt.getTime() - log.clockInAt.getTime()) / 3600000;
      const breakDeduction = rawHours > 5 ? breakMinutes / 60 : 0;
      workedHours = Math.max(0, Number((rawHours - breakDeduction).toFixed(2)));
    }

    return {
      ...log,
      workedHours,
      isOvertime: workedHours > 8,
      isMissingClockOut,
      displayStatus: isMissingClockOut ? 'MISSING_CLOCK_OUT' : log.status,
    };
  }

  private computeLateMinutes(
    clockIn: Date,
    shift: { startTime: Date; isOvernight: boolean; graceMinutes: number } | null,
  ): number {
    if (!shift) return 0;

    const shiftStart = new Date(clockIn);
    shiftStart.setUTCHours(
      shift.startTime.getUTCHours(),
      shift.startTime.getUTCMinutes(),
      shift.startTime.getUTCSeconds(),
      0,
    );

    // If overnight shift and clock-in is after midnight (early morning), shift started previous UTC day
    if (shift.isOvernight && clockIn.getUTCHours() < 12 && shift.startTime.getUTCHours() >= 12) {
      shiftStart.setUTCDate(shiftStart.getUTCDate() - 1);
    }

    const diffMinutes = Math.floor((clockIn.getTime() - shiftStart.getTime()) / 60000);
    if (diffMinutes > shift.graceMinutes) {
      return diffMinutes;
    }
    return 0;
  }

  async ensurePeriodNotLocked(targetDate: Date): Promise<void> {
    const dateOnly = new Date(targetDate.toISOString().slice(0, 10));
    const lockedPeriod = await this.prisma.payPeriod.findFirst({
      where: {
        status: PayPeriodStatus.COMPLETED,
        periodStart: { lte: dateOnly },
        periodEnd: { gte: dateOnly },
      },
    });

    if (lockedPeriod) {
      throw new ConflictException({
        code: 'PERIOD_LOCKED',
        message: 'Attendance cannot be modified because the covering pay period is COMPLETED.',
      });
    }
  }

  async clockIn(dto: ClockInDto, caller: AuthUser) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: caller.employeeId },
      include: { shift: true },
    });

    if (!employee || employee.deletedAt || employee.employmentStatus !== EmploymentStatus.ACTIVE) {
      throw new ForbiddenException({
        code: 'EMPLOYEE_INACTIVE',
        message: 'Only active employees may clock in.',
      });
    }

    const openShift = await this.prisma.attendanceLog.findFirst({
      where: {
        employeeId: caller.employeeId,
        clockOutAt: null,
        status: AttendanceStatus.ON_SHIFT,
      },
    });

    if (openShift) {
      throw new ConflictException({
        code: 'ALREADY_ON_SHIFT',
        message: 'You already have an open shift. Please clock out first.',
      });
    }

    const now = new Date();
    const phDateStr = new Date(now.getTime() + 8 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const dayStart = new Date(`${phDateStr}T00:00:00.000+08:00`);
    const dayEnd = new Date(`${phDateStr}T23:59:59.999+08:00`);

    const existingToday = await this.prisma.attendanceLog.findFirst({
      where: {
        employeeId: caller.employeeId,
        status: { not: AttendanceStatus.VOIDED },
        clockInAt: { gte: dayStart, lte: dayEnd },
      },
    });

    if (existingToday) {
      throw new ConflictException({
        code: 'ALREADY_CLOCKED_IN_TODAY',
        message: 'You have already completed your shift for today.',
      });
    }

    const siteId = dto.siteId ?? employee.siteId;
    const site = await this.prisma.mineSite.findUnique({ where: { id: siteId } });
    if (!site || !site.isActive) {
      throw new NotFoundException({
        code: 'SITE_NOT_FOUND',
        message: 'Mine site not found or inactive.',
      });
    }

    const lateMinutes = this.computeLateMinutes(now, employee.shift);

    const log = await this.prisma.attendanceLog.create({
      data: {
        employeeId: caller.employeeId,
        siteId,
        clockInAt: now,
        status: AttendanceStatus.ON_SHIFT,
        lateMinutes,
        recordedBy: caller.userId,
      },
      include: {
        site: { select: { id: true, name: true } },
        employee: { select: { id: true, employeeNo: true, firstName: true, lastName: true, shift: true } },
      },
    });

    return this.decorateLog(log);
  }

  async clockOut(caller: AuthUser) {
    const openShift = await this.prisma.attendanceLog.findFirst({
      where: {
        employeeId: caller.employeeId,
        clockOutAt: null,
        status: AttendanceStatus.ON_SHIFT,
      },
      include: {
        employee: { select: { shift: true } },
      },
    });

    if (!openShift) {
      throw new NotFoundException({
        code: 'NO_OPEN_SHIFT',
        message: 'No open shift found to clock out.',
      });
    }

    const now = new Date();
    const updated = await this.prisma.attendanceLog.update({
      where: { id: openShift.id },
      data: {
        clockOutAt: now,
        status: AttendanceStatus.COMPLETED,
      },
      include: {
        site: { select: { id: true, name: true } },
        employee: { select: { id: true, employeeNo: true, firstName: true, lastName: true, shift: true } },
      },
    });

    const decorated = this.decorateLog(updated);
    const regularHours = Number(Math.min(8, decorated.workedHours).toFixed(2));
    const overtimeHours = Number(Math.max(0, decorated.workedHours - 8).toFixed(2));

    await this.payrollService.recomputeOpenPeriodForDate(updated.clockInAt);

    return {
      ...decorated,
      regularHours,
      overtimeHours,
    };
  }

  async getCurrent(caller: AuthUser) {
    const openShift = await this.prisma.attendanceLog.findFirst({
      where: {
        employeeId: caller.employeeId,
        clockOutAt: null,
        status: AttendanceStatus.ON_SHIFT,
      },
      include: {
        site: { select: { id: true, name: true } },
      },
    });

    if (!openShift) {
      return null;
    }

    const elapsedSeconds = Math.max(
      0,
      Math.floor((Date.now() - openShift.clockInAt.getTime()) / 1000),
    );

    return {
      ...this.decorateLog(openShift),
      elapsedSeconds,
    };
  }

  async getDaily(query: DailyAttendanceQueryDto, caller: AuthUser) {
    const dateStr = query.date ?? new Date().toISOString().slice(0, 10);
    const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);

    const empWhere: Prisma.EmployeeWhereInput = {
      deletedAt: null,
      employmentStatus: EmploymentStatus.ACTIVE,
      ...(caller.role === Role.SUPERVISOR
        ? { OR: [{ supervisorId: caller.employeeId }, { supervisorId: null }] }
        : {}),
    };

    const [employees, logs] = await Promise.all([
      this.prisma.employee.findMany({
        where: empWhere,
        select: {
          id: true,
          employeeNo: true,
          firstName: true,
          lastName: true,
          site: { select: { id: true, name: true } },
          position: { select: { id: true, title: true } },
        },
        orderBy: { employeeNo: 'asc' },
      }),
      this.prisma.attendanceLog.findMany({
        where: {
          clockInAt: { gte: dayStart, lte: dayEnd },
          status: { not: AttendanceStatus.VOIDED },
          employee: empWhere,
        },
        include: {
          site: { select: { id: true, name: true } },
          employee: {
            select: {
              id: true,
              employeeNo: true,
              firstName: true,
              lastName: true,
              shift: true,
            },
          },
        },
      }),
    ]);

    const loggedEmployeeIds = new Set(logs.map((l) => l.employeeId));
    const present = logs.map((l) => this.decorateLog(l));
    const late = present.filter((l) => l.lateMinutes > 0);
    const absent = employees.filter((e) => !loggedEmployeeIds.has(e.id));

    return {
      date: dateStr,
      summary: {
        totalActive: employees.length,
        presentCount: present.length,
        lateCount: late.length,
        absentCount: absent.length,
      },
      present,
      late,
      absent,
    };
  }

  async findAll(query: ListAttendanceQueryDto, caller: AuthUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.AttendanceLogWhereInput = {};

    if (caller.role === Role.WORKER) {
      where.employeeId = caller.employeeId;
    } else if (caller.role === Role.SUPERVISOR) {
      where.employee = {
        OR: [
          { supervisorId: caller.employeeId },
          { supervisorId: null },
          { id: caller.employeeId },
        ],
      };
    }

    if (query.employeeId && caller.role !== Role.WORKER) {
      where.employeeId = query.employeeId;
    }
    if (query.siteId) where.siteId = query.siteId;
    if (query.status) where.status = query.status;

    if (query.date) {
      where.clockInAt = {
        gte: new Date(`${query.date}T00:00:00.000Z`),
        lte: new Date(`${query.date}T23:59:59.999Z`),
      };
    }

    if (query.search) {
      const search = query.search.trim();
      where.AND = [
        {
          employee: {
            OR: [
              { employeeNo: { contains: search, mode: 'insensitive' } },
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
            ],
          },
        },
      ];
    }

    const [logs, total] = await Promise.all([
      this.prisma.attendanceLog.findMany({
        where,
        include: {
          site: { select: { id: true, name: true } },
          employee: {
            select: {
              id: true,
              employeeNo: true,
              firstName: true,
              lastName: true,
              shift: true,
            },
          },
        },
        orderBy: { clockInAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.attendanceLog.count({ where }),
    ]);

    return {
      items: logs.map((l) => this.decorateLog(l)),
      meta: { page, limit, total },
    };
  }

  async findOne(id: string, caller: AuthUser) {
    const log = await this.prisma.attendanceLog.findUnique({
      where: { id },
      include: {
        site: { select: { id: true, name: true } },
        employee: {
          select: {
            id: true,
            employeeNo: true,
            firstName: true,
            lastName: true,
            supervisorId: true,
            shift: true,
          },
        },
      },
    });

    if (!log) {
      throw new NotFoundException({
        code: 'ATTENDANCE_NOT_FOUND',
        message: 'Attendance log not found.',
      });
    }

    if (caller.role === Role.WORKER && log.employeeId !== caller.employeeId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'Workers may only view their own attendance logs.',
      });
    }

    if (
      caller.role === Role.SUPERVISOR &&
      log.employee.supervisorId !== null &&
      log.employee.supervisorId !== caller.employeeId &&
      log.employeeId !== caller.employeeId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'Supervisors may only view their own crew attendance logs.',
      });
    }

    return this.decorateLog(log);
  }

  async update(id: string, dto: UpdateAttendanceDto, caller: AuthUser) {
    const existing = await this.prisma.attendanceLog.findUnique({
      where: { id },
      include: { employee: true },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'ATTENDANCE_NOT_FOUND',
        message: 'Attendance log not found.',
      });
    }

    if (
      caller.role === Role.SUPERVISOR &&
      existing.employee.supervisorId !== null &&
      existing.employee.supervisorId !== caller.employeeId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'Supervisors may only edit attendance for their own crew.',
      });
    }

    await this.ensurePeriodNotLocked(existing.clockInAt);

    const newClockIn = dto.clockInAt ? new Date(dto.clockInAt) : existing.clockInAt;
    const newClockOut = dto.clockOutAt ? new Date(dto.clockOutAt) : existing.clockOutAt;

    if (newClockOut && newClockOut <= newClockIn) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'clockOutAt must be later than clockInAt.',
      });
    }

    const updated = await this.prisma.attendanceLog.update({
      where: { id },
      data: {
        clockInAt: newClockIn,
        clockOutAt: newClockOut,
        status: dto.status ?? (newClockOut ? AttendanceStatus.COMPLETED : existing.status),
        isCorrected: true,
        remarks: dto.remarks.trim(),
      },
      include: {
        site: { select: { id: true, name: true } },
        employee: {
          select: { id: true, employeeNo: true, firstName: true, lastName: true, shift: true },
        },
      },
    });

    await this.payrollService.recomputeOpenPeriodForDate(updated.clockInAt);

    return this.decorateLog(updated);
  }

  async voidLog(id: string) {
    const existing = await this.prisma.attendanceLog.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'ATTENDANCE_NOT_FOUND',
        message: 'Attendance log not found.',
      });
    }

    await this.ensurePeriodNotLocked(existing.clockInAt);

    return this.prisma.attendanceLog.update({
      where: { id },
      data: {
        status: AttendanceStatus.VOIDED,
        remarks: existing.remarks ?? 'Voided by administrator.',
      },
    });
  }
}
