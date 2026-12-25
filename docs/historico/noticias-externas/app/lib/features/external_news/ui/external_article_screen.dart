import 'package:flutter/material.dart';

import '../../../l10n/app_localizations.dart';
import '../data/external_article.dart';
import 'open_original.dart';
import 'source_attribution.dart';

/// Lectura de una noticia externa. Muestra el texto completo solo si la licencia lo permite;
/// si no, el extracto y un botón destacado hacia la nota original.
class ExternalArticleScreen extends StatelessWidget {
  const ExternalArticleScreen({super.key, required this.article, this.openUrl = openOriginal});

  final ExternalArticle article;
  final Future<bool> Function(Uri url) openUrl;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final isFullText = article.contentMode == ContentMode.fullText && article.body != null;
    final text = isFullText ? article.body! : article.excerpt;
    final foreign = article.language != null && article.language != 'es';

    return Scaffold(
      appBar: AppBar(title: Text(article.source.name)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Semantics(header: true, child: Text(article.title, style: theme.textTheme.headlineSmall)),
          const SizedBox(height: 8),
          Text(l10n.externalPublishedAt(article.publishedAt.toLocal()), style: theme.textTheme.bodySmall),
          const SizedBox(height: 12),
          SourceAttribution(article: article, onOpenLicense: openUrl),
          if (foreign) ...[
            const SizedBox(height: 8),
            Text(l10n.externalOriginalLanguage(article.language!), style: theme.textTheme.bodySmall),
          ],
          const Divider(height: 32),
          if (text != null) Text(text, style: theme.textTheme.bodyLarge),
          if (!isFullText) ...[
            const SizedBox(height: 12),
            Text(
              text == null ? l10n.externalLinkOnlyNotice(article.source.name) : l10n.externalExcerptNotice(article.source.name),
              style: theme.textTheme.bodyMedium?.copyWith(fontStyle: FontStyle.italic),
            ),
          ],
          const SizedBox(height: 24),
          FilledButton.icon(
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            onPressed: () async {
              final messenger = ScaffoldMessenger.of(context);
              if (!await openUrl(article.originalUrl)) {
                messenger.showSnackBar(SnackBar(content: Text(l10n.externalOpenError)));
              }
            },
            icon: const Icon(Icons.open_in_new),
            label: Text(l10n.externalReadFullOn(article.source.name)),
          ),
        ],
      ),
    );
  }
}
