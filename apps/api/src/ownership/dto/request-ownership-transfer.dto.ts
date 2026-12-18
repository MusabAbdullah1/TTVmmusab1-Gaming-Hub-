import {
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export class RequestOwnershipTransferDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  targetOwnerId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}
