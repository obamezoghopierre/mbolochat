-- Retour arrière de la fenêtre de lecture vidéo et de la couverture
-- personnalisée. `DROP COLUMN` emporte les contraintes qui ne portent que sur
-- ces colonnes.
SET lock_timeout = '5s';
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_trim_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_cover_asset_id_media_assets_id_fk";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "trim_start_ms";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "trim_end_ms";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "cover_asset_id";
