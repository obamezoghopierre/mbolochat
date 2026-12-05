-- Retour arrière des diapositives texte de carrousel. Les contraintes sont
-- déposées d'abord (le `SET NOT NULL` les verifierait sinon), puis les
-- colonnes. `asset_id` repasse `NOT NULL` : sans risque tant qu'aucune
-- diapositive `slide_kind = 'text'` n'a été créée entre-temps — si une
-- existe, le `SET NOT NULL` échoue proprement plutôt que de perdre des
-- lignes.
SET lock_timeout = '5s';
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_slide_kind_values_check";
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_slide_kind_check";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_slide";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "slide_kind";
ALTER TABLE "publication_media" ALTER COLUMN "asset_id" SET NOT NULL;
