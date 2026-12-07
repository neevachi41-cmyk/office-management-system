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
  addTaskCommentSchema,
  createTaskSchema,
  reassignTaskSchema,
  rejectTaskSchema,
  reviewTaskSchema,
  taskFilterQuerySchema,
  taskLinkInputSchema,
  updateTaskProgressSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
} from '@oms/shared';
import { AuthenticatedUser, CurrentUser, Roles } from '../common/decorators/auth.decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards/auth.guards';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { TasksService } from './tasks.service';

@ApiTags('Tasks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Post()
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  createTask(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTaskSchema, 422)) body: any,
    @Req() req: Request,
  ) {
    return this.tasksService.createTask(user, body, req.ip);
  }

  @Get()
  listTasks(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(taskFilterQuerySchema)) query: any,
  ) {
    return this.tasksService.listTasks(user, query);
  }

  @Get(':id')
  getTask(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.tasksService.getTaskById(user, id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  updateTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateTaskSchema, 422)) body: any,
    @Req() req: Request,
  ) {
    return this.tasksService.updateTask(user, id, body, req.ip);
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  deleteTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.tasksService.deleteTask(user, id, req.ip);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateTaskStatusSchema, 422)) body: any,
    @Req() req: Request,
  ) {
    return this.tasksService.updateStatus(user, id, body, req.ip);
  }

  @Patch(':id/progress')
  updateProgress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateTaskProgressSchema)) body: any,
    @Req() req: Request,
  ) {
    return this.tasksService.updateProgress(user, id, body.progressPercent, body.comment, req.ip);
  }

  @Post(':id/reassign')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  reassignTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reassignTaskSchema)) body: any,
    @Req() req: Request,
  ) {
    return this.tasksService.reassignTask(user, id, body.assignedTo, body.comment, req.ip);
  }

  @Post(':id/links')
  addLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(taskLinkInputSchema, 422)) body: any,
    @Req() req: Request,
  ) {
    return this.tasksService.addLink(user, id, body, req.ip);
  }

  @Delete(':id/links/:linkId')
  deleteLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('linkId') linkId: string,
    @Req() req: Request,
  ) {
    return this.tasksService.deleteLink(user, id, linkId, req.ip);
  }

  @Post(':id/comments')
  addComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addTaskCommentSchema)) body: { message: string },
    @Req() req: Request,
  ) {
    return this.tasksService.addComment(user, id, body.message, req.ip);
  }

  @Get(':id/activity')
  getActivity(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.tasksService.getTaskActivity(user, id);
  }

  @Post(':id/approve')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  approveTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewTaskSchema)) body: { comment?: string },
    @Req() req: Request,
  ) {
    return this.tasksService.approveTask(user, id, body?.comment, req.ip);
  }

  @Post(':id/reject')
  @Roles(Role.ADMIN, Role.EMPLOYEE)
  rejectTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rejectTaskSchema)) body: { comment: string },
    @Req() req: Request,
  ) {
    return this.tasksService.rejectTask(user, id, body.comment, req.ip);
  }

  @Patch(':id/checklists/:itemId/toggle')
  toggleChecklist(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
  ) {
    return this.tasksService.toggleChecklistItem(user, id, itemId);
  }
}
