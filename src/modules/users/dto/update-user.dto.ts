import { ApiPropertyOptional } from '@nestjs/swagger';
import { AccountStatus, Role } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';

export class UpdateUserDto {
  @ApiPropertyOptional({ enum: Role })
  @IsEnum(Role)
  @IsOptional()
  role?: Role;

  @ApiPropertyOptional({ enum: AccountStatus })
  @IsEnum(AccountStatus)
  @IsOptional()
  accountStatus?: AccountStatus;

  @ApiPropertyOptional({ description: 'Reset failed attempts and unlock account' })
  @IsBoolean()
  @IsOptional()
  unlock?: boolean;
}
