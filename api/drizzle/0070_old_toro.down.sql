-- Retour arrière du cadrage média. Les contraintes tombent avec leurs colonnes
-- (`DROP COLUMN` supprime les contraintes qui les référencent).
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_crop_bounds_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_crop_h_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_crop_w_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_crop_y_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_crop_x_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_rotation_check";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "poster_key";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "rotation";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "crop";