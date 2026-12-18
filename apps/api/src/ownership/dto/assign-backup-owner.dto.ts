import {
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export class AssignBackupOwnerDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  ownerId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}
