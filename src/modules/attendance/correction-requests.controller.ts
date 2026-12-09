import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CorrectionRequestsService } from './correction-requests.service';
import {
  CreateCorrectionRequestDto,
  ListCorrectionsQueryDto,
  ReviewCorrectionDto,
} from './dto/correction-request.dto';

@ApiTags('Correction Requests')
@ApiBearerAuth()
@Controller('correction-requests')
export class CorrectionRequestsController {
  constructor(private readonly correctionsService: CorrectionRequestsService) {}

  @Post()
  @Roles(Role.WORKER)
  @ApiOperation({ summary: 'Submit an attendance correction request (WRK)' })
  create(@Body() dto: CreateCorrectionRequestDto, @CurrentUser() caller: AuthUser) {
    return this.correctionsService.create(dto, caller);
  }

  @Get()
  @ApiOperation({ summary: 'List correction requests within caller scope' })
  findAll(@Query() query: ListCorrectionsQueryDto, @CurrentUser() caller: AuthUser) {
    return this.correctionsService.findAll(query, caller);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one correction request within caller scope' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthUser) {
    return this.correctionsService.findOne(id, caller);
  }

  @Delete(':id')
  @Roles(Role.WORKER)
  @ApiOperation({ summary: 'Cancel own PENDING correction request (WRK)' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthUser) {
    return this.correctionsService.cancel(id, caller);
  }

  @Post(':id/approve')
  @Roles(Role.SUPERVISOR, Role.ADMIN)
  @ApiOperation({ summary: 'Approve correction request and update attendance log (SUP crew, ADM)' })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewCorrectionDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.correctionsService.approve(id, dto, caller);
  }

  @Post(':id/reject')
  @Roles(Role.SUPERVISOR, Role.ADMIN)
  @ApiOperation({ summary: 'Reject correction request with review note (SUP crew, ADM)' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewCorrectionDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.correctionsService.reject(id, dto, caller);
  }
}
