-- Retour arrière de la taille du texte incrusté. `DROP COLUMN` emporte la
-- contrainte d'intervalle qui ne porte que sur cette colonne ; la nommer quand
-- même laisse un retour possible si elle a été redéfinie entre-temps.
SET lock_timeout = '5s';
ALTER TABLE "publication_media" DROP CONSTRAINT IF EXISTS "publication_media_text_scale_check";
ALTER TABLE "publication_media" DROP COLUMN IF EXISTS "text_scale";
