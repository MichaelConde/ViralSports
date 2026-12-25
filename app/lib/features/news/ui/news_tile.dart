import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/providers.dart';
import '../../../core/widgets/team_avatar.dart';
import '../../../core/widgets/time_ago.dart';
import '../news_models.dart';

/// Tarjeta de noticia PROPIA (escrita por un editor). Toca para leerla (`/noticia/:id`).
class NewsTile extends ConsumerWidget {
  const NewsTile({super.key, required this.news});

  final NewsCard news;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final cover = ref.watch(configProvider).media(news.coverImagePath);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Semantics(
        button: true,
        child: InkWell(
          onTap: () => context.push('/noticia/${news.id}'),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (cover != null)
                AspectRatio(
                  aspectRatio: 16 / 9,
                  child: Image.network(
                    cover.toString(),
                    fit: BoxFit.cover,
                    errorBuilder: (_, _, _) => ColoredBox(color: theme.colorScheme.surfaceContainerHighest),
                  ),
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        TeamAvatar(
                          shortName: news.team.shortName,
                          primaryColor: news.team.primaryColor,
                          logoPath: news.team.logoPath,
                          size: 20,
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(news.team.name, style: theme.textTheme.labelLarge, overflow: TextOverflow.ellipsis),
                        ),
                        TimeAgoText(news.publishedAt, style: theme.textTheme.bodySmall),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(news.title, style: theme.textTheme.titleMedium, maxLines: 3, overflow: TextOverflow.ellipsis),
                    if (news.summary.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(news.summary, style: theme.textTheme.bodyMedium, maxLines: 3, overflow: TextOverflow.ellipsis),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
