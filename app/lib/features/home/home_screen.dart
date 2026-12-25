import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/providers.dart';
import '../../core/widgets/async_views.dart';
import '../../core/widgets/banners.dart';
import '../../l10n/app_localizations.dart';
import '../external_news/data/external_article.dart';
import '../external_news/ui/external_news_card.dart';
import '../match/match_models.dart';
import '../match/ui/match_tile.dart';
import '../news/ui/news_tile.dart';
import 'home_providers.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final value = ref.watch(homeProvider);
    final hasFollows = ref.watch(followedTeamsProvider).isNotEmpty;
    final openUrl = ref.watch(urlOpenerProvider);

    void openExternal(ExternalArticle a) => context.push('/externa/${a.id}', extra: a);

    List<Widget> external(String title, List<ExternalArticle> items) => [
          if (items.isNotEmpty) SectionHeader(title),
          for (final a in items) ExternalNewsCard(article: a, onOpenDetail: openExternal, openUrl: openUrl),
        ];

    return Scaffold(
      appBar: AppBar(title: Text(l10n.appTitle)),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(homeProvider),
        child: AsyncValueView(
          value: value,
          onRetry: () => ref.invalidate(homeProvider),
          data: (cached) {
            final home = cached.data;
            return ListView(
              children: [
                if (cached.isOfflineCopy) OfflineBanner(savedAt: cached.savedAt),
                if (!hasFollows)
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.star_outline),
                      title: Text(l10n.homeFollowHint),
                      trailing: TextButton(
                        onPressed: () => context.go('/equipos'),
                        child: Text(l10n.homeFollowHintAction),
                      ),
                    ),
                  ),
                SectionHeader(
                  hasFollows
                      ? l10n.homeYourMatches
                      : home.matches.any((m) => m.status == MatchStatus.scheduled)
                          ? l10n.homeNextMatches
                          : l10n.homeLiveNow,
                ),
                if (home.matches.isEmpty)
                  EmptyView(message: l10n.homeNoMatches, icon: Icons.sports)
                else
                  for (final m in home.matches) MatchTile(match: m, showDay: true),
                if (home.followedNews.isNotEmpty) ...[
                  SectionHeader(l10n.homeFollowedNews),
                  for (final n in home.followedNews) NewsTile(news: n),
                ],
                ...external(l10n.homeFollowedExternal, home.followedExternal),
                if (home.latestNews.isNotEmpty) ...[
                  SectionHeader(l10n.homeLatestNews),
                  for (final n in home.latestNews) NewsTile(news: n),
                ],
                ...external(l10n.homeLatestExternal, home.latestExternal),
                ListTile(
                  leading: const Icon(Icons.info_outline),
                  title: Text(l10n.sourcesAndCredits),
                  onTap: () => context.push('/fuentes'),
                ),
                const SizedBox(height: 24),
              ],
            );
          },
        ),
      ),
    );
  }
}
