import { Module } from '@nestjs/common';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';
import { CorrectionRequestsController } from './correction-requests.controller';
import { CorrectionRequestsService } from './correction-requests.service';

@Module({
  controllers: [AttendanceController, CorrectionRequestsController],
  providers: [AttendanceService, CorrectionRequestsService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
