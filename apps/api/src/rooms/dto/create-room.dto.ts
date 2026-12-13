
import {
  IsInt,
  IsString,
  IsOptional,
  IsObject,
  Min,
  Max,
  MinLength,
  MaxLength,
} from "class-validator";

export class CreateRoomDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  gameId!: string;

  @IsInt()
  @Min(2)
  @Max(12)
  maxPlayers!: number;

  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;
}
