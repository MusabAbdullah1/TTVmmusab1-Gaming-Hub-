import {
  Injectable,
  ConflictException,
} from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { CreateUserDto } from "./dto/create-user.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";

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
        username: true,
        avatarUrl: true,
        coverUrl: true,
        bio: true,
        statusMessage: true,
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

  async updateProfile(userId: string, data: UpdateProfileDto) {
    const updateData = {
      ...(data.displayName !== undefined && {
        displayName: data.displayName.trim(),
      }),
      ...(data.username !== undefined && {
        username: data.username.trim().toLowerCase(),
      }),
      ...(data.avatarUrl !== undefined && {
        avatarUrl: data.avatarUrl,
      }),
      ...(data.coverUrl !== undefined && {
        coverUrl: data.coverUrl,
      }),
      ...(data.bio !== undefined && {
        bio: data.bio?.trim() || null,
      }),
      ...(data.statusMessage !== undefined && {
        statusMessage: data.statusMessage?.trim() || null,
      }),
    };

    try {
      return await this.prisma.user.update({
        where: { id: userId },
        data: updateData,
        select: {
          id: true,
          displayName: true,
          username: true,
          avatarUrl: true,
          coverUrl: true,
          bio: true,
          statusMessage: true,
          createdAt: true,
        },
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      ) {
        throw new ConflictException("Username is already taken");
      }

      throw error;
    }
  }
}