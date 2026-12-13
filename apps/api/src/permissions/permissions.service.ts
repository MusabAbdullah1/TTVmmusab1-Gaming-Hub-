
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.permission.findMany({
      orderBy: {
        key: "asc",
      },
    });
  }

  async findByKey(key: string) {
    return this.prisma.permission.findUnique({
      where: { key },
    });
  }

  async findUserPermissions(userId: string) {
    const userRoles = await this.prisma.userRole.findMany({
      where: {
        userId,
      },
      select: {
        role: {
          select: {
            permissions: {
              select: {
                permission: {
                  select: {
                    key: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    return [
      ...new Set(
        userRoles.flatMap((userRole) =>
          userRole.role.permissions.map(
            (item) => item.permission.key,
          ),
        ),
      ),
    ];
  }
}
