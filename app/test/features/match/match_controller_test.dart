import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:viralsports/core/api/api_exception.dart';
import 'package:viralsports/core/api/token_holder.dart';
import 'package:viralsports/core/cache/cache_store.dart';
import 'package:viralsports/core/providers.dart';
import 'package:viralsports/features/match/match_models.dart';
import 'package:viralsports/features/match/match_providers.dart';

import '../../helpers.dart';

void main() {
  group('MatchController.backoff', () {
    test('1 s, 2 s, 4 s… hasta un máximo de 30 s', () {
      expect(
        [for (var i = 0; i <= 6; i++) MatchController.backoff(i).inSeconds],
        [1, 2, 4, 8, 16, 30, 30],
      );
      expect(MatchController.backoff(50), MatchController.maxBackoff);
      expect(MatchController.backoff(-1), const Duration(seconds: 1));
    });
  });

  group('MatchController: snapshot + SSE', () {
    late FakeApi api;
    late FakeSse sse;
    late MemoryCacheStore cache;
    late ProviderContainer container;
    const id = 'm-derbi';

    setUp(() {
      api = FakeApi();
      sse = FakeSse();
      cache = MemoryCacheStore();
      container = ProviderContainer.test(
        retry: (_, _) => null,
        overrides: [
          configProvider.overrideWithValue(testConfig()),
          httpClientProvider.overrideWithValue(api.client),
          streamClientFactoryProvider.overrideWithValue(sse.newClient),
          cacheStoreProvider.overrideWithValue(cache),
          tokenHolderProvider.overrideWithValue(TokenHolder(MemorySecureStore())),
          clockProvider.overrideWithValue(() => testNow),
        ],
      );
      // La familia es autoDispose: se mantiene viva mientras la prueba escucha.
      container.listen(matchControllerProvider(id), (_, _) {});
    });

    MatchScreenState state() => container.read(matchControllerProvider(id));
    MatchController controller() => container.read(matchControllerProvider(id).notifier);

    test('al reanudar abre el canal; snapshot y score actualizan el marcador y se guardan', () async {
      controller().resume();
      await pumpEventQueue();
      expect(sse.openCount, 1);
      expect(sse.requests.single.url.path, '/v1/matches/$id/stream');

      sse.send('snapshot', matchJson(score1: 1, score2: 0));
      await pumpEventQueue();
      expect(state().live, isTrue);
      expect(state().match!.score1, 1);

      sse.send('score', matchJson(score1: 2, score2: 0));
      await pumpEventQueue();
      expect(state().match!.score1, 2);
      expect(jsonDecode(cache.entries['match:$id']!.json), containsPair('score1', 2));
    });

    test('eventos desconocidos se ignoran', () async {
      controller().resume();
      await pumpEventQueue();
      sse.send('otro', {'x': 1});
      await pumpEventQueue();
      expect(state().match, isNull);
    });

    test('pausar cierra la conexión al instante (RNF-07)', () async {
      controller().resume();
      await pumpEventQueue();
      sse.send('snapshot', matchJson());
      await pumpEventQueue();
      expect(sse.openCount, 1);

      controller().pause();
      await pumpEventQueue();
      expect(sse.openCount, 0);
      expect(state().live, isFalse);
      expect(controller().isActive, isFalse);
      // El último marcador sigue en pantalla.
      expect(state().match, isNotNull);
    });

    test('con TOO_MANY_STREAMS pide el marcador por REST y sigue mostrando el partido', () async {
      sse.status = 429;
      api.json('GET /matches/$id', matchJson(score1: 3, score2: 1));

      controller().resume();
      await pumpEventQueue();

      expect(api.called('GET /matches/$id'), hasLength(1));
      expect(state().match!.score1, 3);
      expect(state().live, isFalse);
      expect(state().error, isA<ApiException>().having((e) => e.code, 'code', 'TOO_MANY_STREAMS'));
    });

    test('sin red se ve la copia guardada del último marcador (RNF-06)', () async {
      cache.entries['match:$id'] = CacheEntry(json: jsonEncode(matchJson(score1: 4)), savedAt: testNow);
      // Se crea otro partido para que lea la copia desde cero.
      const other = 'm-copia';
      cache.entries['match:$other'] = CacheEntry(json: jsonEncode(matchJson(id: other, score1: 4)), savedAt: testNow);
      container.listen(matchControllerProvider(other), (_, _) {});
      await pumpEventQueue();
      final s = container.read(matchControllerProvider(other));
      expect(s.fromCache, isTrue);
      expect(s.match!.score1, 4);
    });

    test('el editor corrige el marcador con PUT /matches/:id/score', () async {
      api.on('PUT /matches/$id/score', (req) => jsonResponse(matchJson(score1: 2, score2: 2)));
      await controller().saveScore(status: MatchStatus.live, score1: 2, score2: 2, minute: 80, period: '  ');
      expect(api.lastBody('PUT /matches/$id/score'), {
        'status': 'live',
        'score1': 2,
        'score2': 2,
        'minute': 80,
        'period': null,
      });
      expect(state().match!.score2, 2);
    });
  });
}
