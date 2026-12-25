import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/providers.dart';
import '../../../core/widgets/async_views.dart';
import '../../../l10n/app_localizations.dart';
import '../data/external_article.dart';
import '../external_news_providers.dart';

/// «Fuentes y créditos» (RF-24): qué medios se usan y bajo qué condiciones.
class SourcesScreen extends ConsumerWidget {
  const SourcesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final sources = ref.watch(sourcesProvider);
    final openUrl = ref.watch(urlOpenerProvider);

    Future<void> open(Uri url) async {
      if (!await openUrl(url) && context.mounted) showSnack(context, l10n.externalOpenError);
    }

    return Scaffold(
      appBar: AppBar(title: Text(l10n.sourcesAndCredits)),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(sourcesProvider.future),
        child: ListView(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
              child: Text(l10n.sourcesIntro),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
              child: Text(l10n.sourcesOwnContent, style: Theme.of(context).textTheme.bodySmall),
            ),
            AsyncValueView(
              value: sources,
              onRetry: () => ref.invalidate(sourcesProvider),
              data: (credits) => credits.media.isEmpty && credits.dataSources.isEmpty
                  ? EmptyView(message: l10n.sourcesEmpty)
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (credits.dataSources.isNotEmpty) SectionHeader(l10n.sourcesData),
                        for (final d in credits.dataSources)
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(12),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(d.name, style: Theme.of(context).textTheme.titleMedium),
                                  const SizedBox(height: 4),
                                  Text(d.text),
                                  Wrap(
                                    spacing: 8,
                                    children: [
                                      TextButton.icon(
                                        onPressed: () => open(d.url),
                                        icon: const Icon(Icons.open_in_new, size: 18),
                                        label: Text(l10n.sourcesVisit(d.name)),
                                      ),
                                      if (d.licenseName != null && d.licenseUrl != null)
                                        TextButton(onPressed: () => open(d.licenseUrl!), child: Text(d.licenseName!)),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                        if (credits.media.isNotEmpty) SectionHeader(l10n.sourcesNews),
                        for (final s in credits.media)
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(12),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(s.name, style: Theme.of(context).textTheme.titleMedium),
                                  const SizedBox(height: 4),
                                  Text(_modeText(l10n, s)),
                                  Wrap(
                                    spacing: 8,
                                    children: [
                                      TextButton.icon(
                                        onPressed: () => open(s.homepageUrl),
                                        icon: const Icon(Icons.open_in_new, size: 18),
                                        label: Text(l10n.sourcesVisit(s.name)),
                                      ),
                                      if (s.licenseName != null && s.licenseUrl != null)
                                        TextButton(
                                          onPressed: () => open(s.licenseUrl!),
                                          child: Text(s.licenseName!),
                                        ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }

  static String _modeText(AppLocalizations l10n, SourceInfo s) => switch (s.contentMode) {
        ContentMode.linkOnly => l10n.sourcesModeLinkOnly,
        ContentMode.snippet => l10n.sourcesModeSnippet,
        ContentMode.fullText => l10n.sourcesModeFullText(s.licenseName ?? '—'),
      };
}
