import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private readonly memoryFallback = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly configService: ConfigService) {
    const redisUrl = this.configService.get<string>('REDIS_URL');
    const disableRedis =
      this.configService.get<string>('DISABLE_REDIS') === 'true' ||
      process.env.DISABLE_REDIS === 'true';
    if (redisUrl && !disableRedis) {
      try {
        this.client = new Redis(redisUrl, {
          maxRetriesPerRequest: null,
          lazyConnect: true,
          retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
        });
        this.client.on('error', (err) => {
          this.logger.warn(`Redis connection warning (using memory fallback): ${err.message}`);
        });
      } catch (err) {
        this.logger.warn(`Redis init failed, using memory fallback: ${(err as Error).message}`);
        this.client = null;
      }
    }
  }

  getBullConnection(): { host: string; port: number; password?: string } | null {
    const redisUrl = this.configService.get<string>('REDIS_URL');
    const disableRedis =
      this.configService.get<string>('DISABLE_REDIS') === 'true' ||
      process.env.DISABLE_REDIS === 'true';
    if (!redisUrl || disableRedis) {
      return null;
    }
    try {
      const parsed = new URL(redisUrl);
      return {
        host: parsed.hostname || 'localhost',
        port: Number(parsed.port || 6379),
        ...(parsed.password ? { password: parsed.password } : {}),
      };
    } catch {
      return { host: 'localhost', port: 6379 };
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    try {
      if (this.client && this.client.status === 'ready') {
        const raw = await this.client.get(key);
        return raw ? (JSON.parse(raw) as T) : null;
      }
    } catch {
      // fall through to memory fallback
    }
    const entry = this.memoryFallback.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memoryFallback.delete(key);
      return null;
    }
    return JSON.parse(entry.value) as T;
  }

  async setJson(key: string, value: unknown, ttlSeconds = 45): Promise<void> {
    const serialized = JSON.stringify(value);
    try {
      if (this.client && this.client.status === 'ready') {
        await this.client.set(key, serialized, 'EX', ttlSeconds);
        return;
      }
    } catch {
      // fall through
    }
    this.memoryFallback.set(key, {
      value: serialized,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async delByPrefix(prefix: string): Promise<void> {
    for (const key of Array.from(this.memoryFallback.keys())) {
      if (key.startsWith(prefix)) {
        this.memoryFallback.delete(key);
      }
    }
    try {
      if (this.client && this.client.status === 'ready') {
        const keys = await this.client.keys(`${prefix}*`);
        if (keys.length > 0) {
          await this.client.del(...keys);
        }
      }
    } catch {
      // ignore
    }
  }

  async ping(): Promise<boolean> {
    if (!this.client) return false;
    try {
      const res = await this.client.ping();
      return res === 'PONG';
    } catch {
      return false;
    }
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
    }
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
