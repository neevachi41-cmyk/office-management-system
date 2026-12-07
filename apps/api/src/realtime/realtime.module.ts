import { Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Role } from '@prisma/client';
import { Subscription } from 'rxjs';
import { Server, Socket } from 'socket.io';
import { SOCKET_EVENTS } from '@oms/shared';
import { AuthModule } from '../auth/auth.module';
import { DomainEventsService, TaskDomainEvent } from '../common/events/domain-events';
import { PrismaService } from '../prisma/prisma.module';

interface SocketUser {
  id: string;
  companyId: string;
  role: Role;
  parentId: string | null;
}

@WebSocketGateway({
  cors: { origin: '*', credentials: true },
  namespace: '/realtime',
})
@Injectable()
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(RealtimeGateway.name);
  private subscription: Subscription | null = null;

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly events: DomainEventsService,
  ) {}

  onModuleInit() {
    this.subscription = this.events.events$.subscribe((ev) => {
      this.broadcastEvent(ev);
    });
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }

  async handleConnection(client: Socket) {
    try {
      const token =
        (client.handshake.auth?.token as string) ??
        (client.handshake.headers.authorization?.replace('Bearer ', '') as string);

      if (!token) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<{ sub: string }>(token, {
        secret: this.config.get<string>('JWT_ACCESS_SECRET') ?? 'dev-access-secret-change-me',
      });

      const user = await this.prisma.user.findFirst({
        where: { id: payload.sub, deletedAt: null, status: 'ACTIVE' },
        select: { id: true, companyId: true, role: true, parentId: true },
      });

      if (!user) {
        client.disconnect(true);
        return;
      }

      (client.data as { user: SocketUser }).user = user;

      // Join scoped rooms
      await client.join(`user:${user.id}`);
      if (user.role === Role.ADMIN) {
        await client.join(`company:${user.companyId}:admin`);
      } else if (user.role === Role.EMPLOYEE) {
        await client.join(`employee:${user.id}:team`);
      }

      // Catchup missed events if `since` timestamp provided
      const since = client.handshake.query.since as string | undefined;
      if (since) {
        const sinceDate = new Date(since);
        if (!Number.isNaN(sinceDate.getTime())) {
          const missed = await this.prisma.activityLog.findMany({
            where: {
              companyId: user.companyId,
              createdAt: { gt: sinceDate },
              deletedAt: null,
            },
            orderBy: { createdAt: 'asc' },
            take: 50,
          });
          client.emit('events.catchup', missed);
        }
      }
    } catch (err) {
      this.logger.warn(`Socket auth failed: ${(err as Error).message}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`Socket disconnected: ${client.id}`);
  }

  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() client: Socket, @MessageBody() data: unknown) {
    client.emit('pong', { received: data, ts: new Date().toISOString() });
  }

  private broadcastEvent(ev: TaskDomainEvent) {
    if (!this.server) return;

    const eventName =
      ev.type === 'TaskAssigned'
        ? SOCKET_EVENTS.TASK_CREATED
        : ev.type === 'TaskCommented'
          ? SOCKET_EVENTS.TASK_COMMENTED
          : ev.type === 'TaskStarted' || ev.type === 'TaskCompleted' || ev.type === 'TaskApproved' || ev.type === 'TaskRejected'
            ? SOCKET_EVENTS.TASK_STATUS_CHANGED
            : SOCKET_EVENTS.TASK_UPDATED;

    // Target rooms strictly by role & hierarchy
    const targetRooms = new Set<string>();
    targetRooms.add(`user:${ev.assigneeId}`);

    if (ev.assigneeRole === Role.EMPLOYEE) {
      targetRooms.add(`company:${ev.companyId}:admin`);
    } else if (ev.assigneeRole === Role.INTERN) {
      // Employee gets live updates for their interns
      if (ev.assigneeParentId) {
        targetRooms.add(`employee:${ev.assigneeParentId}:team`);
        targetRooms.add(`user:${ev.assigneeParentId}`);
      }
      // Admin dashboard live stats refresh (without sending intern push/email notifications)
      targetRooms.add(`company:${ev.companyId}:admin`);
    }

    for (const room of targetRooms) {
      this.server.to(room).emit(eventName, ev);
      this.server.to(room).emit(SOCKET_EVENTS.DASHBOARD_STATS_UPDATED, {
        companyId: ev.companyId,
        taskId: ev.taskId,
        ts: new Date().toISOString(),
      });
    }
  }
}

@Module({
  imports: [AuthModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
