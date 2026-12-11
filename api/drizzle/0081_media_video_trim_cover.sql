-- Vidéo : fenêtre de lecture (découpe début/fin, lecture seule) et couverture
-- personnalisée (frame choisie par l'auteur, envoyée comme une image).
--
-- Le fichier n'est jamais retraité, même contrat que `sound_start_ms` sur les
-- publications (0068) : la fenêtre dit seulement où commence et où s'arrête la
-- lecture, le serveur ne découpe rien. `trim_start_ms`/`trim_end_ms` vont
-- ensemble — l'un sans l'autre n'a pas de sens, donc la contrainte les exige
-- par paire ou aucun.
--
-- `cover_asset_id` pointe un `media_assets` de type image, téléversé par le
-- client comme une image classique : il remplace le poster automatique du
-- worker. `ON DELETE SET NULL` : la suppression de l'image ne doit pas
-- bloquer ni cascader sur la publication.
--
-- Contraintes posées `NOT VALID` puis validées à part, comme `0071`-`0077` :
-- la validation ne bloque ni lectures ni écritures sur cette table chaude.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "trim_start_ms" integer;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "trim_end_ms" integer;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "cover_asset_id" text;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_cover_asset_id_media_assets_id_fk" FOREIGN KEY ("cover_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_trim_check" CHECK (("publication_media"."trim_start_ms" is null and "publication_media"."trim_end_ms" is null) or ("publication_media"."trim_start_ms" >= 0 and "publication_media"."trim_end_ms" > "publication_media"."trim_start_ms")) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_cover_asset_id_media_assets_id_fk";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_trim_check";
