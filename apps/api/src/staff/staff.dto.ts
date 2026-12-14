import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  GRAVITIES,
  GravityT,
  REPORT_TYPES,
  ReportTypeT,
  STATUSES,
  StatusT,
} from '../common/enums';

export const SORT_FIELDS = ['gravity', 'createdAt', 'incidentDate', 'status', 'type'] as const;

export class ListReportsQuery {
  @IsOptional() @IsIn(REPORT_TYPES) type?: ReportTypeT;
  @IsOptional() @IsIn(GRAVITIES) gravity?: GravityT;
  @IsOptional() @IsIn(STATUSES) status?: StatusT;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsIn(SORT_FIELDS) sort?: (typeof SORT_FIELDS)[number];
  @IsOptional() @IsIn(['asc', 'desc']) order?: 'asc' | 'desc';
}

export class UpdateStatusDto {
  @IsIn(STATUSES)
  status: StatusT;

  @IsOptional()
  @IsIn(GRAVITIES)
  gravity?: GravityT;
}

export class StaffMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content: string;
}

/** Ping « en train d’écrire » — corps vide accepté */
export class TypingDto {
  @IsOptional()
  @IsString()
  noop?: string;
}

export class InternalNoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  content: string;
}

export class UpdateAccountDto {
  /** Mot de passe de l’admin connecté — obligatoire pour toute action sur un compte */
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  adminPassword: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  /** true = valider un compte en attente (active + approvedAt) */
  @IsOptional()
  @IsBoolean()
  approve?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayName?: string;
}

/** Action admin sensible sur les parents : mot de passe admin obligatoire */
export class AdminPasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  adminPassword: string;
}

export class CreateInviteDto extends AdminPasswordDto {
  /** Note interne (à qui le code est remis) — jamais visible du parent */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;

  /** Fin de validité ; par défaut : fin de l'année scolaire (31 août) */
  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

export class UpdateParentDto extends AdminPasswordDto {
  @IsBoolean()
  active: boolean;
}

export class DeleteAccountDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  adminPassword: string;
}
