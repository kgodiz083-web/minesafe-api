import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PayPeriodStatus, PayrollItemType } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class CreatePayPeriodDto {
  @ApiProperty({ example: '2026-10-01' })
  @IsDateString()
  periodStart!: string;

  @ApiProperty({ example: '2026-10-15' })
  @IsDateString()
  periodEnd!: string;
}

export class UpdatePayPeriodDto {
  @ApiPropertyOptional({ example: '2026-10-01' })
  @IsDateString()
  @IsOptional()
  periodStart?: string;

  @ApiPropertyOptional({ example: '2026-10-15' })
  @IsDateString()
  @IsOptional()
  periodEnd?: string;
}

export class ListPayPeriodsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PayPeriodStatus })
  @IsEnum(PayPeriodStatus)
  @IsOptional()
  status?: PayPeriodStatus;
}

export class ListPayrollRecordsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsUUID()
  @IsOptional()
  payPeriodId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsUUID()
  @IsOptional()
  employeeId?: string;
}

export class CreatePayrollItemDto {
  @ApiProperty({ enum: [PayrollItemType.ALLOWANCE, PayrollItemType.DEDUCTION] })
  @IsIn([PayrollItemType.ALLOWANCE, PayrollItemType.DEDUCTION])
  type!: PayrollItemType;

  @ApiProperty({ example: 'SSS Contribution' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  description!: string;

  @ApiProperty({ example: 500.0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount!: number;
}

export class UpdatePayrollItemDto {
  @ApiPropertyOptional({ example: 'Updated SSS Contribution' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: 550.0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  amount?: number;
}

export class CrewTotalsQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  payPeriodId!: string;
}
