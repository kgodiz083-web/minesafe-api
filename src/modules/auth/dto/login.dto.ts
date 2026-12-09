import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'payroll.santos@minesafe.local' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'MineSafe@2026!' })
  @IsString()
  @IsNotEmpty()
  password!: string;
}
