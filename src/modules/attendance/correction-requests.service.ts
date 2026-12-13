import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AttendanceStatus, CorrectionStatus, Prisma, Role } from '@prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { PayrollService } from '../payroll/payroll.service';
import { AttendanceService } from './attendance.service';
import {
  CreateCorrectionRequestDto,
  ListCorrectionsQueryDto,
  ReviewCorrectionDto,
} from './dto/correction-request.dto';

@Injectable()
export class CorrectionRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attendanceService: AttendanceService,
    private readonly payrollService: PayrollService,
  ) {}

  async create(dto: CreateCorrectionRequestDto, caller: AuthUser) {
    const proposedIn = new Date(dto.proposedClockInAt);
    const proposedOut = new Date(dto.proposedClockOutAt);

    if (proposedOut <= proposedIn) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'proposedClockOutAt must be later than proposedClockInAt.',
      });
    }

    const log = await this.prisma.attendanceLog.findUnique({
      where: { id: dto.attendanceLogId },
    });

    if (!log) {
      throw new NotFoundException({
        code: 'ATTENDANCE_NOT_FOUND',
        message: 'Attendance log not found.',
      });
    }

    if (log.employeeId !== caller.employeeId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'You may only request corrections for your own attendance logs.',
      });
    }

    await this.attendanceService.ensurePeriodNotLocked(log.clockInAt);

    return this.prisma.correctionRequest.create({
      data: {
        attendanceLogId: dto.attendanceLogId,
        requestedBy: caller.employeeId,
        proposedClockInAt: proposedIn,
        proposedClockOutAt: proposedOut,
        reason: dto.reason.trim(),
        status: CorrectionStatus.PENDING,
      },
    });
  }

  async findAll(query: ListCorrectionsQueryDto, caller: AuthUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.CorrectionRequestWhereInput = {};

    if (caller.role === Role.WORKER) {
      where.requestedBy = caller.employeeId;
    } else if (caller.role === Role.SUPERVISOR) {
      where.requester = {
        OR: [{ supervisorId: caller.employeeId }, { supervisorId: null }],
      };
    }

    if (query.status) {
      where.status = query.status;
    }

    const [items, total] = await Promise.all([
      this.prisma.correctionRequest.findMany({
        where,
        include: {
          requester: {
            select: { id: true, employeeNo: true, firstName: true, lastName: true },
          },
          attendanceLog: {
            select: { id: true, clockInAt: true, clockOutAt: true, status: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.correctionRequest.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findOne(id: string, caller: AuthUser) {
    const req = await this.prisma.correctionRequest.findUnique({
      where: { id },
      include: {
        requester: {
          select: {
            id: true,
            employeeNo: true,
            firstName: true,
            lastName: true,
            supervisorId: true,
          },
        },
        attendanceLog: true,
      },
    });

    if (!req) {
      throw new NotFoundException({
        code: 'CORRECTION_NOT_FOUND',
        message: 'Correction request not found.',
      });
    }

    if (caller.role === Role.WORKER && req.requestedBy !== caller.employeeId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'Workers may only view their own correction requests.',
      });
    }

    if (
      caller.role === Role.SUPERVISOR &&
      req.requester.supervisorId !== null &&
      req.requester.supervisorId !== caller.employeeId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'Supervisors may only view correction requests from their own crew.',
      });
    }

    return req;
  }

  async cancel(id: string, caller: AuthUser) {
    const req = await this.prisma.correctionRequest.findUnique({ where: { id } });
    if (!req) {
      throw new NotFoundException({
        code: 'CORRECTION_NOT_FOUND',
        message: 'Correction request not found.',
      });
    }

    if (req.requestedBy !== caller.employeeId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'You may only cancel your own correction requests.',
      });
    }

    if (req.status !== CorrectionStatus.PENDING) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: 'Only PENDING correction requests can be cancelled.',
      });
    }

    return this.prisma.correctionRequest.update({
      where: { id },
      data: { status: CorrectionStatus.CANCELLED },
    });
  }

  async approve(id: string, dto: ReviewCorrectionDto, caller: AuthUser) {
    const req = await this.prisma.correctionRequest.findUnique({
      where: { id },
      include: { requester: true, attendanceLog: true },
    });

    if (!req) {
      throw new NotFoundException({
        code: 'CORRECTION_NOT_FOUND',
        message: 'Correction request not found.',
      });
    }

    if (
      caller.role === Role.SUPERVISOR &&
      req.requester.supervisorId !== null &&
      req.requester.supervisorId !== caller.employeeId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'Supervisors may only approve requests from their own crew.',
      });
    }

    if (req.status !== CorrectionStatus.PENDING) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Correction request is already ${req.status}.`,
      });
    }

    await this.attendanceService.ensurePeriodNotLocked(req.attendanceLog.clockInAt);

    const approved = await this.prisma.$transaction(async (tx) => {
      await tx.attendanceLog.update({
        where: { id: req.attendanceLogId },
        data: {
          clockInAt: req.proposedClockInAt,
          clockOutAt: req.proposedClockOutAt,
          status: AttendanceStatus.COMPLETED,
          isCorrected: true,
          remarks: `Correction approved: ${req.reason}`,
        },
      });

      return tx.correctionRequest.update({
        where: { id },
        data: {
          status: CorrectionStatus.APPROVED,
          reviewedBy: caller.userId,
          reviewedAt: new Date(),
          reviewNote: dto.reviewNote?.trim() ?? null,
        },
      });
    });

    await this.payrollService.recomputeOpenPeriodForDate(req.attendanceLog.clockInAt);

    return approved;
  }

  async reject(id: string, dto: ReviewCorrectionDto, caller: AuthUser) {
    const req = await this.prisma.correctionRequest.findUnique({
      where: { id },
      include: { requester: true },
    });

    if (!req) {
      throw new NotFoundException({
        code: 'CORRECTION_NOT_FOUND',
        message: 'Correction request not found.',
      });
    }

    if (
      caller.role === Role.SUPERVISOR &&
      req.requester.supervisorId !== null &&
      req.requester.supervisorId !== caller.employeeId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'Supervisors may only reject requests from their own crew.',
      });
    }

    if (req.status !== CorrectionStatus.PENDING) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Correction request is already ${req.status}.`,
      });
    }

    return this.prisma.correctionRequest.update({
      where: { id },
      data: {
        status: CorrectionStatus.REJECTED,
        reviewedBy: caller.userId,
        reviewedAt: new Date(),
        reviewNote: dto.reviewNote?.trim() ?? null,
      },
    });
  }
}
