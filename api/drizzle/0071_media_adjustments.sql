-- Réglages photo, miroir et intensité de filtre : trois compositions de plus,
-- jamais des retouches de fichier. Le média servi reste l'original ; le client
-- rejoue ces valeurs à l'identique en aperçu, dans le fil et sur les vignettes.
--
-- Colonnes ajoutées sans verrou long (défauts constants, aucune ligne
-- réécrite). Les contraintes sont posées `NOT VALID` puis validées séparément :
-- la validation ne bloque ni les lectures ni les écritures, contrairement à un
-- `ADD CONSTRAINT` validant.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "adjustments" jsonb;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "mirrored" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "publications" ADD COLUMN "media_filter_intensity" smallint DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_adjustments_brightness_check" CHECK ("publication_media"."adjustments" is null or (("publication_media"."adjustments"->>'brightness')::numeric between -100 and 100)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_adjustments_contrast_check" CHECK ("publication_media"."adjustments" is null or (("publication_media"."adjustments"->>'contrast')::numeric between -100 and 100)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_adjustments_saturation_check" CHECK ("publication_media"."adjustments" is null or (("publication_media"."adjustments"->>'saturation')::numeric between -100 and 100)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_adjustments_warmth_check" CHECK ("publication_media"."adjustments" is null or (("publication_media"."adjustments"->>'warmth')::numeric between -100 and 100)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_adjustments_fade_check" CHECK ("publication_media"."adjustments" is null or (("publication_media"."adjustments"->>'fade')::numeric between -100 and 100)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_adjustments_vignette_check" CHECK ("publication_media"."adjustments" is null or (("publication_media"."adjustments"->>'vignette')::numeric between 0 and 100)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_adjustments_brightness_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_adjustments_contrast_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_adjustments_saturation_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_adjustments_warmth_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_adjustments_fade_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_adjustments_vignette_check";
