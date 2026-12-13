import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AccountStatus, EmploymentStatus, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const JWT_EXPIRES_IN_SECONDS = 28800; // 8 hours

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto, authHeader?: string) {
    let adminCreatorId: string | null = null;

    if (authHeader?.startsWith('Bearer ')) {
      try {
        const token = authHeader.slice(7).trim();
        const payload = await this.jwtService.verifyAsync<{ sub: string; role: Role }>(token);
        if (payload?.role === Role.ADMIN) {
          const adminUser = await this.prisma.user.findUnique({
            where: { id: payload.sub },
            select: { id: true, role: true, accountStatus: true },
          });
          if (
            adminUser &&
            adminUser.role === Role.ADMIN &&
            adminUser.accountStatus === AccountStatus.ACTIVE
          ) {
            adminCreatorId = adminUser.id;
          }
        }
      } catch {
        // Treat invalid/expired token as public self-registration
      }
    }

    if (dto.requestedRole === Role.ADMIN && !adminCreatorId) {
      throw new UnprocessableEntityException({
        code: 'VALIDATION_FAILED',
        message: 'ADMIN role cannot be requested during self-registration.',
      });
    }

    const emailNormalized = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email: emailNormalized },
    });
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_EXISTS',
        message: 'An account with this email already exists.',
      });
    }

    const [position, site] = await Promise.all([
      this.prisma.position.findUnique({ where: { id: dto.positionId } }),
      this.prisma.mineSite.findUnique({ where: { id: dto.siteId } }),
    ]);

    if (!position) {
      throw new NotFoundException({
        code: 'POSITION_NOT_FOUND',
        message: 'Selected position does not exist.',
      });
    }
    if (!site || !site.isActive) {
      throw new NotFoundException({
        code: 'SITE_NOT_FOUND',
        message: 'Selected mine site does not exist or is inactive.',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const employeeNo = `EMP-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const result = await this.prisma.$transaction(async (tx) => {
      const employee = await tx.employee.create({
        data: {
          employeeNo,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          contactNo: dto.contactNo?.trim() ?? null,
          positionId: dto.positionId,
          siteId: dto.siteId,
          shiftId: dto.shiftId ?? null,
          dailyRate: 800,
          hireDate: new Date(),
          employmentStatus: adminCreatorId
            ? EmploymentStatus.ACTIVE
            : EmploymentStatus.PENDING,
        },
      });

      const user = await tx.user.create({
        data: {
          employeeId: employee.id,
          email: emailNormalized,
          passwordHash,
          role: dto.requestedRole,
          accountStatus: adminCreatorId
            ? AccountStatus.ACTIVE
            : AccountStatus.PENDING,
          approvedBy: adminCreatorId,
        },
        select: {
          id: true,
          email: true,
          role: true,
          accountStatus: true,
          createdAt: true,
        },
      });

      return user;
    });

    return {
      message: adminCreatorId
        ? 'Account created and activated.'
        : 'Registration submitted. Your account is pending approval.',
      user: result,
    };
  }

  async login(dto: LoginDto) {
    const emailNormalized = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: emailNormalized },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_LOCKED',
        message: 'Account is temporarily locked due to failed login attempts. Try again later.',
      });
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      const nextAttempts = user.failedAttempts + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedAttempts: nextAttempts,
          lockedUntil: shouldLock
            ? new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000)
            : null,
        },
      });

      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    if (user.accountStatus === AccountStatus.PENDING) {
      throw new ForbiddenException({
        code: 'ACCOUNT_PENDING',
        message: 'Your account is pending approval by a supervisor or administrator.',
      });
    }

    if (user.accountStatus !== AccountStatus.ACTIVE) {
      throw new ForbiddenException({
        code: 'ACCOUNT_INACTIVE',
        message: 'Your account is not active.',
      });
    }

    if (user.failedAttempts > 0 || user.lockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedAttempts: 0, lockedUntil: null },
      });
    }

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      employeeId: user.employeeId,
      email: user.email,
      role: user.role,
    });

    return {
      accessToken,
      expiresIn: JWT_EXPIRES_IN_SECONDS,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
    };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        accountStatus: true,
        createdAt: true,
        employee: {
          select: {
            id: true,
            employeeNo: true,
            firstName: true,
            lastName: true,
            contactNo: true,
            dailyRate: true,
            hireDate: true,
            employmentStatus: true,
            position: { select: { id: true, title: true } },
            site: { select: { id: true, name: true, location: true } },
            shift: {
              select: {
                id: true,
                name: true,
                startTime: true,
                endTime: true,
                isOvernight: true,
                breakMinutes: true,
                graceMinutes: true,
              },
            },
            supervisor: {
              select: { id: true, firstName: true, lastName: true, employeeNo: true },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User not found.',
      });
    }

    return user;
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User not found.',
      });
    }

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Current password is incorrect.',
      });
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    return { message: 'Password updated successfully.' };
  }

  forgotPassword() {
    return {
      message:
        'If an account with that email exists, password reset instructions would be sent (demo mode: no e-mail is sent).',
    };
  }
}
