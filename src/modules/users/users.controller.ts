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
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { RejectUserDto } from './dto/reject-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Create an active account for an employee directly (ADM)' })
  create(@Body() dto: CreateUserDto, @CurrentUser() caller: AuthUser) {
    return this.usersService.create(dto, caller);
  }

  @Get()
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @ApiOperation({ summary: 'List users (SUP sees PENDING WORKER requests only)' })
  findAll(@Query() query: ListUsersQueryDto, @CurrentUser() caller: AuthUser) {
    return this.usersService.findAll(query, caller);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Update user role, status, or unlock account (ADM)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Disable a user account (soft delete) (ADM)' })
  disable(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.disable(id);
  }

  @Post(':id/approve')
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @ApiOperation({ summary: 'Approve a pending user account (ADM, SUP for WORKER)' })
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() caller: AuthUser) {
    return this.usersService.approve(id, caller);
  }

  @Post(':id/reject')
  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @ApiOperation({ summary: 'Reject a pending user account with a reason (ADM, SUP for WORKER)' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectUserDto,
    @CurrentUser() caller: AuthUser,
  ) {
    return this.usersService.reject(id, dto, caller);
  }
}
