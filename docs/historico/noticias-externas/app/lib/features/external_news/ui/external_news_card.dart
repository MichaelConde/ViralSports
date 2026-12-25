import 'package:flutter/material.dart';

import '../../../l10n/app_localizations.dart';
import '../data/external_article.dart';
import 'open_original.dart';
import 'source_attribution.dart';

/// Tarjeta de noticia externa para listas (inicio y ficha de equipo).
///
/// Se distingue de las noticias propias con la etiqueta «Medio externo», muestra siempre
/// la atribución y ofrece el enlace a la nota original. Sin licencia de texto completo,
/// solo enseña el titular y el extracto que el medio sindica.
class ExternalNewsCard extends StatelessWidget {
  const ExternalNewsCard({
    super.key,
    required this.article,
    required this.onOpenDetail,
    this.openUrl = openOriginal,
  });

  final ExternalArticle article;
  final ValueChanged<ExternalArticle> onOpenDetail;
  final Future<bool> Function(Uri url) openUrl;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final published = article.publishedAt.toLocal();

    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => article.hasReadableContent ? onOpenDetail(article) : _open(context),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  _Badge(label: l10n.externalBadge),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      article.source.name,
                      style: theme.textTheme.labelLarge,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(article.title, style: theme.textTheme.titleMedium, maxLines: 3, overflow: TextOverflow.ellipsis),
              if (article.excerpt != null) ...[
                const SizedBox(height: 6),
                Text(article.excerpt!, style: theme.textTheme.bodyMedium, maxLines: 3, overflow: TextOverflow.ellipsis),
              ],
              const SizedBox(height: 8),
              SourceAttribution(article: article),
              Row(
                children: [
                  Text(l10n.externalPublishedAt(published), style: theme.textTheme.bodySmall),
                  const Spacer(),
                  TextButton.icon(
                    onPressed: () => _open(context),
                    icon: const Icon(Icons.open_in_new, size: 18),
                    label: Text(l10n.externalReadOn(article.source.name)),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _open(BuildContext context) async {
    final messenger = ScaffoldMessenger.maybeOf(context);
    final error = AppLocalizations.of(context).externalOpenError;
    if (!await openUrl(article.originalUrl)) {
      messenger?.showSnackBar(SnackBar(content: Text(error)));
    }
  }
}

class _Badge extends StatelessWidget {
  const _Badge({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: scheme.secondaryContainer,
        borderRadius: BorderRadius.circular(4),
      ),
      child: Text(label, style: TextStyle(color: scheme.onSecondaryContainer, fontSize: 12, fontWeight: FontWeight.w600)),
    );
  }
}
