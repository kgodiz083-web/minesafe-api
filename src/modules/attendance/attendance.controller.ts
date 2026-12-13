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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SiteIpGuard } from '../../common/guards/site-ip.guard';
import { AttendanceService } from './attendance.service';
import {
  ClockInDto,
  DailyAttendanceQueryDto,
  ListAttendanceQueryDto,
  UpdateAttendanceDto,
} from './dto/attendance.dto';

@ApiTags('Attendance')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Post('clock-in')
  @Roles(Role.WORKER, Role.SUPERVISOR, Role.PAYROLL_OFFICER, Role.ADMIN)
  @UseGuards(SiteIpGuard)
  @ApiOperation({ summary: 'Clock in for self at server time (All roles)' })
  clockIn(@Body() dto: ClockInDto, @CurrentUser() caller: AuthUser) {
    return this.attendanceService.clockIn(dto, caller);
  }

  @Post('clock-out')
  @Roles(Role.WORKER, Role.SUPERVISOR, Role.PAYROLL_OFFICER, Role.ADMIN)
  @UseGuards(SiteIpGuard)
  @ApiOperation({ summary: 'Close open shift and return summary (All roles)' })
  clockOut(@CurrentUser() caller: AuthUser) {
    return this.attendanceService.clockOut(caller);
  }

  @Get('current')
  @Roles(Role.WORKER, Role.SUPERVISOR, Role.PAYROLL_OFFICER, Role.ADMIN)
  @ApiOperation({ summary: 'Get own open shift with elapsed seconds (All roles)' })
  getCurrent(@CurrentUser() caller: AuthUser) {
    return this.attendanceService.getCurrent(caller);
  }

  @Get('daily')
  @Roles(Role.SUPERVISOR, Role.PAYROLL_OFFICER, Role.ADMIN)
  @ApiOperation({ summary: 'Get daily present, late, and absent employees (SUP crew, PAY, ADM)' })
  getDaily(@Query() query: DailyAttendanceQueryDto, @CurrentUser() caller: AuthUser) {
    return this.attendanceService.getDaily(query, caller);
  }

  @Get()
  @ApiOperation({ summary: 'List attendance logs within caller scope' })
  findAll(@Query() query: ListAttendanceQueryDto, @CurrentUser() caller: AuthUser) {
    return this.attendanceService.findAll(query, caller);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one attendance log within caller scope' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthUser) {
    return this.attendanceService.findOne(id, caller);
  }

  @Patch(':id')
  @Roles(Role.SUPERVISOR, Role.ADMIN)
  @ApiOperation({ summary: 'Edit attendance times directly (SUP crew, ADM; blocked if COMPLETED)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAttendanceDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.attendanceService.update(id, dto, caller);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Void an attendance record (ADM)' })
  voidLog(@Param('id', ParseUUIDPipe) id: string) {
    return this.attendanceService.voidLog(id);
  }
}
