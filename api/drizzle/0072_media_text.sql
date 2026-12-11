-- Texte incrusté sur un média, saisi dans l'éditeur (outil « Texte »). Il n'est
-- jamais gravé dans le fichier : il est dessiné par-dessus le média à l'aperçu,
-- dans le fil et sur les vignettes, donc retirable sans retraitement d'image.
--
-- Colonne nullable sans défaut : l'ajout est instantané et ne réécrit aucune
-- ligne. La borne de longueur est posée `NOT VALID` puis validée à part : la
-- validation ne bloque ni les lectures ni les écritures.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text" text;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_text_check" CHECK ("publication_media"."text" is null or char_length("publication_media"."text") between 1 and 300) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_text_check";
