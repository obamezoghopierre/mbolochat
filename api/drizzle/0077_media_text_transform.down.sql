-- Retour arrière de la position et de la rotation du texte incrusté. `DROP
-- COLUMN` emporte les contraintes qui ne portent que sur ces colonnes ; les
-- nommer quand même laisse un retour possible si elles ont été redéfinies
-- entre-temps.
SET lock_timeout = '5s';
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_text_center_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_text_rotation_check";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_x";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_y";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_rotation";
