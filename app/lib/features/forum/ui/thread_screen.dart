import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/format/formatters.dart';
import '../../../core/providers.dart';
import '../../../core/widgets/async_views.dart';
import '../../../core/widgets/time_ago.dart';
import '../../../l10n/app_localizations.dart';
import '../../account/session_controller.dart';
import '../../account/user.dart';
import '../forum_models.dart';
import '../forum_providers.dart';

/// Hilo con sus mensajes (`/hilo/:id`). Responder exige cuenta.
class ThreadScreen extends ConsumerWidget {
  const ThreadScreen({super.key, required this.threadId});

  final String threadId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(sessionProvider);
    final value = ref.watch(threadProvider(threadId));
    final thread = value.value?.thread;
    final canModerate = thread != null && (user?.isEditorOf(thread.teamId) ?? false);
    final controller = ref.read(threadProvider(threadId).notifier);

    Future<void> run(Future<void> Function() action) async {
      try {
        await action();
      } on Object catch (e) {
        if (context.mounted) showErrorSnack(context, e);
      }
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(thread?.title ?? '', maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [
          if (canModerate)
            PopupMenuButton<String>(
              tooltip: l10n.forumThreadActions,
              icon: Icon(Icons.more_vert, semanticLabel: l10n.forumThreadActions),
              onSelected: (action) => run(
                () => switch (action) {
                  'pin' => controller.setPinned(pinned: !thread.pinned),
                  'hide' => controller.setThreadHidden(hidden: !thread.hidden),
                  _ => Future<void>.value(),
                },
              ),
              itemBuilder: (_) => [
                PopupMenuItem(value: 'pin', child: Text(thread.pinned ? l10n.forumUnpin : l10n.forumPin)),
                PopupMenuItem(
                  value: 'hide',
                  child: Text(thread.hidden ? l10n.forumRestoreThread : l10n.forumHideThread),
                ),
              ],
            ),
        ],
      ),
      body: AsyncValueView(
        value: value,
        onRetry: () => ref.invalidate(threadProvider(threadId)),
        data: (state) => Column(
          children: [
            Expanded(
              child: RefreshIndicator(
                onRefresh: () => ref.refresh(threadProvider(threadId).future),
                child: ListView.separated(
                  padding: const EdgeInsets.only(bottom: 16),
                  itemCount: state.posts.length + 1,
                  separatorBuilder: (_, _) => const Divider(height: 1),
                  itemBuilder: (context, i) {
                    if (i == state.posts.length) {
                      return state.nextCursor == null
                          ? const SizedBox(height: 8)
                          : Padding(
                              padding: const EdgeInsets.all(16),
                              child: OutlinedButton(
                                onPressed: state.loadingMore ? null : () => run(controller.loadMore),
                                child: Text(l10n.loadMore),
                              ),
                            );
                    }
                    return PostTile(
                      post: state.posts[i],
                      user: user,
                      canModerate: canModerate,
                      onAction: (action, post) => _onAction(context, ref, action, post),
                    );
                  },
                ),
              ),
            ),
            if (user == null)
              SafeArea(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: OutlinedButton.icon(
                    onPressed: () =>
                        context.push('/entrar?desde=${Uri.encodeComponent('/hilo/$threadId')}'),
                    icon: const Icon(Icons.login),
                    label: Text(l10n.forumLoginToReply),
                  ),
                ),
              )
            else
              _Composer(onSend: controller.reply),
          ],
        ),
      ),
    );
  }

  Future<void> _onAction(BuildContext context, WidgetRef ref, PostAction action, ForumPost post) async {
    final l10n = AppLocalizations.of(context);
    final controller = ref.read(threadProvider(threadId).notifier);
    try {
      switch (action) {
        case PostAction.edit:
          final text = await showDialog<String>(
            context: context,
            builder: (_) => _EditDialog(initial: post.body ?? ''),
          );
          if (text != null && text.trim().isNotEmpty) await controller.edit(post.id, text);
        case PostAction.delete:
          final ok = await showDialog<bool>(
            context: context,
            builder: (context) => AlertDialog(
              content: Text(l10n.forumDeleteConfirm),
              actions: [
                TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
                FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.delete)),
              ],
            ),
          );
          if (ok ?? false) await controller.deletePost(post.id);
        case PostAction.report:
          final report = await showModalBottomSheet<(String, String)>(
            context: context,
            isScrollControlled: true,
            builder: (_) => const _ReportSheet(),
          );
          if (report != null) {
            await controller.report(post.id, reason: report.$1, note: report.$2);
            if (context.mounted) showSnack(context, l10n.forumReportSent);
          }
        case PostAction.hide:
          await controller.setPostHidden(post.id, hidden: true);
        case PostAction.restore:
          await controller.setPostHidden(post.id, hidden: false);
      }
    } on Object catch (e) {
      if (context.mounted) showErrorSnack(context, e);
    }
  }
}

enum PostAction { edit, delete, report, hide, restore }

/// Mensaje del foro. El texto es plano: nunca se interpreta HTML.
class PostTile extends ConsumerWidget {
  const PostTile({
    super.key,
    required this.post,
    required this.user,
    required this.canModerate,
    required this.onAction,
  });

  final ForumPost post;
  final AppUser? user;
  final bool canModerate;
  final void Function(PostAction action, ForumPost post) onAction;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final now = ref.watch(clockProvider)();
    final author = post.author?.displayName ?? l10n.forumDeletedUser;
    final canChange = post.canAuthorChange(user?.id, now);
    final isOwn = user != null && post.author?.id == user!.id;

    final actions = <PostAction>[
      if (canChange) ...[PostAction.edit, PostAction.delete],
      if (user != null && !isOwn && post.state == PostState.visible) PostAction.report,
      if (canModerate && post.state == PostState.visible) PostAction.hide,
      if (canModerate && post.state == PostState.hidden) PostAction.restore,
    ];

    final Widget body = switch (post.state) {
      PostState.visible => Text(post.body ?? ''),
      PostState.deleted => Text(l10n.forumPostDeleted, style: const TextStyle(fontStyle: FontStyle.italic)),
      PostState.hidden => canModerate && post.body != null
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(l10n.forumPostHiddenForEditors, style: theme.textTheme.labelSmall),
                Text(post.body!, style: TextStyle(color: theme.colorScheme.outline)),
              ],
            )
          : Text(l10n.forumPostHidden, style: const TextStyle(fontStyle: FontStyle.italic)),
    };

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 10, 4, 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(author, style: theme.textTheme.labelLarge),
                    TimeAgoText(post.createdAt, style: theme.textTheme.bodySmall),
                    if (post.editedAt != null) Text('· ${l10n.forumEdited}', style: theme.textTheme.bodySmall),
                  ],
                ),
                const SizedBox(height: 4),
                body,
                if (canChange)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      l10n.forumEditWindow(clockTime(l10n, post.editableUntil)),
                      style: theme.textTheme.bodySmall,
                    ),
                  ),
              ],
            ),
          ),
          if (actions.isNotEmpty)
            PopupMenuButton<PostAction>(
              tooltip: l10n.forumPostActions(author),
              // Etiqueta propia: en Android el tooltip va aparte y TalkBack/Maestro buscan la etiqueta.
              icon: Icon(Icons.more_vert, semanticLabel: l10n.forumPostActions(author)),
              onSelected: (a) => onAction(a, post),
              itemBuilder: (_) => [
                for (final a in actions)
                  PopupMenuItem(
                    value: a,
                    child: Text(switch (a) {
                      PostAction.edit => l10n.forumEdit,
                      PostAction.delete => l10n.delete,
                      PostAction.report => l10n.forumReport,
                      PostAction.hide => l10n.forumHide,
                      PostAction.restore => l10n.forumRestore,
                    }),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

class _Composer extends StatefulWidget {
  const _Composer({required this.onSend});

  final Future<void> Function(String body) onSend;

  @override
  State<_Composer> createState() => _ComposerState();
}

class _ComposerState extends State<_Composer> {
  final _text = TextEditingController();
  bool _sending = false;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final body = _text.text.trim();
    if (body.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      await widget.onSend(body);
      _text.clear();
    } on Object catch (e) {
      if (mounted) showErrorSnack(context, e);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 4, 4, 8),
        child: Row(
          children: [
            Expanded(
              child: TextField(
                controller: _text,
                minLines: 1,
                maxLines: 5,
                maxLength: 5000,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(hintText: l10n.forumReplyHint, counterText: ''),
              ),
            ),
            IconButton(
              onPressed: _sending ? null : _send,
              icon: _sending
                  ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                  : Semantics(label: l10n.forumSend, child: const Icon(Icons.send)),
            ),
          ],
        ),
      ),
    );
  }
}

class _EditDialog extends StatefulWidget {
  const _EditDialog({required this.initial});

  final String initial;

  @override
  State<_EditDialog> createState() => _EditDialogState();
}

class _EditDialogState extends State<_EditDialog> {
  late final _text = TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return AlertDialog(
      title: Text(l10n.forumEditTitle),
      content: TextField(controller: _text, minLines: 3, maxLines: 8, maxLength: 5000, autofocus: true),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
        FilledButton(onPressed: () => Navigator.pop(context, _text.text), child: Text(l10n.save)),
      ],
    );
  }
}

class _ReportSheet extends StatefulWidget {
  const _ReportSheet();

  @override
  State<_ReportSheet> createState() => _ReportSheetState();
}

class _ReportSheetState extends State<_ReportSheet> {
  String _reason = 'spam';
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final reasons = {
      'spam': l10n.forumReasonSpam,
      'ofensivo': l10n.forumReasonOffensive,
      'acoso': l10n.forumReasonHarassment,
      'otro': l10n.forumReasonOther,
    };
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(header: true, child: Text(l10n.forumReportTitle, style: Theme.of(context).textTheme.titleLarge)),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            children: [
              for (final e in reasons.entries)
                ChoiceChip(
                  label: Text(e.value),
                  selected: _reason == e.key,
                  onSelected: (_) => setState(() => _reason = e.key),
                ),
            ],
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _note,
            maxLength: 500,
            decoration: InputDecoration(labelText: l10n.forumReportNote),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, (_reason, _note.text)),
            child: Text(l10n.forumReportSend),
          ),
        ],
      ),
    );
  }
}
