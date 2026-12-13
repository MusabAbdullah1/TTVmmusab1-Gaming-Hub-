
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.role.findMany({
      orderBy: {
        key: "asc",
      },
      include: {
        permissions: {
          include: {
            permission: true,
          },
        },
      },
    });
  }

  async findByKey(key: string) {
    return this.prisma.role.findUnique({
      where: { key },
      include: {
        permissions: {
          include: {
            permission: true,
          },
        },
      },
    });
  }

  async findUserRoles(userId: string) {
    return this.prisma.userRole.findMany({
      where: { userId },
      include: {
        role: {
          select: {
            id: true,
            key: true,
            name: true,
            description: true,
            isSystem: true,
          },
        },
      },
    });
  }
}
