import { Body, Controller, Get, Injectable, Module, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { z } from 'zod';
import { AuthenticatedUser, CurrentUser, Roles } from '../common/decorators/auth.decorators';
import { JwtAuthGuard, RolesGuard } from '../common/guards/auth.guards';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.module';

const updateCompanySchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  timezone: z.string().trim().min(2).max(60).optional(),
  logoUrl: z.string().url().nullable().optional(),
});

@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  getCompany(companyId: string) {
    return this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
    });
  }

  updateCompany(companyId: string, data: z.infer<typeof updateCompanySchema>) {
    return this.prisma.company.update({
      where: { id: companyId },
      data,
    });
  }
}

@ApiTags('Settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('settings/company')
export class CompaniesController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Get()
  getCompany(@CurrentUser() user: AuthenticatedUser) {
    return this.companiesService.getCompany(user.companyId);
  }

  @Patch()
  @Roles(Role.ADMIN)
  updateCompany(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateCompanySchema))
    body: z.infer<typeof updateCompanySchema>,
  ) {
    return this.companiesService.updateCompany(user.companyId, body);
  }
}

@Module({
  controllers: [CompaniesController],
  providers: [CompaniesService],
  exports: [CompaniesService],
})
export class CompaniesModule {}
