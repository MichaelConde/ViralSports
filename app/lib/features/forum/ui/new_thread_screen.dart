import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/async_views.dart';
import '../../../l10n/app_localizations.dart';
import '../forum_providers.dart';

/// Nuevo hilo (`/equipo/:id/foro/nuevo`). El router exige sesión antes de llegar aquí.
class NewThreadScreen extends ConsumerStatefulWidget {
  const NewThreadScreen({super.key, required this.teamId});

  final String teamId;

  @override
  ConsumerState<NewThreadScreen> createState() => _NewThreadScreenState();
}

class _NewThreadScreenState extends ConsumerState<NewThreadScreen> {
  final _form = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _body = TextEditingController();
  bool _sending = false;

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _sending = true);
    try {
      final thread = await ref
          .read(threadsProvider(widget.teamId).notifier)
          .create(title: _title.text, body: _body.text);
      if (mounted) context.pushReplacement('/hilo/${thread.id}');
    } on Object catch (e) {
      // RNF-06: publicar avisa del fallo y no deja un indicador eterno.
      if (mounted) {
        setState(() => _sending = false);
        showErrorSnack(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.forumNewThread)),
      body: Form(
        key: _form,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            TextFormField(
              controller: _title,
              maxLength: 140,
              decoration: InputDecoration(labelText: l10n.forumThreadTitleField),
              validator: (v) => (v?.trim().length ?? 0) < 3 ? l10n.validationLength(3, 140) : null,
            ),
            const SizedBox(height: 8),
            TextFormField(
              controller: _body,
              maxLength: 5000,
              minLines: 5,
              maxLines: 12,
              decoration: InputDecoration(labelText: l10n.forumBodyField, alignLabelWithHint: true),
              validator: (v) => (v?.trim().isEmpty ?? true) ? l10n.validationRequired : null,
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: _sending ? null : _submit,
              child: _sending
                  ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                  : Text(l10n.forumPublish),
            ),
          ],
        ),
      ),
    );
  }
}
