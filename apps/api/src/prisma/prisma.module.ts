import { Global, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { createDemoPrismaClient } from './demo-prisma.service';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    if (process.env.SKIP_DB_CONNECT === 'true' || process.env.DEMO_MODE === 'true') {
      return;
    }
    await this.$connect();
  }

  async onModuleDestroy() {
    if (process.env.SKIP_DB_CONNECT === 'true' || process.env.DEMO_MODE === 'true') {
      return;
    }
    await this.$disconnect();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PrismaService,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const isDemo = config.get<string>('DEMO_MODE') === 'true' || process.env.DEMO_MODE === 'true';
        if (isDemo) {
          return createDemoPrismaClient() as unknown as PrismaService;
        }
        return new PrismaService();
      },
    },
  ],
  exports: [PrismaService],
})
export class PrismaModule {}
