import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreatePositionDto {
  @ApiProperty({ example: 'Blaster' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  title!: string;
}

export class UpdatePositionDto extends CreatePositionDto {}
