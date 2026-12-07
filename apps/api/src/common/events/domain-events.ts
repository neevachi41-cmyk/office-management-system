import { Global, Injectable, Module } from '@nestjs/common';
import { Subject } from 'rxjs';
import { Role, TaskStatus } from '@prisma/client';

export type TaskDomainEvent =
  | {
      type: 'TaskAssigned';
      companyId: string;
      taskId: string;
      actorId: string;
      actorRole: Role;
      assigneeId: string;
      assigneeRole: Role;
      assigneeParentId: string | null;
    }
  | {
      type: 'TaskUpdated' | 'TaskStarted' | 'TaskCompleted' | 'TaskApproved' | 'TaskRejected';
      companyId: string;
      taskId: string;
      actorId: string;
      actorRole: Role;
      assigneeId: string;
      assigneeRole: Role;
      assigneeParentId: string | null;
      creatorId: string;
      oldStatus?: TaskStatus;
      newStatus?: TaskStatus;
      progressPercent?: number;
      comment?: string;
    }
  | {
      type: 'TaskCommented';
      companyId: string;
      taskId: string;
      actorId: string;
      actorRole: Role;
      assigneeId: string;
      assigneeRole: Role;
      assigneeParentId: string | null;
      creatorId: string;
      message: string;
    };

@Injectable()
export class DomainEventsService {
  private readonly subject = new Subject<TaskDomainEvent>();
  readonly events$ = this.subject.asObservable();

  emit(event: TaskDomainEvent) {
    this.subject.next(event);
  }
}

@Global()
@Module({
  providers: [DomainEventsService],
  exports: [DomainEventsService],
})
export class DomainEventsModule {}
