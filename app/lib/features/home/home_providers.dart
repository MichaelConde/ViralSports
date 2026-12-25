import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/cache/cached.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import '../external_news/data/external_article.dart';
import '../match/match_models.dart';
import '../news/news_models.dart';

/// Inicio (`GET /home?follow=…`, RF-06): primero lo de los equipos seguidos; si no hay, lo más reciente.
class HomeData {
  const HomeData({
    required this.followedNews,
    required this.latestNews,
    required this.followedExternal,
    required this.latestExternal,
    required this.matches,
  });

  factory HomeData.fromJson(Json j) => HomeData(
        followedNews: j.list('followedNews', NewsCard.fromJson),
        latestNews: j.list('latestNews', NewsCard.fromJson),
        followedExternal: j.list('followedExternal', ExternalArticle.fromJson),
        latestExternal: j.list('latestExternal', ExternalArticle.fromJson),
        matches: j.list('matches', MatchView.fromJson),
      );

  final List<NewsCard> followedNews;
  final List<NewsCard> latestNews;
  final List<ExternalArticle> followedExternal;
  final List<ExternalArticle> latestExternal;
  final List<MatchView> matches;
}

final homeProvider = StreamProvider.autoDispose<Cached<HomeData>>((ref) {
  final api = ref.watch(apiClientProvider);
  final follow = ref.watch(followedTeamsProvider).map((t) => t.id).join(',');
  return cacheThenNetwork(
    store: ref.watch(cacheStoreProvider),
    key: 'home:$follow',
    now: ref.watch(clockProvider),
    fetch: () => api.get('/home', query: follow.isEmpty ? null : {'follow': follow}),
    decode: (json) => HomeData.fromJson(asJson(json)),
  );
});
