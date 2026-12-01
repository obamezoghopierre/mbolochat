DROP TABLE IF EXISTS "sound_favorites";
--> statement-breakpoint
ALTER TABLE "publications" DROP COLUMN IF EXISTS "sound_start_ms";
--> statement-breakpoint
DROP INDEX IF EXISTS "sounds_featured_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "sounds_status_usage_idx";
--> statement-breakpoint
ALTER TABLE "sounds" DROP COLUMN IF EXISTS "updated_at";
--> statement-breakpoint
ALTER TABLE "sounds" DROP COLUMN IF EXISTS "featured_rank";
--> statement-breakpoint
ALTER TABLE "sounds" DROP COLUMN IF EXISTS "status";
--> statement-breakpoint
ALTER TABLE "sounds" DROP COLUMN IF EXISTS "is_catalog";
--> statement-breakpoint
ALTER TABLE "sounds" DROP COLUMN IF EXISTS "genre";
--> statement-breakpoint
ALTER TABLE "sounds" DROP COLUMN IF EXISTS "audio_url";
--> statement-breakpoint
ALTER TABLE "sounds" DROP COLUMN IF EXISTS "cover_url";
--> statement-breakpoint
ALTER TABLE "sounds" DROP COLUMN IF EXISTS "artist";
