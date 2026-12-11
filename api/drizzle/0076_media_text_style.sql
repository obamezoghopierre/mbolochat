-- Style du texte incrusté sur un média (bouton « A » de l'outil Texte) :
-- `background` (fond opaque), `background-soft` (fond translucide), `outline`
-- (contour) ou `shadow` (ombre). C'est un **cycle**, pas un menu : le client
-- avance d'un cran à chaque appui et revient au texte nu après le dernier.
--
-- Colonne nullable sans défaut : l'ajout est instantané, aucune ligne réécrite.
-- `null` = texte nu, ce que portent toutes les publications d'avant le cycle.
-- La contrainte est posée `NOT VALID` puis validée à part : la validation ne
-- bloque ni les lectures ni les écritures.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_style" text;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_text_style_check" CHECK ("publication_media"."text_style" is null or "publication_media"."text_style" in ('background', 'background-soft', 'outline', 'shadow')) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_text_style_check";
