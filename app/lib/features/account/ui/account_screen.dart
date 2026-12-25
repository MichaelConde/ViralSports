import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/async_views.dart';
import '../../../l10n/app_localizations.dart';
import '../session_controller.dart';
import '../user.dart';
import 'validators.dart';

/// Pestaña «Cuenta». Sin sesión se puede leer todo (RF-19).
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(sessionProvider);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.navAccount)),
      body: ListView(
        children: [
          if (user == null) ..._guest(context, l10n) else ..._signedIn(context, ref, l10n, user),
          const Divider(height: 32),
          ListTile(
            leading: const Icon(Icons.info_outline),
            title: Text(l10n.sourcesAndCredits),
            onTap: () => context.push('/fuentes'),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Text(l10n.accountAbout, style: Theme.of(context).textTheme.bodySmall),
          ),
        ],
      ),
    );
  }

  List<Widget> _guest(BuildContext context, AppLocalizations l10n) => [
        Padding(padding: const EdgeInsets.all(16), child: Text(l10n.accountGuestIntro)),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: FilledButton(onPressed: () => context.push('/entrar'), child: Text(l10n.login)),
        ),
        const SizedBox(height: 8),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: OutlinedButton(onPressed: () => context.push('/registro'), child: Text(l10n.register)),
        ),
      ];

  List<Widget> _signedIn(BuildContext context, WidgetRef ref, AppLocalizations l10n, AppUser user) {
    final session = ref.read(sessionProvider.notifier);
    return [
      ListTile(
        leading: const CircleAvatar(child: Icon(Icons.person)),
        title: Text(l10n.accountHello(user.displayName)),
        subtitle: Text(user.email ?? ''),
      ),
      if (user.isAdmin)
        ListTile(leading: const Icon(Icons.admin_panel_settings_outlined), title: Text(l10n.accountAdmin)),
      if (user.isEditor)
        ListTile(
          leading: const Icon(Icons.badge_outlined),
          title: Text(l10n.accountEditorOf(user.editorTeams.map((t) => t.name).join(', '))),
        ),
      if (user.isEditor)
        ListTile(
          leading: const Icon(Icons.edit),
          title: Text(l10n.teamWriteNews),
          onTap: () => context.push('/editor/noticia'),
        ),
      if (user.canModerate)
        ListTile(
          leading: const Icon(Icons.flag_outlined),
          title: Text(l10n.accountModeration),
          onTap: () => context.push('/moderacion'),
        ),
      ListTile(
        leading: const Icon(Icons.drive_file_rename_outline),
        title: Text(l10n.accountChangeName),
        onTap: () => _changeName(context, ref, user),
      ),
      ListTile(
        leading: const Icon(Icons.logout),
        title: Text(l10n.logout),
        onTap: () async {
          await session.logout();
          if (context.mounted) showSnack(context, l10n.loggedOut);
        },
      ),
      ListTile(
        leading: Icon(Icons.delete_forever_outlined, color: Theme.of(context).colorScheme.error),
        title: Text(l10n.accountDelete),
        onTap: () => _deleteAccount(context, ref),
      ),
    ];
  }

  Future<void> _changeName(BuildContext context, WidgetRef ref, AppUser user) async {
    final l10n = AppLocalizations.of(context);
    final name = await showDialog<String>(
      context: context,
      builder: (_) => _TextPromptDialog(
        title: l10n.accountChangeName,
        label: l10n.displayNameField,
        initial: user.displayName,
        validator: (v) => Validators.displayName(l10n, v),
      ),
    );
    if (name == null || !context.mounted) return;
    try {
      await ref.read(sessionProvider.notifier).updateDisplayName(name);
      if (context.mounted) showSnack(context, l10n.accountNameSaved);
    } on Object catch (e) {
      if (context.mounted) showErrorSnack(context, e);
    }
  }

  Future<void> _deleteAccount(BuildContext context, WidgetRef ref) async {
    final l10n = AppLocalizations.of(context);
    final password = await showDialog<String>(
      context: context,
      builder: (_) => _TextPromptDialog(
        title: l10n.accountDelete,
        message: l10n.accountDeleteExplain,
        label: l10n.passwordField,
        obscure: true,
        confirmLabel: l10n.delete,
        validator: (v) => Validators.required(l10n, v),
      ),
    );
    if (password == null || !context.mounted) return;
    try {
      await ref.read(sessionProvider.notifier).deleteAccount(password);
      if (context.mounted) showSnack(context, l10n.accountDeleted);
    } on Object catch (e) {
      if (context.mounted) showErrorSnack(context, e);
    }
  }
}

class _TextPromptDialog extends StatefulWidget {
  const _TextPromptDialog({
    required this.title,
    required this.label,
    required this.validator,
    this.message,
    this.initial = '',
    this.obscure = false,
    this.confirmLabel,
  });

  final String title;
  final String? message;
  final String label;
  final String initial;
  final bool obscure;
  final String? confirmLabel;
  final String? Function(String?) validator;

  @override
  State<_TextPromptDialog> createState() => _TextPromptDialogState();
}

class _TextPromptDialogState extends State<_TextPromptDialog> {
  final _form = GlobalKey<FormState>();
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
      title: Text(widget.title),
      content: Form(
        key: _form,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (widget.message != null) ...[Text(widget.message!), const SizedBox(height: 12)],
            TextFormField(
              controller: _text,
              obscureText: widget.obscure,
              autofocus: true,
              decoration: InputDecoration(labelText: widget.label),
              validator: widget.validator,
            ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
        FilledButton(
          onPressed: () {
            if (_form.currentState?.validate() ?? false) Navigator.pop(context, _text.text);
          },
          child: Text(widget.confirmLabel ?? l10n.save),
        ),
      ],
    );
  }
}
