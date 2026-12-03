-- Couleur du texte incrusté sur un média (outil « Texte » → palette).
-- Stockée en `#rrggbb` minuscules : c'est ce que l'éditeur envoie, et le fil
-- s'en sert tel quel — aucun espace colorimétrique à rejouer côté serveur.
--
-- Colonne nullable sans défaut : l'ajout est instantané, aucune ligne réécrite.
-- `null` = blanc, ce que portent toutes les publications d'avant ce jour.
-- La contrainte est posée `NOT VALID` puis validée à part.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_color" text;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_text_color_check" CHECK ("publication_media"."text_color" is null or "publication_media"."text_color" ~ '^#[0-9a-f]{6}$') NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_text_color_check";
