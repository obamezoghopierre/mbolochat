/**
 * Une coupure réseau ou une erreur locale ne prouve pas qu'une session est
 * invalide. Par défaut, la session est conservée.
 *
 * Seuls les refus HTTP explicitement liés aux identifiants autorisent la
 * suppression locale des jetons :
 *
 * - 400 : jeton de rafraîchissement mal formé ou rejeté par la validation ;
 * - 401 : jeton absent, expiré, révoqué ou invalide ;
 * - 403 : session ou compte explicitement interdit.
 *
 * Les autres statuts peuvent venir d'une panne, d'un déploiement incomplet,
 * d'un throttling ou d'une erreur locale et ne doivent pas déconnecter.
 */
export function isTransientSessionError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('status' in error)) {
    return true;
  }

  const status = (error as { status?: unknown }).status;
  if (typeof status !== 'number' || !Number.isFinite(status)) {
    return true;
  }

  return status !== 400 && status !== 401 && status !== 403;
}
