ALTER TYPE "public"."media_job_kind" ADD VALUE 'video_audio' BEFORE 'cleanup';--> statement-breakpoint
ALTER TABLE "sounds" ADD COLUMN "audio_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "sounds_asset_idx" ON "sounds" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "sounds_status_created_idx" ON "sounds" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "sounds_title_trgm_idx" ON "sounds" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "sounds_artist_trgm_idx" ON "sounds" USING gin ("artist" gin_trgm_ops);