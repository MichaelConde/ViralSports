import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/json.dart';
import '../../core/providers.dart';
import '../../core/widgets/async_views.dart';
import '../../l10n/app_localizations.dart';
import '../account/session_controller.dart';
import '../account/ui/validators.dart';
import '../account/user.dart';

/// Imagen elegida por el editor (bytes + nombre de archivo).
typedef PickedImage = ({List<int> bytes, String name});

/// Galería del teléfono. Se sustituye en pruebas.
final imagePickerProvider = Provider<Future<PickedImage?> Function()>((ref) {
  return () async {
    final file = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 2000, imageQuality: 85);
    if (file == null) return null;
    return (bytes: await file.readAsBytes(), name: file.name);
  };
});

/// Escribir una noticia (`/editor/noticia?equipo=<id>`, RF-05). Solo para editores de algún equipo:
/// el resto ve un aviso y ningún formulario. La API vuelve a comprobarlo (`FORBIDDEN_TEAM`).
class NewsEditorScreen extends ConsumerWidget {
  const NewsEditorScreen({super.key, this.teamId});

  final String? teamId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(sessionProvider);
    final teams = user?.editorTeams ?? const <EditorTeam>[];
    return Scaffold(
      appBar: AppBar(title: Text(l10n.editorNewsTitle)),
      body: teams.isEmpty
          ? EmptyView(message: l10n.editorOnlyEditors, icon: Icons.lock_outline)
          : _NewsForm(
              teams: teams,
              initialTeamId: teams.any((t) => t.id == teamId) ? teamId! : teams.first.id,
            ),
    );
  }
}

class _NewsForm extends ConsumerStatefulWidget {
  const _NewsForm({required this.teams, required this.initialTeamId});

  final List<EditorTeam> teams;
  final String initialTeamId;

  @override
  ConsumerState<_NewsForm> createState() => _NewsFormState();
}

class _NewsFormState extends ConsumerState<_NewsForm> {
  final _form = GlobalKey<FormState>();
  late String _teamId = widget.initialTeamId;
  final _title = TextEditingController();
  final _summary = TextEditingController();
  final _body = TextEditingController();
  final _sourceName = TextEditingController();
  final _sourceUrl = TextEditingController();
  String? _coverPath;
  bool _uploading = false;
  bool _sending = false;

  @override
  void dispose() {
    for (final c in [_title, _summary, _body, _sourceName, _sourceUrl]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _pickCover() async {
    final picked = await ref.read(imagePickerProvider)();
    if (picked == null || !mounted) return;
    setState(() => _uploading = true);
    try {
      final path = await ref.read(apiClientProvider).uploadImage(bytes: picked.bytes, filename: picked.name);
      if (mounted) setState(() => _coverPath = path);
    } on Object catch (e) {
      if (mounted) showErrorSnack(context, e);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _submit({required bool publish}) async {
    if (!(_form.currentState?.validate() ?? false)) return;
    final l10n = AppLocalizations.of(context);
    setState(() => _sending = true);
    final hasSource = _sourceName.text.trim().isNotEmpty;
    try {
      final json = asJson(
        await ref.read(apiClientProvider).post(
          '/news',
          body: {
            'teamId': _teamId,
            'title': _title.text.trim(),
            'summary': _summary.text.trim(),
            'body': _body.text.trim(),
            'coverImagePath': _coverPath,
            'relatedTeamIds': const <String>[],
            'sourceName': hasSource ? _sourceName.text.trim() : null,
            'sourceUrl': hasSource ? _sourceUrl.text.trim() : null,
            'status': publish ? 'published' : 'draft',
          },
        ),
      );
      if (!mounted) return;
      showSnack(context, publish ? l10n.editorPublished : l10n.editorDraftSaved);
      context.pushReplacement('/noticia/${json.str('id')}');
    } on Object catch (e) {
      if (mounted) {
        setState(() => _sending = false);
        showErrorSnack(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final cover = ref.watch(configProvider).media(_coverPath);

    String? sourcePair(String? _) {
      final name = _sourceName.text.trim().isNotEmpty;
      final url = _sourceUrl.text.trim().isNotEmpty;
      return name == url ? null : l10n.validationSourcePair;
    }

    return Form(
      key: _form,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          DropdownButtonFormField<String>(
            initialValue: _teamId,
            decoration: InputDecoration(labelText: l10n.editorTeamField),
            items: [for (final t in widget.teams) DropdownMenuItem(value: t.id, child: Text(t.name))],
            onChanged: (v) => setState(() => _teamId = v ?? _teamId),
          ),
          const SizedBox(height: 12),
          TextFormField(
            controller: _title,
            maxLength: 160,
            decoration: InputDecoration(labelText: l10n.editorTitleField),
            validator: (v) => Validators.length(l10n, v, 5, 160),
          ),
          TextFormField(
            controller: _summary,
            maxLength: 300,
            maxLines: 3,
            decoration: InputDecoration(labelText: l10n.editorSummaryField),
            validator: (v) => Validators.length(l10n, v, 0, 300),
          ),
          TextFormField(
            controller: _body,
            minLines: 8,
            maxLines: 20,
            maxLength: 20000,
            decoration: InputDecoration(labelText: l10n.editorBodyField, alignLabelWithHint: true),
            validator: (v) => Validators.required(l10n, v),
          ),
          const SizedBox(height: 8),
          Text(l10n.editorCover, style: theme.textTheme.titleSmall),
          const SizedBox(height: 4),
          Text(l10n.editorCoverHelp, style: theme.textTheme.bodySmall),
          if (cover != null)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: AspectRatio(
                aspectRatio: 16 / 9,
                child: Image.network(cover.toString(), fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox()),
              ),
            ),
          Wrap(
            spacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: _uploading ? null : _pickCover,
                icon: _uploading
                    ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.photo_library_outlined),
                label: Text(_uploading ? l10n.editorUploading : l10n.editorCoverPick),
              ),
              if (_coverPath != null)
                TextButton(onPressed: () => setState(() => _coverPath = null), child: Text(l10n.editorCoverRemove)),
            ],
          ),
          const Divider(height: 32),
          Text(l10n.editorSourceSection, style: theme.textTheme.titleSmall),
          const SizedBox(height: 4),
          Text(l10n.editorSourceHelp, style: theme.textTheme.bodySmall),
          const SizedBox(height: 8),
          TextFormField(
            controller: _sourceName,
            maxLength: 80,
            decoration: InputDecoration(labelText: l10n.editorSourceName),
            validator: (v) => sourcePair(v) ?? (v!.trim().isEmpty ? null : Validators.length(l10n, v, 2, 80)),
          ),
          TextFormField(
            controller: _sourceUrl,
            keyboardType: TextInputType.url,
            decoration: InputDecoration(labelText: l10n.editorSourceUrl),
            validator: (v) => sourcePair(v) ?? Validators.optionalUrl(l10n, v),
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _sending || _uploading ? null : () => _submit(publish: true),
            child: Text(l10n.editorPublishNow),
          ),
          const SizedBox(height: 8),
          OutlinedButton(
            onPressed: _sending || _uploading ? null : () => _submit(publish: false),
            child: Text(l10n.editorSaveDraft),
          ),
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}
