import { ApiPropertyOptional } from '@nestjs/swagger';
import { AttendanceStatus } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ClockInDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to employee home site' })
  @IsUUID()
  @IsOptional()
  siteId?: string;
}

export class ListAttendanceQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2026-10-16' })
  @IsDateString()
  @IsOptional()
  date?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsUUID()
  @IsOptional()
  siteId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsUUID()
  @IsOptional()
  employeeId?: string;

  @ApiPropertyOptional({ enum: AttendanceStatus })
  @IsEnum(AttendanceStatus)
  @IsOptional()
  status?: AttendanceStatus;
}

export class DailyAttendanceQueryDto {
  @ApiPropertyOptional({ example: '2026-10-16' })
  @IsDateString()
  @IsOptional()
  date?: string;
}

export class UpdateAttendanceDto {
  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  clockInAt?: string;

  @ApiPropertyOptional()
  @IsDateString()
  @IsOptional()
  clockOutAt?: string;

  @ApiPropertyOptional({ enum: AttendanceStatus })
  @IsEnum(AttendanceStatus)
  @IsOptional()
  status?: AttendanceStatus;

  @ApiPropertyOptional()
  @IsString()
  @IsNotEmpty()
  remarks!: string;
}
