import { Module } from '@nestjs/common';
import {
  MineSitesController,
  PositionsController,
  ShiftsController,
} from './organization.controller';
import { OrganizationService } from './organization.service';

@Module({
  controllers: [PositionsController, MineSitesController, ShiftsController],
  providers: [OrganizationService],
})
export class OrganizationModule {}
