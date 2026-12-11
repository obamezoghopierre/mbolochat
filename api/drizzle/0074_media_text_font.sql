-- Police du texte incrusté sur un média (outil « Texte » → catalogue de
-- polices). L'identifiant vient du catalogue de l'éditeur (`classic`,
-- `signature`, `poster`…) ; le serveur ne le valide pas contre une liste — il
-- borne seulement sa forme, et le client retombe sur la police par défaut quand
-- il ne connaît pas l'identifiant. Une police retirée du catalogue ne casse donc
-- aucune publication.
--
-- Colonne nullable sans défaut : l'ajout est instantané, aucune ligne réécrite.
-- `null` = police par défaut, ce que portent les publications d'avant ce jour.
-- La contrainte est posée `NOT VALID` puis validée à part.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_font" text;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_text_font_check" CHECK ("publication_media"."text_font" is null or "publication_media"."text_font" ~ '^[a-z0-9-]{1,24}$') NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_text_font_check";
