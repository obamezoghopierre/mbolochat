-- Photo de couverture du profil : bandeau large, stocké comme l'avatar
-- (fichier sur disque, servi par URL signée) mais dans son propre fichier.
ALTER TABLE "users" ADD COLUMN "cover_url" text;
