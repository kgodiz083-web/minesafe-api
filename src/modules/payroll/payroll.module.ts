import { Module } from '@nestjs/common';
import {
  PayPeriodsController,
  PayrollItemsController,
  PayrollRecordsController,
  PayrollSummaryController,
} from './payroll.controller';
import { PayrollService } from './payroll.service';

@Module({
  controllers: [
    PayPeriodsController,
    PayrollRecordsController,
    PayrollItemsController,
    PayrollSummaryController,
  ],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}
