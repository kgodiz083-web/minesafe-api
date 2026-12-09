import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import {
  CreatePayPeriodDto,
  CreatePayrollItemDto,
  CrewTotalsQueryDto,
  ListPayPeriodsQueryDto,
  ListPayrollRecordsQueryDto,
  UpdatePayPeriodDto,
  UpdatePayrollItemDto,
} from './dto/payroll.dto';
import { PayrollService } from './payroll.service';

@ApiTags('Pay Periods')
@ApiBearerAuth()
@Controller('pay-periods')
export class PayPeriodsController {
  constructor(private readonly payrollService: PayrollService) {}

  @Post()
  @Roles(Role.PAYROLL_OFFICER, Role.ADMIN)
  @ApiOperation({ summary: 'Create a PENDING pay period (PAY, ADM)' })
  create(@Body() dto: CreatePayPeriodDto, @CurrentUser() caller: AuthUser) {
    return this.payrollService.createPayPeriod(dto, caller);
  }

  @Get()
  @Roles(Role.PAYROLL_OFFICER, Role.ADMIN)
  @ApiOperation({ summary: 'List pay periods (PAY, ADM)' })
  findAll(@Query() query: ListPayPeriodsQueryDto) {
    return this.payrollService.findAllPayPeriods(query);
  }

  @Get(':id')
  @Roles(Role.PAYROLL_OFFICER, Role.ADMIN)
  @ApiOperation({ summary: 'Get pay period details with totals (PAY, ADM)' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.payrollService.findOnePayPeriod(id);
  }

  @Patch(':id')
  @Roles(Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Edit pay period dates (PENDING only) (PAY)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePayPeriodDto) {
    return this.payrollService.updatePayPeriod(id, dto);
  }

  @Delete(':id')
  @Roles(Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Delete a PENDING pay period (PAY)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.payrollService.deletePayPeriod(id);
  }

  @Post(':id/compute')
  @Roles(Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Compute basic and overtime pay from completed attendance (PAY)' })
  compute(@Param('id', ParseUUIDPipe) id: string) {
    return this.payrollService.computePayPeriod(id);
  }

  @Post(':id/complete')
  @Roles(Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Lock pay period as COMPLETED (PAY)' })
  complete(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthUser) {
    return this.payrollService.completePayPeriod(id, caller);
  }

  @Get(':id/export')
  @Roles(Role.PAYROLL_OFFICER, Role.ADMIN)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="payroll-export.csv"')
  @ApiOperation({ summary: 'Export pay period records as CSV (PAY, ADM)' })
  exportCsv(@Param('id', ParseUUIDPipe) id: string) {
    return this.payrollService.exportPayPeriodCsv(id);
  }
}

@ApiTags('Payroll Records')
@ApiBearerAuth()
@Controller('payroll-records')
export class PayrollRecordsController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get()
  @Roles(Role.PAYROLL_OFFICER, Role.ADMIN)
  @ApiOperation({ summary: 'List payroll records by period or employee (PAY, ADM)' })
  findAll(@Query() query: ListPayrollRecordsQueryDto) {
    return this.payrollService.findAllRecords(query);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get own payslips and pay history' })
  findMe(@Query() query: PaginationQueryDto, @CurrentUser() caller: AuthUser) {
    return this.payrollService.findMyRecords(query, caller);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get payslip with all items (PAY, ADM, or own record)' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthUser) {
    return this.payrollService.findOneRecord(id, caller);
  }

  @Post(':id/items')
  @Roles(Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Add allowance or deduction item (PROCESSING only) (PAY)' })
  addItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePayrollItemDto,
  ) {
    return this.payrollService.addItem(id, dto);
  }
}

@ApiTags('Payroll Items')
@ApiBearerAuth()
@Controller('payroll-items')
export class PayrollItemsController {
  constructor(private readonly payrollService: PayrollService) {}

  @Patch(':id')
  @Roles(Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Update a payroll item (PROCESSING only) (PAY)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePayrollItemDto) {
    return this.payrollService.updateItem(id, dto);
  }

  @Delete(':id')
  @Roles(Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Remove a payroll item (PROCESSING only) (PAY)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.payrollService.removeItem(id);
  }
}

@ApiTags('Payroll Summary')
@ApiBearerAuth()
@Controller('payroll')
export class PayrollSummaryController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get('crew-totals')
  @Roles(Role.SUPERVISOR, Role.PAYROLL_OFFICER, Role.ADMIN)
  @ApiOperation({ summary: 'Crew-level payroll totals without individual amounts (SUP crew, PAY, ADM)' })
  getCrewTotals(@Query() query: CrewTotalsQueryDto, @CurrentUser() caller: AuthUser) {
    return this.payrollService.getCrewTotals(query, caller);
  }
}
