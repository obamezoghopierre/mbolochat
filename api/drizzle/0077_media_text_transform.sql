-- Position et rotation du texte incrusté : le doigt de l'auteur, une fois
-- « Terminé » touché, déplace le texte sur l'image, l'agrandit au pincement et
-- le tourne à deux doigts (étape 6 de l'éditeur).
--
-- Position en **fractions du cadre** (0–1 sur chaque axe, 0,5 = centré), pas en
-- points : le même texte retombe au même endroit sur l'aperçu, dans le fil et
-- sur une vignette de 60 points. C'est le même choix que `text_scale` (0073),
-- et pour la même raison.
--
-- Colonnes nullables sans défaut : l'ajout est instantané, aucune ligne
-- réécrite. `null` = texte centré et droit, ce que portent toutes les
-- publications d'avant cette étape. Les contraintes sont posées `NOT VALID`
-- puis validées à part : la validation ne bloque ni lectures ni écritures.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_x" double precision;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_y" double precision;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_rotation" double precision;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_text_center_check" CHECK (("publication_media"."text_x" is null and "publication_media"."text_y" is null) or ("publication_media"."text_x" between 0 and 1 and "publication_media"."text_y" between 0 and 1)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_text_rotation_check" CHECK ("publication_media"."text_rotation" is null or "publication_media"."text_rotation" between -180 and 180) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_text_center_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_text_rotation_check";
