import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { CreateMineSiteDto, UpdateMineSiteDto } from './dto/mine-site.dto';
import { CreatePositionDto, UpdatePositionDto } from './dto/position.dto';
import { CreateShiftDto, UpdateShiftDto } from './dto/shift.dto';
import { OrganizationService } from './organization.service';

@ApiTags('Positions')
@ApiBearerAuth()
@Controller('positions')
export class PositionsController {
  constructor(private readonly orgService: OrganizationService) {}

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Create a position (ADM)' })
  create(@Body() dto: CreatePositionDto) {
    return this.orgService.createPosition(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List positions' })
  findAll(@Query() query: PaginationQueryDto) {
    return this.orgService.findAllPositions(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one position' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.orgService.findOnePosition(id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Update a position (ADM)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePositionDto) {
    return this.orgService.updatePosition(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Delete a position (ADM; 409 if referenced)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.orgService.deletePosition(id);
  }
}

@ApiTags('Mine Sites')
@ApiBearerAuth()
@Controller('mine-sites')
export class MineSitesController {
  constructor(private readonly orgService: OrganizationService) {}

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Create a mine site (ADM)' })
  create(@Body() dto: CreateMineSiteDto) {
    return this.orgService.createMineSite(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List mine sites' })
  findAll(@Query() query: PaginationQueryDto) {
    return this.orgService.findAllMineSites(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one mine site' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.orgService.findOneMineSite(id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Update a mine site (ADM)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMineSiteDto) {
    return this.orgService.updateMineSite(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Delete a mine site (ADM; 409 if referenced)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.orgService.deleteMineSite(id);
  }
}

@ApiTags('Shifts')
@ApiBearerAuth()
@Controller('shifts')
export class ShiftsController {
  constructor(private readonly orgService: OrganizationService) {}

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Create a shift (ADM)' })
  create(@Body() dto: CreateShiftDto) {
    return this.orgService.createShift(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List shifts' })
  findAll(@Query() query: PaginationQueryDto) {
    return this.orgService.findAllShifts(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one shift' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.orgService.findOneShift(id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Update a shift (ADM)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateShiftDto) {
    return this.orgService.updateShift(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Delete a shift (ADM; 409 if referenced)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.orgService.deleteShift(id);
  }
}
