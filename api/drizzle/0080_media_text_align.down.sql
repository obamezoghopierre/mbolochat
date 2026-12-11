-- Retour arrière de l'alignement du texte incrusté : contrainte d'abord,
-- colonne ensuite.
SET lock_timeout = '5s';
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_text_align_check";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_align";
