import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/widgets/async_views.dart';
import '../../core/widgets/time_ago.dart';
import '../../l10n/app_localizations.dart';
import '../account/session_controller.dart';
import '../forum/forum_models.dart';
import '../forum/forum_providers.dart';

/// Cola de reportes (`/moderacion`, RF-16). Editores (sus equipos) y administración (todos).
class ModerationScreen extends ConsumerWidget {
  const ModerationScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(sessionProvider);
    if (user == null || !user.canModerate) {
      return Scaffold(
        appBar: AppBar(title: Text(l10n.moderationTitle)),
        body: EmptyView(message: l10n.moderationOnlyEditors, icon: Icons.lock_outline),
      );
    }
    final value = ref.watch(reportsProvider);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.moderationTitle)),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(reportsProvider.future),
        child: AsyncValueView(
          value: value,
          onRetry: () => ref.invalidate(reportsProvider),
          data: (reports) => ListView(
            children: [
              if (reports.isEmpty) EmptyView(message: l10n.moderationEmpty, icon: Icons.verified_outlined),
              for (final r in reports) _ReportCard(report: r),
            ],
          ),
        ),
      ),
    );
  }
}

class _ReportCard extends ConsumerWidget {
  const _ReportCard({required this.report});

  final ForumReport report;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final user = ref.watch(sessionProvider);
    // El administrador resuelve cualquier reporte; el editor, solo los de sus equipos.
    final canResolve = (user?.isAdmin ?? false) || (user?.isEditorOf(report.teamId) ?? false);

    Future<void> resolve({required bool hide}) async {
      try {
        await ref.read(reportsProvider.notifier).resolve(report.id, hide: hide);
        if (context.mounted) showSnack(context, l10n.moderationResolved);
      } on Object catch (e) {
        if (context.mounted) showErrorSnack(context, e);
      }
    }

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.flag, size: 18),
                const SizedBox(width: 6),
                Text(l10n.moderationReason(report.reason), style: theme.textTheme.titleSmall),
                const Spacer(),
                TimeAgoText(report.createdAt, style: theme.textTheme.bodySmall),
              ],
            ),
            const SizedBox(height: 4),
            Text(l10n.moderationWhere(report.threadTitle, report.teamName), style: theme.textTheme.bodySmall),
            if (report.reporterName != null)
              Text(l10n.moderationReportedBy(report.reporterName!), style: theme.textTheme.bodySmall),
            if (report.note != null && report.note!.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text('«${report.note!}»', style: const TextStyle(fontStyle: FontStyle.italic)),
            ],
            const Divider(),
            Text(report.postAuthorName ?? l10n.forumDeletedUser, style: theme.textTheme.labelLarge),
            Text(report.postBody ?? l10n.forumPostDeleted),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                if (canResolve && !report.postHidden)
                  FilledButton.icon(
                    onPressed: () => resolve(hide: true),
                    icon: const Icon(Icons.visibility_off),
                    label: Text(l10n.moderationHide),
                  ),
                if (canResolve)
                  OutlinedButton(onPressed: () => resolve(hide: false), child: Text(l10n.moderationDismiss)),
                TextButton(
                  onPressed: () => context.push('/hilo/${report.threadId}'),
                  child: Text(l10n.moderationOpenThread),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
