SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_start_ms" integer;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_end_ms" integer;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_animation_duration_ms" integer;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_animation_loop" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_text_window_check" CHECK (("publication_media"."text_start_ms" is null and "publication_media"."text_end_ms" is null)
        or ("publication_media"."text_start_ms" is not null and "publication_media"."text_end_ms" is not null
          and "publication_media"."text_start_ms" >= 0 and "publication_media"."text_end_ms" > "publication_media"."text_start_ms"));--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_text_animation_duration_check" CHECK ("publication_media"."text_animation_duration_ms" is null or "publication_media"."text_animation_duration_ms" between 200 and 60000);