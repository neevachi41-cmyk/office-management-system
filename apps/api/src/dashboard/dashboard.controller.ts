import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { paginationQuerySchema } from '@oms/shared';
import { AuthenticatedUser, CurrentUser, Roles } from '../common/decorators/auth.decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards/auth.guards';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboards')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('admin/summary')
  @Roles(Role.ADMIN)
  getAdminSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboardService.getAdminSummary(user.companyId);
  }

  @Get('admin/employees')
  @Roles(Role.ADMIN)
  getAdminEmployees(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboardService.getAdminEmployees(user.companyId);
  }

  @Get('admin/employees/:id')
  @Roles(Role.ADMIN)
  getAdminEmployeeDetail(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.dashboardService.getAdminEmployeeDetail(user.companyId, id);
  }

  @Get('employee/summary')
  @Roles(Role.EMPLOYEE)
  getEmployeeSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboardService.getEmployeeSummary(user);
  }

  @Get('employee/interns')
  @Roles(Role.EMPLOYEE)
  getEmployeeInterns(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboardService.getEmployeeInternsDashboard(user);
  }

  @Get('intern/monthly')
  @Roles(Role.INTERN)
  getInternMonthly(
    @CurrentUser() user: AuthenticatedUser,
    @Query('month') month?: string,
  ) {
    return this.dashboardService.getInternMonthlyDashboard(user, month);
  }

  @Get('activity-feed')
  getActivityFeed(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(paginationQuerySchema))
    query: { page: number; limit: number },
  ) {
    return this.dashboardService.getActivityFeed(user, query.page, query.limit);
  }
}
