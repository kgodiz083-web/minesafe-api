import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CorrectionStatus } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class CreateCorrectionRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  attendanceLogId!: string;

  @ApiProperty({ example: '2026-10-16T06:00:00.000Z' })
  @IsDateString()
  proposedClockInAt!: string;

  @ApiProperty({ example: '2026-10-16T15:00:00.000Z' })
  @IsDateString()
  proposedClockOutAt!: string;

  @ApiProperty({ example: 'Forgot to clock out before leaving site.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class ReviewCorrectionDto {
  @ApiPropertyOptional({ example: 'Verified with site guard log.' })
  @IsString()
  @MaxLength(500)
  @IsOptional()
  reviewNote?: string;
}

export class ListCorrectionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: CorrectionStatus })
  @IsEnum(CorrectionStatus)
  @IsOptional()
  status?: CorrectionStatus;
}
