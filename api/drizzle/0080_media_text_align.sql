-- Alignement du texte incrusté sur un média : `left`, `center` ou `right`,
-- le même triplet que les alignements des posts texte et des cartes texte de
-- carrousel. `null` = centré, le rendu d'avant ce champ.
--
-- Colonne nullable sans défaut : l'ajout est instantané, aucune ligne réécrite.
-- La contrainte est posée `NOT VALID` puis validée à part : la validation ne
-- bloque ni les lectures ni les écritures.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_align" text;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_text_align_check" CHECK ("publication_media"."text_align" is null or "publication_media"."text_align" in ('left', 'center', 'right')) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_text_align_check";
