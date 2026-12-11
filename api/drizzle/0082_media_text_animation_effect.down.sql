-- Retour arrière de l'animation et de l'effet du texte incrusté.
-- `DROP COLUMN` emporte les contraintes qui ne portent que sur ces colonnes.
SET lock_timeout = '5s';
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_text_animation_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_text_effect_check";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_animation";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_effect";
