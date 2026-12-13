import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountStatus, EmploymentStatus, Prisma, Role } from '@prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { ListEmployeesQueryDto } from './dto/list-employees-query.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService) {}

  private buildSelect(includeDailyRate: boolean): Prisma.EmployeeSelect {
    return {
      id: true,
      employeeNo: true,
      firstName: true,
      lastName: true,
      contactNo: true,
      positionId: true,
      siteId: true,
      shiftId: true,
      supervisorId: true,
      dailyRate: includeDailyRate,
      hireDate: true,
      employmentStatus: true,
      deletedAt: true,
      createdAt: true,
      updatedAt: true,
      position: { select: { id: true, title: true } },
      site: { select: { id: true, name: true } },
      shift: { select: { id: true, name: true, startTime: true, endTime: true } },
      supervisor: {
        select: { id: true, employeeNo: true, firstName: true, lastName: true },
      },
    };
  }

  async create(dto: CreateEmployeeDto, caller: AuthUser) {
    if (caller.role === Role.SUPERVISOR && dto.dailyRate !== undefined) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_FIELD',
        message: 'Only Payroll Officers and Admins may set dailyRate.',
      });
    }

    const supervisorId =
      caller.role === Role.SUPERVISOR
        ? caller.employeeId
        : (dto.supervisorId ?? null);

    return this.prisma.employee.create({
      data: {
        employeeNo: dto.employeeNo.trim(),
        firstName: dto.firstName.trim(),
        lastName: dto.lastName.trim(),
        contactNo: dto.contactNo?.trim() ?? null,
        positionId: dto.positionId,
        siteId: dto.siteId,
        shiftId: dto.shiftId ?? null,
        supervisorId,
        dailyRate: dto.dailyRate ?? 800,
        hireDate: new Date(dto.hireDate),
        employmentStatus: dto.employmentStatus ?? EmploymentStatus.ACTIVE,
      },
      select: this.buildSelect(caller.role === Role.ADMIN),
    });
  }

  async findAll(query: ListEmployeesQueryDto, caller: AuthUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.EmployeeWhereInput = {
      deletedAt: null,
    };

    const andConditions: Prisma.EmployeeWhereInput[] = [];

    if (caller.role === Role.WORKER) {
      where.id = caller.employeeId;
    } else if (caller.role === Role.SUPERVISOR) {
      andConditions.push({
        OR: [
          { supervisorId: caller.employeeId },
          { supervisorId: null },
          { id: caller.employeeId },
        ],
      });
    }

    if (query.siteId) where.siteId = query.siteId;
    if (query.employmentStatus) where.employmentStatus = query.employmentStatus;

    if (query.search) {
      const search = query.search.trim();
      andConditions.push({
        OR: [
          { employeeNo: { contains: search, mode: 'insensitive' } },
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const canSeeRate =
      caller.role === Role.ADMIN ||
      caller.role === Role.PAYROLL_OFFICER ||
      caller.role === Role.WORKER;

    const [items, total] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        select: this.buildSelect(canSeeRate),
        orderBy: { employeeNo: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.employee.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findOne(id: string, caller: AuthUser) {
    if (caller.role === Role.WORKER && caller.employeeId !== id) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'Workers may only view their own employee profile.',
      });
    }

    const canSeeRate =
      caller.role === Role.ADMIN ||
      caller.role === Role.PAYROLL_OFFICER ||
      caller.role === Role.WORKER;

    const employee = await this.prisma.employee.findFirst({
      where: { id, deletedAt: null },
      select: this.buildSelect(canSeeRate),
    });

    if (!employee) {
      throw new NotFoundException({
        code: 'EMPLOYEE_NOT_FOUND',
        message: 'Employee not found.',
      });
    }

    if (
      caller.role === Role.SUPERVISOR &&
      employee.supervisorId !== null &&
      employee.supervisorId !== caller.employeeId &&
      employee.id !== caller.employeeId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'Supervisors may only view employees in their own crew.',
      });
    }

    return employee;
  }

  async update(id: string, dto: UpdateEmployeeDto, caller: AuthUser) {
    const existing = await this.prisma.employee.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'EMPLOYEE_NOT_FOUND',
        message: 'Employee not found.',
      });
    }

    if (caller.role === Role.SUPERVISOR) {
      if (existing.supervisorId !== caller.employeeId) {
        throw new ForbiddenException({
          code: 'FORBIDDEN_SCOPE',
          message: 'Supervisors may only update employees in their own crew.',
        });
      }
      if (dto.dailyRate !== undefined) {
        throw new ForbiddenException({
          code: 'FORBIDDEN_FIELD',
          message: 'Only Payroll Officers and Admins may change dailyRate.',
        });
      }
    }

    if (caller.role === Role.PAYROLL_OFFICER) {
      const otherFields = Object.keys(dto).filter(
        (key) => key !== 'dailyRate' && (dto as Record<string, unknown>)[key] !== undefined,
      );
      if (otherFields.length > 0) {
        throw new ForbiddenException({
          code: 'FORBIDDEN_FIELD',
          message: 'Payroll Officers may only update dailyRate.',
        });
      }
    }

    const canSeeRate =
      caller.role === Role.ADMIN ||
      caller.role === Role.PAYROLL_OFFICER ||
      caller.role === Role.WORKER;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.employee.update({
        where: { id },
        data: {
          ...(dto.firstName !== undefined ? { firstName: dto.firstName.trim() } : {}),
          ...(dto.lastName !== undefined ? { lastName: dto.lastName.trim() } : {}),
          ...(dto.contactNo !== undefined ? { contactNo: dto.contactNo?.trim() ?? null } : {}),
          ...(dto.positionId !== undefined ? { positionId: dto.positionId } : {}),
          ...(dto.siteId !== undefined ? { siteId: dto.siteId } : {}),
          ...(dto.shiftId !== undefined ? { shiftId: dto.shiftId } : {}),
          ...(dto.supervisorId !== undefined ? { supervisorId: dto.supervisorId } : {}),
          ...(dto.dailyRate !== undefined ? { dailyRate: dto.dailyRate } : {}),
          ...(dto.hireDate !== undefined ? { hireDate: new Date(dto.hireDate) } : {}),
          ...(dto.employmentStatus !== undefined
            ? { employmentStatus: dto.employmentStatus }
            : {}),
        },
        select: this.buildSelect(canSeeRate),
      });

      if (
        dto.employmentStatus === EmploymentStatus.ACTIVE &&
        (caller.role === Role.ADMIN || caller.role === Role.SUPERVISOR)
      ) {
        await tx.user.updateMany({
          where: {
            employeeId: id,
            accountStatus: { in: [AccountStatus.PENDING, AccountStatus.DISABLED] },
            ...(caller.role === Role.SUPERVISOR ? { role: Role.WORKER } : {}),
          },
          data: {
            accountStatus: AccountStatus.ACTIVE,
            approvedBy: caller.userId,
          },
        });
      } else if (
        dto.employmentStatus === EmploymentStatus.RESIGNED &&
        (caller.role === Role.ADMIN || caller.role === Role.SUPERVISOR)
      ) {
        await tx.user.updateMany({
          where: {
            employeeId: id,
            ...(caller.role === Role.SUPERVISOR ? { role: Role.WORKER } : {}),
          },
          data: { accountStatus: AccountStatus.DISABLED },
        });
      }

      if (dto.positionId !== undefined && caller.role === Role.ADMIN) {
        const position = await tx.position.findUnique({
          where: { id: dto.positionId },
          select: { title: true },
        });
        if (position) {
          const title = position.title.toLowerCase();
          const syncedRole =
            title.includes('admin') || title.includes('owner')
              ? Role.ADMIN
              : title.includes('supervisor')
                ? Role.SUPERVISOR
                : title.includes('payroll')
                  ? Role.PAYROLL_OFFICER
                  : Role.WORKER;

          await tx.user.updateMany({
            where: { employeeId: id },
            data: { role: syncedRole },
          });
        }
      }

      return updated;
    });
  }

  async archive(id: string, caller: AuthUser) {
    if (id === caller.employeeId) {
      throw new BadRequestException({
        code: 'CANNOT_DELETE_SELF',
        message: 'You cannot archive your own account.',
      });
    }

    const existing = await this.prisma.employee.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'EMPLOYEE_NOT_FOUND',
        message: 'Employee not found.',
      });
    }

    if (caller.role === Role.SUPERVISOR && existing.supervisorId !== caller.employeeId) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_SCOPE',
        message: 'Supervisors may only archive employees in their own crew.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: { employeeId: id },
        data: { accountStatus: AccountStatus.DISABLED },
      });

      return tx.employee.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          employmentStatus: EmploymentStatus.RESIGNED,
        },
        select: {
          id: true,
          employeeNo: true,
          employmentStatus: true,
          deletedAt: true,
        },
      });
    });
  }
}
