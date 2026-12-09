import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateMineSiteDto, UpdateMineSiteDto } from './dto/mine-site.dto';
import { CreatePositionDto, UpdatePositionDto } from './dto/position.dto';
import { CreateShiftDto, UpdateShiftDto } from './dto/shift.dto';

function parseTimeToDate(timeStr: string): Date {
  const normalized = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  return new Date(`1970-01-01T${normalized}.000Z`);
}

@Injectable()
export class OrganizationService {
  constructor(private readonly prisma: PrismaService) {}

  // --- Positions ---
  createPosition(dto: CreatePositionDto) {
    return this.prisma.position.create({ data: { title: dto.title.trim() } });
  }

  async findAllPositions(query: PaginationQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.PositionWhereInput = query.search
      ? { title: { contains: query.search.trim(), mode: 'insensitive' } }
      : {};

    const [items, total] = await Promise.all([
      this.prisma.position.findMany({
        where,
        orderBy: { title: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.position.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findOnePosition(id: string) {
    const item = await this.prisma.position.findUnique({ where: { id } });
    if (!item) {
      throw new NotFoundException({ code: 'POSITION_NOT_FOUND', message: 'Position not found.' });
    }
    return item;
  }

  async updatePosition(id: string, dto: UpdatePositionDto) {
    await this.findOnePosition(id);
    return this.prisma.position.update({
      where: { id },
      data: { title: dto.title.trim() },
    });
  }

  async deletePosition(id: string) {
    await this.findOnePosition(id);
    return this.prisma.position.delete({ where: { id } });
  }

  // --- Mine Sites ---
  createMineSite(dto: CreateMineSiteDto) {
    return this.prisma.mineSite.create({
      data: {
        name: dto.name.trim(),
        location: dto.location?.trim() ?? null,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async findAllMineSites(query: PaginationQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.MineSiteWhereInput = query.search
      ? {
          OR: [
            { name: { contains: query.search.trim(), mode: 'insensitive' } },
            { location: { contains: query.search.trim(), mode: 'insensitive' } },
          ],
        }
      : {};

    const [items, total] = await Promise.all([
      this.prisma.mineSite.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.mineSite.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findOneMineSite(id: string) {
    const item = await this.prisma.mineSite.findUnique({ where: { id } });
    if (!item) {
      throw new NotFoundException({ code: 'SITE_NOT_FOUND', message: 'Mine site not found.' });
    }
    return item;
  }

  async updateMineSite(id: string, dto: UpdateMineSiteDto) {
    await this.findOneMineSite(id);
    return this.prisma.mineSite.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.location !== undefined ? { location: dto.location?.trim() ?? null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async deleteMineSite(id: string) {
    await this.findOneMineSite(id);
    return this.prisma.mineSite.delete({ where: { id } });
  }

  // --- Shifts ---
  createShift(dto: CreateShiftDto) {
    return this.prisma.shift.create({
      data: {
        name: dto.name.trim(),
        startTime: parseTimeToDate(dto.startTime),
        endTime: parseTimeToDate(dto.endTime),
        isOvernight: dto.isOvernight ?? false,
        breakMinutes: dto.breakMinutes ?? 60,
        graceMinutes: dto.graceMinutes ?? 10,
      },
    });
  }

  async findAllShifts(query: PaginationQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.ShiftWhereInput = query.search
      ? { name: { contains: query.search.trim(), mode: 'insensitive' } }
      : {};

    const [items, total] = await Promise.all([
      this.prisma.shift.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.shift.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findOneShift(id: string) {
    const item = await this.prisma.shift.findUnique({ where: { id } });
    if (!item) {
      throw new NotFoundException({ code: 'SHIFT_NOT_FOUND', message: 'Shift not found.' });
    }
    return item;
  }

  async updateShift(id: string, dto: UpdateShiftDto) {
    await this.findOneShift(id);
    return this.prisma.shift.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.startTime !== undefined ? { startTime: parseTimeToDate(dto.startTime) } : {}),
        ...(dto.endTime !== undefined ? { endTime: parseTimeToDate(dto.endTime) } : {}),
        ...(dto.isOvernight !== undefined ? { isOvernight: dto.isOvernight } : {}),
        ...(dto.breakMinutes !== undefined ? { breakMinutes: dto.breakMinutes } : {}),
        ...(dto.graceMinutes !== undefined ? { graceMinutes: dto.graceMinutes } : {}),
      },
    });
  }

  async deleteShift(id: string) {
    await this.findOneShift(id);
    return this.prisma.shift.delete({ where: { id } });
  }
}
