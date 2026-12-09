import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RejectUserDto {
  @ApiProperty({ example: 'Duplicate registration or invalid employee details' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}
