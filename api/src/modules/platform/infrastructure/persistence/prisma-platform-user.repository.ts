import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { PlatformUser } from '../../domain/entities/platform-user';
import { PlatformUserRepository } from '../../domain/repositories/platform-user.repository';
import { PlatformUserMapper } from './platform-user.mapper';

@Injectable()
export class PrismaPlatformUserRepository implements PlatformUserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<PlatformUser | null> {
    const record = await this.prisma.platformUser.findFirst({ where: { id, deletedAt: null } });
    return record ? PlatformUserMapper.toDomain(record) : null;
  }

  async findByEmail(email: string): Promise<PlatformUser | null> {
    const record = await this.prisma.platformUser.findFirst({ where: { email, deletedAt: null } });
    return record ? PlatformUserMapper.toDomain(record) : null;
  }

  async update(user: PlatformUser): Promise<void> {
    await this.prisma.platformUser.update({
      where: { id: user.id },
      data: PlatformUserMapper.toUpdate(user),
    });
  }

  async list(): Promise<PlatformUser[]> {
    const rows = await this.prisma.platformUser.findMany({
      where: { deletedAt: null },
      orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
    });
    return rows.map((r) => PlatformUserMapper.toDomain(r));
  }

  async create(user: PlatformUser): Promise<PlatformUser> {
    const data = {
      email: user.email.value,
      passwordHash: user.passwordHash.value,
      fullName: user.fullName,
      role: user.role,
      status: user.status,
      permissions: user.permissions,
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: null,
      deletedAt: null,
    };
    // email is unique across removed accounts too: bring a removed one back
    // (fresh name, role, permissions and password) instead of failing.
    const removed = await this.prisma.platformUser.findFirst({
      where: { email: data.email, deletedAt: { not: null } },
    });
    const record = removed
      ? await this.prisma.$transaction(async (tx) => {
          await tx.platformRefreshToken.deleteMany({ where: { platformUserId: removed.id } });
          return tx.platformUser.update({ where: { id: removed.id }, data });
        })
      : await this.prisma.platformUser.create({ data: { id: user.id, ...data } });
    return PlatformUserMapper.toDomain(record);
  }

  countActiveSuperAdmins(): Promise<number> {
    return this.prisma.platformUser.count({
      where: { role: 'SUPER_ADMIN', status: 'ACTIVE', deletedAt: null },
    });
  }
}
