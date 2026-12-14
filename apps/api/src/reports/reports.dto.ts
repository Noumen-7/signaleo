import { IsDateString, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { GRAVITIES, GravityT, REPORT_TYPES, ReportTypeT } from '../common/enums';

/**
 * Formulaire anonyme : aucun champ d'identité.
 * Tout champ non déclaré ici est rejeté (forbidNonWhitelisted).
 * L'origine (élève / parent vérifié) n'est PAS un champ : elle est déduite de la session.
 */
export class CreateReportDto {
  @IsIn(REPORT_TYPES)
  type: ReportTypeT;

  @IsDateString()
  date: string;

  @IsString()
  @MinLength(2)
  @MaxLength(300)
  lieu: string;

  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  personnes: string;

  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  description: string;

  @IsOptional()
  @IsIn(GRAVITIES)
  gravity?: GravityT;
}

/** Message public (code de suivi) : toujours attribué à l'élève, jamais au parent. */
export class AuthorMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  content: string;
}
