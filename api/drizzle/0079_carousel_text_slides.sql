-- Diapositives texte dans un carrousel : une publication `carousel` pourra
-- mêler médias (image, vidéo) et cartes texte, comme les carrousels
-- photo/texte d'Instagram.
--
-- `slide_kind` distingue la nature de la diapositive : `media` (un `asset_id`
-- la porte, comportement de toutes les lignes existantes) ou `text` (une
-- carte décrite par `text_slide`, sans objet stocké — le texte n'est jamais
-- un fichier). La contrainte `slide_kind_check` garantit la cohérence des
-- deux formes, `slide_kind_values_check` borne les valeurs.
--
-- `asset_id` devient nullable : l'ajout de `slide_kind` avec défaut `media`
-- est instantané (valeur constante, aucune ligne réécrite) et le retrait du
-- `NOT NULL` ne réécrit rien non plus. `text_slide` est un jsonb nullable,
-- sur le modèle de `text_pages`/`text_page_styles` des posts texte.
--
-- Les contraintes sont posées `NOT VALID` puis validées à part : la
-- validation ne bloque ni lectures ni écritures, et échoue proprement si une
-- ligne existante violait la règle (impossible ici : tout portait un asset).
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "publication_media" ALTER COLUMN "asset_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "slide_kind" text DEFAULT 'media' NOT NULL;--> statement-breakpoint
ALTER TABLE "publication_media" ADD COLUMN "text_slide" jsonb;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_slide_kind_values_check" CHECK ("publication_media"."slide_kind" in ('media', 'text')) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" ADD CONSTRAINT "publication_media_slide_kind_check" CHECK (("publication_media"."slide_kind" = 'media' and "publication_media"."asset_id" is not null and "publication_media"."text_slide" is null)
        or ("publication_media"."slide_kind" = 'text' and "publication_media"."asset_id" is null and "publication_media"."text_slide" is not null)) NOT VALID;--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_slide_kind_values_check";--> statement-breakpoint
ALTER TABLE "publication_media" VALIDATE CONSTRAINT "publication_media_slide_kind_check";
