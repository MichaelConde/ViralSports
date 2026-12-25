import 'dart:async';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Almacén cifrado del sistema (Keychain / Keystore). En pruebas se usa [MemorySecureStore].
abstract interface class SecureStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

class FlutterSecureStore implements SecureStore {
  const FlutterSecureStore([this._storage = const FlutterSecureStorage()]);

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) => _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

class MemorySecureStore implements SecureStore {
  MemorySecureStore([Map<String, String>? initial]) : values = {...?initial};

  final Map<String, String> values;

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async => values[key] = value;

  @override
  Future<void> delete(String key) async => values.remove(key);
}

/// Guarda el token opaco de la sesión.
///
/// Rompe el ciclo sesión ↔ API: el [ApiClient] solo lee el token y avisa con [expire] cuando el
/// servidor responde `UNAUTHENTICATED`; la sesión escucha [onExpired] y se cierra sola.
class TokenHolder {
  TokenHolder(this._store);

  static const tokenKey = 'session.token';
  static const userKey = 'session.user';

  final SecureStore _store;
  final _expired = StreamController<void>.broadcast();
  String? _token;

  String? get token => _token;

  Stream<void> get onExpired => _expired.stream;

  /// Devuelve el token y el usuario guardados (JSON), si los hay.
  Future<({String? token, String? userJson})> restore() async {
    _token = await _store.read(tokenKey);
    final user = _token == null ? null : await _store.read(userKey);
    return (token: _token, userJson: user);
  }

  Future<void> save(String token, String userJson) async {
    _token = token;
    await _store.write(tokenKey, token);
    await _store.write(userKey, userJson);
  }

  Future<void> saveUser(String userJson) => _store.write(userKey, userJson);

  Future<void> clear() async {
    _token = null;
    await _store.delete(tokenKey);
    await _store.delete(userKey);
  }

  /// El servidor rechazó [rejected]. Si sigue siendo el token actual, la sesión caduca.
  void expire(String rejected) {
    if (_token != rejected) return;
    _token = null;
    unawaited(_store.delete(tokenKey));
    unawaited(_store.delete(userKey));
    _expired.add(null);
  }

  Future<void> dispose() => _expired.close();
}
