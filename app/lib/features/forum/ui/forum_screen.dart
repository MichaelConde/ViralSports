import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/async_views.dart';
import '../../../core/widgets/time_ago.dart';
import '../../../l10n/app_localizations.dart';
import '../../account/session_controller.dart';
import '../forum_models.dart';
import '../forum_providers.dart';

/// Foro de un equipo (`/equipo/:id/foro`). Lo lee cualquiera (RF-12); publicar exige cuenta (RF-13).
class ForumScreen extends ConsumerWidget {
  const ForumScreen({super.key, required this.teamId});

  final String teamId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(sessionProvider);
    final value = ref.watch(threadsProvider(teamId));
    final here = '/equipo/$teamId/foro';

    return Scaffold(
      appBar: AppBar(title: Text(l10n.teamForum)),
      floatingActionButton: user == null
          ? null
          : FloatingActionButton.extended(
              onPressed: () => context.push('$here/nuevo'),
              icon: const Icon(Icons.add_comment_outlined),
              label: Text(l10n.forumNewThread),
            ),
      bottomNavigationBar: user != null
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: OutlinedButton.icon(
                  onPressed: () => context.push('/entrar?desde=${Uri.encodeComponent(here)}'),
                  icon: const Icon(Icons.login),
                  label: Text(l10n.forumLoginToPost),
                ),
              ),
            ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(threadsProvider(teamId).future),
        child: AsyncValueView(
          value: value,
          onRetry: () => ref.invalidate(threadsProvider(teamId)),
          data: (state) => ListView(
            padding: const EdgeInsets.only(bottom: 96),
            children: [
              if (state.isEmpty) EmptyView(message: l10n.forumEmpty, icon: Icons.forum_outlined),
              for (final t in state.pinned) _ThreadTile(thread: t),
              if (state.pinned.isNotEmpty && state.items.isNotEmpty) const Divider(),
              for (final t in state.items) _ThreadTile(thread: t),
              if (state.nextCursor != null)
                Padding(
                  padding: const EdgeInsets.all(16),
                  child: OutlinedButton(
                    onPressed: state.loadingMore
                        ? null
                        : () => ref.read(threadsProvider(teamId).notifier).loadMore().catchError((Object e) {
                              if (context.mounted) showErrorSnack(context, e);
                            }),
                    child: Text(l10n.loadMore),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ThreadTile extends StatelessWidget {
  const _ThreadTile({required this.thread});

  final ForumThread thread;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    return ListTile(
      leading: Icon(thread.pinned ? Icons.push_pin : Icons.chat_bubble_outline),
      title: Text(thread.title, maxLines: 2, overflow: TextOverflow.ellipsis),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 6,
            children: [
              if (thread.pinned) _Tag(text: l10n.forumPinned, icon: Icons.push_pin),
              if (thread.hidden) _Tag(text: l10n.forumHidden, icon: Icons.visibility_off),
              Text(thread.author?.displayName ?? l10n.forumDeletedUser, style: theme.textTheme.bodySmall),
            ],
          ),
          TimeAgoText(
            thread.lastPostAt,
            builder: (l10n, age) => l10n.forumThreadMeta(thread.postCount, age),
            style: theme.textTheme.bodySmall,
          ),
        ],
      ),
      onTap: () => context.push('/hilo/${thread.id}'),
    );
  }
}

/// Etiqueta con icono y texto (no solo color).
class _Tag extends StatelessWidget {
  const _Tag({required this.text, required this.icon});

  final String text;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: Theme.of(context).colorScheme.secondary),
          const SizedBox(width: 2),
          Text(text, style: Theme.of(context).textTheme.labelSmall),
        ],
      );
}
