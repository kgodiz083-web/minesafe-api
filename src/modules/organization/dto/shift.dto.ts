import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/;

export class CreateShiftDto {
  @ApiProperty({ example: 'Mid Shift' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiProperty({ example: '14:00:00', description: 'HH:mm or HH:mm:ss' })
  @Matches(TIME_REGEX, { message: 'startTime must be HH:mm or HH:mm:ss' })
  startTime!: string;

  @ApiProperty({ example: '23:00:00', description: 'HH:mm or HH:mm:ss' })
  @Matches(TIME_REGEX, { message: 'endTime must be HH:mm or HH:mm:ss' })
  endTime!: string;

  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  isOvernight?: boolean;

  @ApiPropertyOptional({ default: 60 })
  @IsInt()
  @Min(0)
  @Max(180)
  @IsOptional()
  breakMinutes?: number;

  @ApiPropertyOptional({ default: 10 })
  @IsInt()
  @Min(0)
  @Max(60)
  @IsOptional()
  graceMinutes?: number;
}

export class UpdateShiftDto {
  @ApiPropertyOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ example: '14:00:00' })
  @Matches(TIME_REGEX, { message: 'startTime must be HH:mm or HH:mm:ss' })
  @IsOptional()
  startTime?: string;

  @ApiPropertyOptional({ example: '23:00:00' })
  @Matches(TIME_REGEX, { message: 'endTime must be HH:mm or HH:mm:ss' })
  @IsOptional()
  endTime?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isOvernight?: boolean;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @Max(180)
  @IsOptional()
  breakMinutes?: number;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  @IsOptional()
  graceMinutes?: number;
}
