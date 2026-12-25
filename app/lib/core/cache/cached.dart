import 'dart:async';
import 'dart:convert';

import '../api/api_exception.dart';
import 'cache_store.dart';

/// Dato con su procedencia. La pantalla no sabe si vino de red o del teléfono; solo enseña el
/// aviso "Sin conexión · datos de hace X" cuando [isOfflineCopy] es cierto.
class Cached<T> {
  const Cached({
    required this.data,
    required this.savedAt,
    required this.fromCache,
    this.networkError,
  });

  final T data;
  final DateTime savedAt;
  final bool fromCache;

  /// Error de la petición de red cuando se está mostrando la copia guardada.
  final Object? networkError;

  bool get isOfflineCopy => fromCache && networkError != null;
}

/// Primero la copia guardada (si la hay) y después la respuesta de red, que se guarda.
///
/// - Si la red falla y había copia, se emite la copia con [Cached.networkError] (RNF-06).
/// - Si la red falla y no había copia, el stream termina con el error.
/// - Una copia que ya no se puede decodificar (cambió el contrato) se ignora.
Stream<Cached<T>> cacheThenNetwork<T>({
  required CacheStore store,
  required String key,
  required Future<Object?> Function() fetch,
  required T Function(Object? json) decode,
  DateTime Function() now = DateTime.now,
}) async* {
  Cached<T>? cached;
  try {
    final entry = await store.read(key);
    if (entry != null) {
      cached = Cached(data: decode(jsonDecode(entry.json)), savedAt: entry.savedAt, fromCache: true);
    }
  } on Object {
    cached = null;
  }
  if (cached != null) yield cached;

  final Object? json;
  try {
    json = await fetch();
  } on Object catch (e) {
    if (cached == null) rethrow;
    // Sin red: se queda la copia. Otros errores (404, 500…) también se avisan con la copia.
    yield Cached(data: cached.data, savedAt: cached.savedAt, fromCache: true, networkError: e);
    return;
  }
  final data = decode(json);
  final savedAt = now();
  try {
    await store.write(key, jsonEncode(json), savedAt);
  } on Object {
    // Guardar la copia es opcional: un fallo del disco no debe romper la pantalla.
  }
  yield Cached(data: data, savedAt: savedAt, fromCache: false);
}

/// Cierto si el error es de conectividad (no hay que culpar al usuario ni al servidor).
bool isConnectivityError(Object? error) => error is ApiException && error.isConnectivity;
