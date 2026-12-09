
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { CreateUserDto } from "./dto/create-user.dto";

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.user.findMany();
  }

  async findById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        displayName: true,
        avatarUrl: true,
        createdAt: true,
      },
    });
  }

  async create(data: CreateUserDto) {
    return this.prisma.user.create({
      data: {
        displayName: data.displayName,
        email: data.email,
      },
      select: {
        id: true,
        displayName: true,
        email: true,
        avatarUrl: true,
        createdAt: true,
      },
    });
  }
}
