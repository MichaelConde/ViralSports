import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../features/external_news/ui/open_original.dart';
import 'api/api_client.dart';
import 'api/token_holder.dart';
import 'cache/cache_store.dart';
import 'config.dart';

/// Dependencias de la app. `main.dart` sustituye las que necesitan arranque (base de datos,
/// almacén cifrado); las pruebas sustituyen la red, el reloj y el navegador.
final configProvider = Provider<AppConfig>((ref) => AppConfig.fromEnvironment());

final httpClientProvider = Provider<http.Client>((ref) {
  final client = http.Client();
  ref.onDispose(client.close);
  return client;
});

/// Cliente nuevo por cada canal SSE (se cierra al salir del partido).
final streamClientFactoryProvider = Provider<http.Client Function()>((ref) => http.Client.new);

final secureStoreProvider = Provider<SecureStore>((ref) => const FlutterSecureStore());

final tokenHolderProvider = Provider<TokenHolder>((ref) {
  final holder = TokenHolder(ref.watch(secureStoreProvider));
  ref.onDispose(holder.dispose);
  return holder;
});

final apiClientProvider = Provider<ApiClient>(
  (ref) => ApiClient(
    config: ref.watch(configProvider),
    client: ref.watch(httpClientProvider),
    tokens: ref.watch(tokenHolderProvider),
    streamClientFactory: ref.watch(streamClientFactoryProvider),
  ),
);

final cacheStoreProvider = Provider<CacheStore>((ref) => MemoryCacheStore());

/// Reloj inyectable: las etiquetas "hace X" y la ventana de 15 minutos se prueban sin esperar.
final clockProvider = Provider<DateTime Function()>((ref) => DateTime.now);

/// Abre la nota original en el navegador del sistema (nunca WebView).
final urlOpenerProvider = Provider<UrlOpener>((ref) => openOriginal);

/// Equipos seguidos leídos al arrancar (los guarda el [CacheStore]).
final initialFollowedProvider = Provider<List<FollowedTeam>>((ref) => const []);

/// Equipos seguidos. Viven en el teléfono, también sin cuenta (RF-06).
final followedTeamsProvider =
    NotifierProvider<FollowedTeamsController, List<FollowedTeam>>(FollowedTeamsController.new);

class FollowedTeamsController extends Notifier<List<FollowedTeam>> {
  @override
  List<FollowedTeam> build() => ref.watch(initialFollowedProvider);

  bool isFollowing(String teamId) => state.any((t) => t.id == teamId);

  Future<void> toggle(FollowedTeam team) async {
    final store = ref.read(cacheStoreProvider);
    if (isFollowing(team.id)) {
      state = [for (final t in state) if (t.id != team.id) t];
      await store.unfollow(team.id);
    } else {
      state = [...state, team];
      await store.follow(team);
    }
  }
}
