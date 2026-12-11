-- Taille du texte incrusté sur un média (outil « Texte », barre de
-- redimensionnement). C'est une **échelle** — fraction de la largeur du média —
-- et non des points : le même texte garde ses proportions à l'aperçu, dans le
-- fil et sur une vignette.
--
-- Colonne nullable sans défaut : l'ajout est instantané et ne réécrit aucune
-- ligne. Les publications d'avant gardent `null`, ce qui vaut « taille par
-- défaut de l'éditeur ». La borne est posée `NOT VALID` puis validée à part :
-- la validation ne bloque ni les lectures ni les écritures.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_scale" double precision;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_text_scale_check" CHECK ("publication_media"."text_scale" is null or "publication_media"."text_scale" between 0.02 and 0.30) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_text_scale_check";
