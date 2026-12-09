import {
  IsString,
  MinLength,
  MaxLength,
} from "class-validator";

export class CreateGuestDto {
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  displayName!: string;
}