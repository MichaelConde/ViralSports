import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:viralsports/core/api/api_exception.dart';
import 'package:viralsports/core/cache/cache_store.dart';
import 'package:viralsports/core/cache/cached.dart';

import '../helpers.dart';

int _decode(Object? json) => ((json! as Map)['n']! as num).toInt();

void main() {
  final saved = testNow.subtract(const Duration(hours: 2));

  test('con copia y red: primero la copia, luego la red, y la red queda guardada', () async {
    final store = MemoryCacheStore(entries: {'k': CacheEntry(json: '{"n":1}', savedAt: saved)});
    final out = await cacheThenNetwork<int>(
      store: store,
      key: 'k',
      fetch: () async => {'n': 2},
      decode: _decode,
      now: () => testNow,
    ).toList();

    expect(out.map((c) => (c.data, c.fromCache, c.isOfflineCopy)), [(1, true, false), (2, false, false)]);
    expect(out.first.savedAt, saved);
    expect(out.last.savedAt, testNow);
    expect(jsonDecode(store.entries['k']!.json), {'n': 2});
    expect(store.entries['k']!.savedAt, testNow);
  });

  test('sin red y con copia: se queda la copia con el error de red (aviso "Sin conexión")', () async {
    final store = MemoryCacheStore(entries: {'k': CacheEntry(json: '{"n":1}', savedAt: saved)});
    final out = await cacheThenNetwork<int>(
      store: store,
      key: 'k',
      fetch: () async => throw const ApiException(code: ApiException.network),
      decode: _decode,
    ).toList();

    expect(out, hasLength(2));
    expect(out.last.data, 1);
    expect(out.last.isOfflineCopy, isTrue);
    expect(out.last.savedAt, saved);
    expect(isConnectivityError(out.last.networkError), isTrue);
  });

  test('sin red y sin copia: el error llega a la pantalla', () async {
    final stream = cacheThenNetwork<int>(
      store: MemoryCacheStore(),
      key: 'k',
      fetch: () async => throw const ApiException(code: ApiException.timeout),
      decode: _decode,
    );
    await expectLater(stream, emitsError(isA<ApiException>().having((e) => e.code, 'code', 'TIMEOUT')));
  });

  test('una copia ilegible (cambió el contrato) se ignora y manda la red', () async {
    final store = MemoryCacheStore(entries: {'k': CacheEntry(json: '{"otro":true}', savedAt: saved)});
    final out = await cacheThenNetwork<int>(
      store: store,
      key: 'k',
      fetch: () async => {'n': 5},
      decode: _decode,
    ).toList();
    expect(out.map((c) => c.data), [5]);
  });

  test('un error del servidor (no de red) también se avisa sobre la copia', () async {
    final store = MemoryCacheStore(entries: {'k': CacheEntry(json: '{"n":1}', savedAt: saved)});
    final out = await cacheThenNetwork<int>(
      store: store,
      key: 'k',
      fetch: () async => throw const ApiException(code: 'INTERNAL', status: 500),
      decode: _decode,
    ).toList();
    expect(out.last.isOfflineCopy, isTrue);
    expect(isConnectivityError(out.last.networkError), isFalse);
  });

  test('si guardar la copia falla, la pantalla recibe el dato igualmente', () async {
    final out = await cacheThenNetwork<int>(
      store: _BrokenStore(),
      key: 'k',
      fetch: () async => {'n': 3},
      decode: _decode,
    ).toList();
    expect(out.single.data, 3);
  });
}

class _BrokenStore extends MemoryCacheStore {
  @override
  Future<CacheEntry?> read(String key) async => throw StateError('disco');

  @override
  Future<void> write(String key, String json, DateTime savedAt) async => throw StateError('disco lleno');
}
