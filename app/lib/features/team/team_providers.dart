import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/cache/cached.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import 'team_models.dart';

final sportsProvider = FutureProvider.autoDispose<List<Sport>>(
  (ref) async => (await ref.watch(apiClientProvider).getJson('/sports')).list('items', Sport.fromJson),
);

/// Ficha de equipo por id o slug (RF-03). Sin red se ve la última ficha guardada (RNF-06).
final teamDetailProvider = StreamProvider.autoDispose.family<Cached<TeamDetail>, String>((ref, key) {
  final api = ref.watch(apiClientProvider);
  return cacheThenNetwork(
    store: ref.watch(cacheStoreProvider),
    key: 'team:$key',
    now: ref.watch(clockProvider),
    fetch: () => api.get('/teams/${Uri.encodeComponent(key)}'),
    decode: (json) => TeamDetail.fromJson(asJson(json)),
  );
});

final rosterProvider = FutureProvider.autoDispose.family<List<Player>, String>(
  (ref, teamId) async =>
      (await ref.watch(apiClientProvider).getJson('/teams/$teamId/roster')).list('items', Player.fromJson),
);

/// Búsqueda de equipos (RF-02): deporte opcional y texto sin depender de tildes (lo resuelve la API).
typedef TeamsQuery = ({String? sport, String q});

class TeamsList {
  const TeamsList({required this.items, this.nextOffset, this.loadingMore = false});

  final List<Team> items;
  final int? nextOffset;
  final bool loadingMore;
}

final teamsListProvider =
    AsyncNotifierProvider.autoDispose.family<TeamsListController, TeamsList, TeamsQuery>(TeamsListController.new);

class TeamsListController extends AsyncNotifier<TeamsList> {
  TeamsListController(this.query);

  final TeamsQuery query;

  static const pageSize = 50;

  Future<TeamsPage> _fetch(int offset) async => TeamsPage.fromJson(
        await ref.read(apiClientProvider).getJson(
          '/teams',
          query: {
            'limit': '$pageSize',
            'offset': '$offset',
            'sport': ?query.sport,
            if (query.q.trim().isNotEmpty) 'q': query.q.trim(),
          },
        ),
      );

  @override
  Future<TeamsList> build() async {
    final page = await _fetch(0);
    return TeamsList(items: page.items, nextOffset: page.nextOffset);
  }

  Future<void> loadMore() async {
    final current = state.value;
    if (current == null || current.nextOffset == null || current.loadingMore) return;
    state = AsyncData(TeamsList(items: current.items, nextOffset: current.nextOffset, loadingMore: true));
    try {
      final page = await _fetch(current.nextOffset!);
      if (!ref.mounted) return;
      state = AsyncData(TeamsList(items: [...current.items, ...page.items], nextOffset: page.nextOffset));
    } on Object {
      if (ref.mounted) state = AsyncData(current);
      rethrow;
    }
  }
}
