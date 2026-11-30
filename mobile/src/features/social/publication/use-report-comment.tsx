import { useCallback, useMemo, useState } from 'react';

import { ActionSheet, type SheetAction } from '@/components/action-sheet';
import { fr } from '@/i18n/fr';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { REPORT_REASONS } from '@/features/social/report-reasons';
import type { PublicationComment, ReportReason } from '@/lib/types';

/** Signalement d'un commentaire : motif, puis envoi à la file de modération. */
export function useReportComment(onDone: (message: string) => void) {
  const { token } = useAuth();
  const [target, setTarget] = useState<PublicationComment | null>(null);
  const [sending, setSending] = useState(false);

  const open = useCallback((comment: PublicationComment) => setTarget(comment), []);
  const close = useCallback(() => setTarget(null), []);

  const submit = useCallback(
    async (reason: ReportReason) => {
      if (!target || !token || sending) {
        return;
      }
      setSending(true);
      try {
        await api.report(token, 'comment', target.id, reason);
        onDone(fr.social.reportSent);
      } catch {
        onDone(fr.social.reportError);
      } finally {
        setSending(false);
        setTarget(null);
      }
    },
    [onDone, sending, target, token],
  );

  const actions = useMemo<SheetAction[]>(
    () =>
      REPORT_REASONS.map((entry) => ({
        key: entry.reason,
        label: entry.label,
        onPress: () => void submit(entry.reason),
      })),
    [submit],
  );

  const sheet = (
    <ActionSheet
      visible={target !== null}
      title={fr.social.reportCommentTitle}
      subtitle={fr.social.reportSubtitle}
      actions={actions}
      onClose={close}
    />
  );

  return { open, sheet };
}
