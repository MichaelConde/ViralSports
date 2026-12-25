import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/providers.dart';
import '../../../core/widgets/async_views.dart';
import '../../../core/widgets/team_avatar.dart';
import '../../../l10n/app_localizations.dart';
import '../news_models.dart';
import '../news_providers.dart';

/// Lectura de una noticia propia (RF-04): título, cuerpo, fecha, autor y equipos relacionados.
/// Si se basa en otro medio, lo cita y enlaza la nota original.
class NewsScreen extends ConsumerWidget {
  const NewsScreen({super.key, required this.newsId});

  final String newsId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(newsArticleProvider(newsId));
    return Scaffold(
      appBar: AppBar(title: Text(value.value?.card.team.name ?? '')),
      body: AsyncValueView(
        value: value,
        onRetry: () => ref.invalidate(newsArticleProvider(newsId)),
        data: (article) => _NewsBody(article: article),
      ),
    );
  }
}

class _NewsBody extends ConsumerWidget {
  const _NewsBody({required this.article});

  final NewsArticle article;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final card = article.card;
    final cover = ref.watch(configProvider).media(card.coverImagePath);
    final source = card.source;

    Future<void> openSource(Uri url) async {
      if (!await ref.read(urlOpenerProvider)(url) && context.mounted) {
        showSnack(context, l10n.externalOpenError);
      }
    }

    return ListView(
      children: [
        if (cover != null)
          AspectRatio(
            aspectRatio: 16 / 9,
            child: Image.network(
              cover.toString(),
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => const SizedBox.shrink(),
            ),
          ),
        Padding(
          padding: const EdgeInsets.all(16),
          // Cada bloque (título como encabezado, autor, entradilla, cuerpo, fuente, equipos) es un nodo propio
          // para el lector de pantalla. Sin esto, Flutter fundía la noticia entera en una sola etiqueta (RNF-12).
          child: Semantics(
            explicitChildNodes: true,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (article.isDraft)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Chip(avatar: const Icon(Icons.edit_note), label: Text(l10n.newsDraft)),
                  ),
                Semantics(header: true, child: Text(card.title, style: theme.textTheme.headlineSmall)),
                const SizedBox(height: 8),
                Text(
                  '${l10n.newsBy(card.authorName ?? l10n.newsNoAuthor)} · ${l10n.publishedOn(card.publishedAt.toLocal())}',
                  style: theme.textTheme.bodySmall,
                ),
                if (card.summary.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Text(card.summary, style: theme.textTheme.titleSmall),
                ],
                const Divider(height: 32),
                // Texto plano: nunca se interpreta HTML.
                Text(article.body, style: theme.textTheme.bodyLarge),
                if (source != null) ...[
                  const SizedBox(height: 24),
                  Card(
                    margin: EdgeInsets.zero,
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              const ExcludeSemantics(child: Icon(Icons.public, size: 18)),
                              const SizedBox(width: 8),
                              Expanded(child: Text(l10n.newsBasedOn(source.name))),
                            ],
                          ),
                          TextButton.icon(
                            onPressed: () => openSource(source.url),
                            icon: const Icon(Icons.open_in_new, size: 18),
                            label: Text(l10n.newsOpenSource(source.name)),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 24),
                Text(l10n.newsRelatedTeams, style: theme.textTheme.titleSmall),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final t in [card.team, ...article.relatedTeams])
                      ActionChip(
                        avatar: TeamAvatar(
                          shortName: t.shortName,
                          primaryColor: t.primaryColor,
                          logoPath: t.logoPath,
                          size: 20,
                        ),
                        label: Text(t.name),
                        onPressed: () => context.push('/equipo/${t.slug}'),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
