-- Bibliothèque musicale : catalogue de pistes adressables, favoris et extrait
-- choisi à la publication.
ALTER TABLE "sounds" ADD COLUMN "artist" text;--> statement-breakpoint
ALTER TABLE "sounds" ADD COLUMN "cover_url" text;--> statement-breakpoint
ALTER TABLE "sounds" ADD COLUMN "audio_url" text;--> statement-breakpoint
ALTER TABLE "sounds" ADD COLUMN "genre" text;--> statement-breakpoint
ALTER TABLE "sounds" ADD COLUMN "is_catalog" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sounds" ADD COLUMN "status" text DEFAULT 'published' NOT NULL;--> statement-breakpoint
ALTER TABLE "sounds" ADD COLUMN "featured_rank" integer;--> statement-breakpoint
ALTER TABLE "sounds" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sounds_status_usage_idx" ON "sounds" USING btree ("status","usage_count");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sounds_featured_idx" ON "sounds" USING btree ("featured_rank");--> statement-breakpoint
ALTER TABLE "publications" ADD COLUMN "sound_start_ms" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sound_favorites" (
	"user_id" text NOT NULL,
	"sound_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sound_favorites_user_id_sound_id_pk" PRIMARY KEY("user_id","sound_id")
);
--> statement-breakpoint
ALTER TABLE "sound_favorites" ADD CONSTRAINT "sound_favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sound_favorites" ADD CONSTRAINT "sound_favorites_sound_id_sounds_id_fk" FOREIGN KEY ("sound_id") REFERENCES "public"."sounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sound_favorites_sound_idx" ON "sound_favorites" USING btree ("sound_id");
