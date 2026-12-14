import { Type } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';

export class ParentRegisterDto {
  /** Code remis par l'établissement (XXXX-XXXX-XXXX) */
  @IsString()
  @MinLength(8)
  @MaxLength(40)
  inviteCode: string;

  @IsEmail()
  @MaxLength(200)
  email: string;

  @IsString()
  @MinLength(12, { message: 'Le mot de passe doit contenir au moins 12 caractères' })
  @MaxLength(200)
  password: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayName: string;
}

export class ParentLoginDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password: string;
}

export class LinkReportDto {
  /** Code de suivi remis à l'élève (XXXX-XXXX-XXXX-XXXX) */
  @IsString()
  @MinLength(10)
  @MaxLength(40)
  code: string;
}

export class ParentMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content: string;
}

class PushKeysDto {
  @IsString()
  @MinLength(8)
  @MaxLength(200)
  p256dh: string;

  @IsString()
  @MinLength(8)
  @MaxLength(200)
  auth: string;
}

export class PushSubscribeDto {
  @IsString()
  @MinLength(8)
  @MaxLength(2000)
  endpoint: string;

  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;
}

export class PushUnsubscribeDto {
  @IsString()
  @MinLength(8)
  @MaxLength(2000)
  endpoint: string;
}
