import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'Juan' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  firstName!: string;

  @ApiProperty({ example: 'Dela Cruz' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  lastName!: string;

  @ApiProperty({ example: 'juan.delacruz@minesafe.local' })
  @IsEmail()
  @MaxLength(120)
  email!: string;

  @ApiProperty({
    example: 'MineSafe@2026!',
    description: 'At least 10 characters with uppercase, lowercase, number, and special character',
  })
  @IsString()
  @MinLength(10)
  @MaxLength(100)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/, {
    message:
      'Password must contain uppercase, lowercase, number, and special character.',
  })
  password!: string;

  @ApiProperty({ enum: Role, example: Role.WORKER })
  @IsEnum(Role)
  requestedRole!: Role;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  positionId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  siteId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsUUID()
  @IsOptional()
  shiftId?: string;

  @ApiPropertyOptional({ example: '09171234567' })
  @IsString()
  @MaxLength(20)
  @IsOptional()
  contactNo?: string;
}
