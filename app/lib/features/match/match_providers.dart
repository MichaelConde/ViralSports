import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_exception.dart';
import '../../core/api/sse.dart';
import '../../core/cache/cached.dart';
import '../../core/format/formatters.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import 'match_models.dart';

/// Tablero de un día local (RF-07), primero desde la copia guardada y luego de la red.
final dayMatchesProvider = StreamProvider.autoDispose.family<Cached<List<MatchView>>, DateTime>((ref, day) {
  final api = ref.watch(apiClientProvider);
  final range = localDayRangeUtc(day);
  return cacheThenNetwork(
    store: ref.watch(cacheStoreProvider),
    key: 'matches:${dayKey(day)}',
    now: ref.watch(clockProvider),
    fetch: () => api.get(
      '/matches',
      query: {'from': range.from.toIso8601String(), 'to': range.to.toIso8601String()},
    ),
    decode: (json) => asJson(json).list('items', MatchView.fromJson),
  );
});

class MatchScreenState {
  const MatchScreenState({
    this.match,
    this.error,
    this.live = false,
    this.fromCache = false,
  });

  final MatchView? match;

  /// Último error de conexión (se sigue reintentando en segundo plano).
  final Object? error;

  /// Canal SSE abierto y recibiendo.
  final bool live;

  /// El marcador mostrado es la copia guardada en el teléfono.
  final bool fromCache;

  MatchScreenState copyWith({MatchView? match, Object? error, bool clearError = false, bool? live, bool? fromCache}) =>
      MatchScreenState(
        match: match ?? this.match,
        error: clearError ? null : (error ?? this.error),
        live: live ?? this.live,
        fromCache: fromCache ?? this.fromCache,
      );
}

/// Pantalla de partido: snapshot + SSE (RF-08, RF-09).
///
/// - [resume] abre el canal; [pause] lo cierra en el acto (segundo plano o pantalla tapada, RNF-07).
/// - Si el canal se corta, reintenta con espera creciente de 1 s a 30 s.
/// - Cada dato recibido se guarda: sin red se ve el último marcador (RNF-06).
final matchControllerProvider =
    NotifierProvider.autoDispose.family<MatchController, MatchScreenState, String>(MatchController.new);

class MatchController extends Notifier<MatchScreenState> {
  MatchController(this.matchId);

  final String matchId;

  static const maxBackoff = Duration(seconds: 30);

  StreamSubscription<SseEvent>? _subscription;
  Timer? _retry;
  bool _active = false;
  int _attempt = 0;

  String get _cacheKey => 'match:$matchId';

  @override
  MatchScreenState build() {
    ref.onDispose(_close);
    unawaited(_loadCached());
    return const MatchScreenState();
  }

  bool get isActive => _active;

  /// Espera antes del reintento [attempt] (0, 1, 2…): 1 s, 2 s, 4 s… hasta 30 s.
  static Duration backoff(int attempt) {
    final seconds = 1 << attempt.clamp(0, 5);
    return Duration(seconds: seconds) > maxBackoff ? maxBackoff : Duration(seconds: seconds);
  }

  void resume() {
    if (_active) return;
    _active = true;
    _connect();
  }

  /// Cierra el canal. El cambio de estado se aplaza: puede llamarse durante la construcción
  /// de la pantalla (p. ej. desde `didChangeDependencies`).
  void pause() {
    stop();
    Future.microtask(() {
      if (ref.mounted && state.live) state = state.copyWith(live: false);
    });
  }

  /// Cierra el canal sin tocar el estado (al desmontar la pantalla).
  void stop() {
    _active = false;
    _close();
  }

  void _close() {
    _retry?.cancel();
    _retry = null;
    final sub = _subscription;
    _subscription = null;
    unawaited(sub?.cancel());
  }

  Future<void> _loadCached() async {
    final entry = await ref.read(cacheStoreProvider).read(_cacheKey);
    if (entry == null || !ref.mounted || state.match != null) return;
    try {
      final match = MatchView.fromJson(asJson(jsonDecode(entry.json)));
      state = state.copyWith(match: match, fromCache: true);
    } on Object {
      // Copia ilegible: se espera a la red.
    }
  }

  void _connect() {
    _close();
    if (!_active) return;
    _subscription = ref.read(apiClientProvider).stream('/matches/$matchId/stream').listen(
          _onEvent,
          onError: (Object e) => _onDisconnect(e),
          onDone: () => _onDisconnect(null),
          cancelOnError: true,
        );
  }

  void _onEvent(SseEvent event) {
    if (!ref.mounted) return;
    if (event.event != 'snapshot' && event.event != 'score') return;
    try {
      final json = asJson(jsonDecode(event.data));
      final match = MatchView.fromJson(json);
      _attempt = 0;
      state = MatchScreenState(match: match, live: true);
      unawaited(ref.read(cacheStoreProvider).write(_cacheKey, event.data, ref.read(clockProvider)()));
    } on Object catch (e) {
      state = state.copyWith(error: e);
    }
  }

  Future<void> _onDisconnect(Object? error) async {
    _subscription = null;
    if (!ref.mounted) return;
    state = state.copyWith(live: false, error: error);
    if (state.match == null || state.fromCache) await _fetchSnapshot();
    if (!_active || !ref.mounted) return;
    final wait = backoff(_attempt++);
    _retry = Timer(wait, _connect);
  }

  /// Si el canal no se abre (p. ej. `TOO_MANY_STREAMS`), el marcador se pide por REST.
  Future<void> _fetchSnapshot() async {
    try {
      final json = await ref.read(apiClientProvider).getJson('/matches/$matchId');
      if (!ref.mounted) return;
      state = state.copyWith(match: MatchView.fromJson(json), fromCache: false);
      unawaited(ref.read(cacheStoreProvider).write(_cacheKey, jsonEncode(json), ref.read(clockProvider)()));
    } on ApiException catch (e) {
      if (ref.mounted) state = state.copyWith(error: e);
    }
  }

  /// RF-11: el editor de uno de los dos equipos carga o corrige el marcador.
  Future<void> saveScore({
    required MatchStatus status,
    required int? score1,
    required int? score2,
    int? minute,
    String? period,
  }) async {
    final json = asJson(
      await ref.read(apiClientProvider).put(
        '/matches/$matchId/score',
        body: {
          'status': status.wire,
          'score1': score1,
          'score2': score2,
          'minute': minute,
          'period': (period?.trim().isEmpty ?? true) ? null : period!.trim(),
        },
      ),
    );
    if (ref.mounted) state = state.copyWith(match: MatchView.fromJson(json), fromCache: false, clearError: true);
  }

  /// Suelta la corrección manual: vuelve el dato del proveedor.
  Future<void> releaseOverride() async {
    final json = asJson(await ref.read(apiClientProvider).delete('/matches/$matchId/override'));
    if (ref.mounted) state = state.copyWith(match: MatchView.fromJson(json), fromCache: false, clearError: true);
  }
}
