-- Retour arrière de la fenêtre et de la durée de l'animation du texte.
-- `DROP COLUMN` emporte les contraintes qui ne portent que sur ces colonnes.
SET lock_timeout = '5s';
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_text_window_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_text_animation_duration_check";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_start_ms";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_end_ms";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_animation_duration_ms";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_animation_loop";
