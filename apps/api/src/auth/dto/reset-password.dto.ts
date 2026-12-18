
import {
  IsString,
  MinLength,
  MaxLength,
  Matches,
} from "class-validator";

export class ResetPasswordDto {
  @IsString()
  @MinLength(64)
  @MaxLength(64)
  token!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, { context: { translationKey: "matchesPassword" } })
  password!: string;
}
