import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountStatus, EmploymentStatus, Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { RejectUserDto } from './dto/reject-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const USER_PUBLIC_SELECT = {
  id: true,
  employeeId: true,
  email: true,
  role: true,
  accountStatus: true,
  approvedBy: true,
  failedAttempts: true,
  lockedUntil: true,
  createdAt: true,
  updatedAt: true,
  employee: {
    select: {
      id: true,
      employeeNo: true,
      firstName: true,
      lastName: true,
      employmentStatus: true,
      position: { select: { id: true, title: true } },
      site: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto, adminUser: AuthUser) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      include: { user: true },
    });

    if (!employee || employee.deletedAt) {
      throw new NotFoundException({
        code: 'EMPLOYEE_NOT_FOUND',
        message: 'Employee not found.',
      });
    }
    if (employee.user) {
      throw new ConflictException({
        code: 'USER_ALREADY_EXISTS',
        message: 'This employee already has a user account.',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const emailNormalized = dto.email.trim().toLowerCase();

    return this.prisma.$transaction(async (tx) => {
      if (employee.employmentStatus === EmploymentStatus.PENDING) {
        await tx.employee.update({
          where: { id: employee.id },
          data: { employmentStatus: EmploymentStatus.ACTIVE },
        });
      }

      return tx.user.create({
        data: {
          employeeId: dto.employeeId,
          email: emailNormalized,
          passwordHash,
          role: dto.role,
          accountStatus: AccountStatus.ACTIVE,
          approvedBy: adminUser.userId,
        },
        select: USER_PUBLIC_SELECT,
      });
    });
  }

  async findAll(query: ListUsersQueryDto, caller: AuthUser) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {};

    // Supervisor sees only PENDING WORKER requests
    if (caller.role === Role.SUPERVISOR) {
      where.role = Role.WORKER;
      where.accountStatus = AccountStatus.PENDING;
    } else {
      if (query.role) where.role = query.role;
      if (query.accountStatus) where.accountStatus = query.accountStatus;
    }

    if (query.search) {
      const search = query.search.trim();
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { employee: { firstName: { contains: search, mode: 'insensitive' } } },
        { employee: { lastName: { contains: search, mode: 'insensitive' } } },
        { employee: { employeeNo: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: USER_PUBLIC_SELECT,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async update(id: string, dto: UpdateUserDto) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User not found.',
      });
    }

    return this.prisma.user.update({
      where: { id },
      data: {
        role: dto.role,
        accountStatus: dto.accountStatus,
        ...(dto.unlock ? { failedAttempts: 0, lockedUntil: null } : {}),
      },
      select: USER_PUBLIC_SELECT,
    });
  }

  async disable(id: string) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User not found.',
      });
    }

    return this.prisma.user.update({
      where: { id },
      data: { accountStatus: AccountStatus.DISABLED },
      select: USER_PUBLIC_SELECT,
    });
  }

  async approve(id: string, caller: AuthUser) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      include: { employee: true },
    });

    if (!target) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User not found.',
      });
    }

    if (caller.role === Role.SUPERVISOR && target.role !== Role.WORKER) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_ROLE',
        message: 'Supervisors may only approve WORKER account requests.',
      });
    }

    if (target.accountStatus !== AccountStatus.PENDING) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Account is already ${target.accountStatus}.`,
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: target.employeeId },
        data: {
          employmentStatus: EmploymentStatus.ACTIVE,
          ...(caller.role === Role.SUPERVISOR && !target.employee.supervisorId
            ? { supervisorId: caller.employeeId }
            : {}),
        },
      });

      return tx.user.update({
        where: { id },
        data: {
          accountStatus: AccountStatus.ACTIVE,
          approvedBy: caller.userId,
        },
        select: USER_PUBLIC_SELECT,
      });
    });
  }

  async reject(id: string, dto: RejectUserDto, caller: AuthUser) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User not found.',
      });
    }

    if (caller.role === Role.SUPERVISOR && target.role !== Role.WORKER) {
      throw new ForbiddenException({
        code: 'FORBIDDEN_ROLE',
        message: 'Supervisors may only reject WORKER account requests.',
      });
    }

    if (target.accountStatus !== AccountStatus.PENDING) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Account is already ${target.accountStatus}.`,
      });
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        accountStatus: AccountStatus.REJECTED,
        approvedBy: caller.userId,
      },
      select: USER_PUBLIC_SELECT,
    });

    return {
      ...updated,
      rejectionReason: dto.reason,
    };
  }
}
