import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/providers.dart';
import 'news_models.dart';

/// Noticia completa (RF-04). Los borradores solo los devuelve la API a un editor del equipo.
final newsArticleProvider = FutureProvider.autoDispose.family<NewsArticle, String>(
  (ref, id) async => NewsArticle.fromJson(await ref.watch(apiClientProvider).getJson('/news/$id')),
);
