-- Composition d'un média dans un carrousel : cadrage, rotation, couverture.
--
-- Colonnes ajoutées sans verrou long (aucune ligne réécrite : `rotation` a un
-- défaut constant, `crop` et `poster_key` sont nullables). Les contraintes sont
-- posées `NOT VALID` puis validées séparément : la validation ne bloque ni les
-- lectures ni les écritures, contrairement à un `ADD CONSTRAINT` validant.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "crop" jsonb;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "rotation" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "poster_key" text;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_crop_x_check" CHECK ("publication_media"."crop" is null or (("publication_media"."crop"->>'x')::numeric between 0 and 1)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_crop_y_check" CHECK ("publication_media"."crop" is null or (("publication_media"."crop"->>'y')::numeric between 0 and 1)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_crop_w_check" CHECK ("publication_media"."crop" is null or (("publication_media"."crop"->>'w')::numeric > 0 and ("publication_media"."crop"->>'w')::numeric <= 1)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_crop_h_check" CHECK ("publication_media"."crop" is null or (("publication_media"."crop"->>'h')::numeric > 0 and ("publication_media"."crop"->>'h')::numeric <= 1)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_crop_bounds_check" CHECK ("publication_media"."crop" is null or (("publication_media"."crop"->>'x')::numeric + ("publication_media"."crop"->>'w')::numeric <= 1.0001 and ("publication_media"."crop"->>'y')::numeric + ("publication_media"."crop"->>'h')::numeric <= 1.0001)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_rotation_check" CHECK ("publication_media"."rotation" in (0, 90, 180, 270)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_crop_x_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_crop_y_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_crop_w_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_crop_h_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_crop_bounds_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_rotation_check";