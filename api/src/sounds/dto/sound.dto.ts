import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Plafonds du formulaire de dépôt de piste, alignés sur les contraintes SQL. */
export const MAX_SOUND_TITLE_LENGTH = 120;
export const MAX_SOUND_ARTIST_LENGTH = 120;
export const MAX_SOUND_GENRE_LENGTH = 40;

/** Champs qu'un compte peut renseigner en déposant sa piste dans la bibliothèque. */
export class CreateSoundDto {
  @IsString({ message: 'Le titre est requis.' })
  @MaxLength(MAX_SOUND_TITLE_LENGTH, {
    message: `Le titre ne peut pas dépasser ${MAX_SOUND_TITLE_LENGTH} caractères.`,
  })
  title!: string;

  @IsOptional()
  @IsString({ message: "L'artiste doit être un texte." })
  @MaxLength(MAX_SOUND_ARTIST_LENGTH, {
    message: `L'artiste ne peut pas dépasser ${MAX_SOUND_ARTIST_LENGTH} caractères.`,
  })
  artist?: string;

  @IsOptional()
  @IsString({ message: 'Le genre doit être un texte.' })
  @MaxLength(MAX_SOUND_GENRE_LENGTH, {
    message: `Le genre ne peut pas dépasser ${MAX_SOUND_GENRE_LENGTH} caractères.`,
  })
  genre?: string;

  @IsOptional()
  @IsInt({ message: 'La durée doit être en millisecondes.' })
  @Min(0, { message: 'La durée doit être positive.' })
  durationMs?: number;
}

/**
 * Mise à jour d'une piste par son auteur (modération côté admin). `hidden`
 * masque la piste de la bibliothèque sans casser les publications existantes.
 */
export class UpdateSoundDto {
  @IsOptional()
  @IsString({ message: 'Le titre doit être un texte.' })
  @MaxLength(MAX_SOUND_TITLE_LENGTH, {
    message: `Le titre ne peut pas dépasser ${MAX_SOUND_TITLE_LENGTH} caractères.`,
  })
  title?: string;

  @IsOptional()
  @IsString({ message: "L'artiste doit être un texte." })
  @MaxLength(MAX_SOUND_ARTIST_LENGTH, {
    message: `L'artiste ne peut pas dépasser ${MAX_SOUND_ARTIST_LENGTH} caractères.`,
  })
  artist?: string;

  @IsOptional()
  @IsString({ message: 'Le genre doit être un texte.' })
  @MaxLength(MAX_SOUND_GENRE_LENGTH, {
    message: `Le genre ne peut pas dépasser ${MAX_SOUND_GENRE_LENGTH} caractères.`,
  })
  genre?: string;

  @IsOptional()
  @IsBoolean({ message: 'hidden doit être vrai ou faux.' })
  hidden?: boolean;
}
