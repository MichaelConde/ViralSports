import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/providers.dart';
import '../../../core/widgets/async_views.dart';
import '../../../l10n/app_localizations.dart';
import '../data/external_article.dart';
import '../external_news_providers.dart';
import 'open_original.dart';
import 'source_attribution.dart';

/// Ruta `/externa/:id`: usa el artículo que llega de la lista o lo pide a la API.
class ExternalArticleRoute extends ConsumerWidget {
  const ExternalArticleRoute({super.key, required this.id, this.initial});

  final String id;
  final ExternalArticle? initial;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final openUrl = ref.watch(urlOpenerProvider);
    final article = initial;
    if (article != null && article.id == id) {
      return ExternalArticleScreen(article: article, openUrl: openUrl);
    }
    final value = ref.watch(externalArticleProvider(id));
    return value.hasValue
        ? ExternalArticleScreen(article: value.requireValue, openUrl: openUrl)
        : Scaffold(
            appBar: AppBar(),
            body: AsyncValueView(
              value: value,
              data: (_) => const SizedBox.shrink(),
              onRetry: () => ref.invalidate(externalArticleProvider(id)),
            ),
          );
  }
}

/// Lectura de una noticia externa. Muestra el texto completo solo si la licencia lo permite;
/// si no, el extracto y un botón destacado hacia la nota original.
class ExternalArticleScreen extends StatelessWidget {
  const ExternalArticleScreen({super.key, required this.article, this.openUrl = openOriginal});

  final ExternalArticle article;
  final UrlOpener openUrl;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final isFullText = article.contentMode == ContentMode.fullText && article.body != null;
    final text = isFullText ? article.body! : article.excerpt;
    final foreign = article.language != null && article.language != 'es';
    final image = article.imageUrl;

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
          // La API solo manda imagen si la licencia de imágenes del medio lo permite.
          if (image != null) ...[
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.network(
                image.toString(),
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => const SizedBox.shrink(),
              ),
            ),
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(l10n.externalImageCredit(article.source.name), style: theme.textTheme.bodySmall),
            ),
          ],
          const Divider(height: 32),
          if (text != null) Text(text, style: theme.textTheme.bodyLarge),
          if (!isFullText) ...[
            const SizedBox(height: 12),
            Text(
              text == null
                  ? l10n.externalLinkOnlyNotice(article.source.name)
                  : l10n.externalExcerptNotice(article.source.name),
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
