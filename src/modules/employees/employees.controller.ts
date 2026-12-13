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
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { ListEmployeesQueryDto } from './dto/list-employees-query.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { EmployeesService } from './employees.service';

@ApiTags('Employees')
@ApiBearerAuth()
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Post()
  @Roles(Role.SUPERVISOR, Role.ADMIN)
  @ApiOperation({ summary: 'Add an employee (SUP, ADM)' })
  create(@Body() dto: CreateEmployeeDto, @CurrentUser() caller: AuthUser) {
    return this.employeesService.create(dto, caller);
  }

  @Get()
  @Roles(Role.SUPERVISOR, Role.PAYROLL_OFFICER, Role.ADMIN, Role.WORKER)
  @ApiOperation({ summary: 'List and search employees (WRK sees own; SUP sees crew; rate hidden for SUP)' })
  findAll(@Query() query: ListEmployeesQueryDto, @CurrentUser() caller: AuthUser) {
    return this.employeesService.findAll(query, caller);
  }

  @Get(':id')
  @Roles(Role.SUPERVISOR, Role.PAYROLL_OFFICER, Role.ADMIN, Role.WORKER)
  @ApiOperation({ summary: 'Get one employee within scope' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthUser) {
    return this.employeesService.findOne(id, caller);
  }

  @Patch(':id')
  @Roles(Role.SUPERVISOR, Role.PAYROLL_OFFICER, Role.ADMIN)
  @ApiOperation({ summary: 'Update employee details (PAY rate only; SUP crew without rate)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEmployeeDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.employeesService.update(id, dto, caller);
  }

  @Delete(':id')
  @Roles(Role.SUPERVISOR, Role.ADMIN)
  @ApiOperation({ summary: 'Archive an employee (soft delete) (SUP crew, ADM)' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthUser) {
    return this.employeesService.archive(id, caller);
  }
}
