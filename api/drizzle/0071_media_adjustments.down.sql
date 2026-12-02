-- Retour arrière des réglages média. `DROP COLUMN` emporte les contraintes qui
-- ne portent que sur la colonne supprimée ; les nommer quand même laisse un
-- retour possible si une contrainte a été redéfinie entre-temps.
ALTER TABLE "publications" DROP COLUMN IF EXISTS "media_filter_intensity";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_adjustments_vignette_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_adjustments_fade_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_adjustments_warmth_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_adjustments_saturation_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_adjustments_contrast_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_adjustments_brightness_check";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "mirrored";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "adjustments";
