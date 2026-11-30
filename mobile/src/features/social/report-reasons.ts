import { fr } from '@/i18n/fr';
import type { ReportReason } from '@/lib/types';

/**
 * Motifs de signalement proposés par l'app, dans l'ordre d'affichage.
 *
 * Une seule liste : publications, commentaires et comptes partagent les mêmes
 * motifs côté serveur (`POST /reports`), les dupliquer faisait diverger les
 * libellés d'un écran à l'autre.
 */
export const REPORT_REASONS: { reason: ReportReason; label: string }[] = [
  { reason: 'spam', label: fr.social.reportSpam },
  { reason: 'harassment', label: fr.social.reportHarassment },
  { reason: 'hate', label: fr.social.reportHate },
  { reason: 'nudity', label: fr.social.reportNudity },
  { reason: 'violence', label: fr.social.reportViolence },
  { reason: 'misinformation', label: fr.social.reportMisinformation },
  { reason: 'other', label: fr.social.reportOther },
];
