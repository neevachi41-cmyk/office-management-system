import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Request } from 'express';
import {
  createUserSchema,
  paginationQuerySchema,
  registerDeviceTokenSchema,
  updateNotificationPreferencesSchema,
  updateUserSchema,
} from '@oms/shared';
import { AuthenticatedUser, CurrentUser, Roles } from '../common/decorators/auth.decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards/auth.guards';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { UsersService } from './users.service';

@ApiTags('Users & Hierarchy')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // Employees (Admin)
  @Get('employees')
  @Roles(Role.ADMIN)
  getEmployees(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(paginationQuerySchema))
    query: { page: number; limit: number; search?: string },
  ) {
    return this.usersService.listEmployees(user.companyId, query.page, query.limit, query.search);
  }

  @Post('employees')
  @Roles(Role.ADMIN)
  createEmployee(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createUserSchema)) body: any,
    @Req() req: Request,
  ) {
    return this.usersService.createEmployee(user, body, req.ip);
  }

  @Patch('employees/:id')
  @Roles(Role.ADMIN)
  updateEmployee(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: any,
    @Req() req: Request,
  ) {
    return this.usersService.updateEmployee(user, id, body, req.ip);
  }

  @Delete('employees/:id')
  @Roles(Role.ADMIN)
  deleteEmployee(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.usersService.deleteEmployee(user, id, req.ip);
  }

  @Get('employees/:id/interns')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  getEmployeeInterns(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(paginationQuerySchema))
    query: { page: number; limit: number; search?: string },
  ) {
    return this.usersService.getEmployeeInterns(user, id, query.page, query.limit, query.search);
  }

  // Interns (Employee under self, or Admin)
  @Get('interns')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  getInterns(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(paginationQuerySchema))
    query: { page: number; limit: number; search?: string },
  ) {
    return this.usersService.listInterns(user, query.page, query.limit, query.search);
  }

  @Post('interns')
  @Roles(Role.EMPLOYEE)
  createIntern(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createUserSchema)) body: any,
    @Req() req: Request,
  ) {
    return this.usersService.createIntern(user, body, req.ip);
  }

  @Patch('interns/:id')
  @Roles(Role.EMPLOYEE, Role.ADMIN)
  updateIntern(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: any,
    @Req() req: Request,
  ) {
    return this.usersService.updateIntern(user, id, body, req.ip);
  }

  @Delete('interns/:id')
  @Roles(Role.EMPLOYEE, Role.ADMIN)
  deleteIntern(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.usersService.deleteIntern(user, id, req.ip);
  }

  // Self profile & preferences
  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getMe(user.id);
  }

  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateUserSchema)) body: any,
  ) {
    return this.usersService.updateMe(user.id, body);
  }

  @Patch('me/notification-preferences')
  updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateNotificationPreferencesSchema)) body: any,
  ) {
    return this.usersService.updateNotificationPreferences(user.id, body);
  }

  @Post('me/device-token')
  registerDeviceToken(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(registerDeviceTokenSchema))
    body: { token: string; platform: 'ANDROID' | 'IOS' | 'WEB' },
  ) {
    return this.usersService.registerDeviceToken(user.id, body.token, body.platform);
  }
}
