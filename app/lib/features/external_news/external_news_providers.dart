import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/providers.dart';
import 'data/external_article.dart';
import 'data/external_news_repository.dart';

final externalNewsRepositoryProvider =
    Provider<ExternalNewsRepository>((ref) => ExternalNewsRepository(ref.watch(apiClientProvider)));

final externalArticleProvider = FutureProvider.autoDispose.family<ExternalArticle, String>(
  (ref, id) => ref.watch(externalNewsRepositoryProvider).get(id),
);

/// Página «Fuentes y créditos».
final sourcesProvider = FutureProvider.autoDispose<Credits>(
  (ref) => ref.watch(externalNewsRepositoryProvider).sources(),
);
