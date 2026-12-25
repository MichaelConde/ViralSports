import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_exception.dart';
import '../../core/json.dart';
import '../../core/providers.dart';
import 'user.dart';

/// Usuario restaurado del almacén cifrado al arrancar (lo pone `main.dart`).
final initialUserProvider = Provider<AppUser?>((ref) => null);

/// Sesión actual: `null` = visitante (puede leer todo, RF-19).
final sessionProvider = NotifierProvider<SessionController, AppUser?>(SessionController.new);

class SessionController extends Notifier<AppUser?> {
  @override
  AppUser? build() {
    final tokens = ref.watch(tokenHolderProvider);
    final sub = tokens.onExpired.listen((_) => state = null);
    ref.onDispose(sub.cancel);
    return ref.watch(initialUserProvider);
  }

  Future<void> login({required String email, required String password}) async {
    final json = asJson(
      await ref.read(apiClientProvider).post('/auth/login', body: {'email': email.trim(), 'password': password}),
    );
    await _start(json);
  }

  Future<void> register({
    required String email,
    required String password,
    required String displayName,
  }) async {
    final json = asJson(
      await ref.read(apiClientProvider).post(
        '/auth/register',
        body: {'email': email.trim(), 'password': password, 'displayName': displayName.trim()},
      ),
    );
    await _start(json);
  }

  Future<void> _start(Json json) async {
    final user = AppUser.fromJson(json.obj('user'));
    await ref.read(tokenHolderProvider).save(json.str('token'), jsonEncode(user.toJson()));
    state = user;
  }

  /// Vuelve a pedir `/me` (roles de editor al día). Sin red se queda con lo guardado.
  Future<void> refresh() async {
    if (state == null) return;
    try {
      final user = AppUser.fromJson(await ref.read(apiClientProvider).getJson('/me'));
      await ref.read(tokenHolderProvider).saveUser(jsonEncode(user.toJson()));
      if (ref.mounted) state = user;
    } on ApiException {
      // UNAUTHENTICATED ya cerró la sesión por TokenHolder; lo demás se ignora.
    }
  }

  Future<void> logout() async {
    try {
      await ref.read(apiClientProvider).post('/auth/logout');
    } on ApiException {
      // Aunque el servidor no responda, la sesión local se cierra.
    }
    await ref.read(tokenHolderProvider).clear();
    state = null;
  }

  Future<void> updateDisplayName(String name) async {
    final user = AppUser.fromJson(
      asJson(await ref.read(apiClientProvider).patch('/me', body: {'displayName': name.trim()})),
    );
    await ref.read(tokenHolderProvider).saveUser(jsonEncode(user.toJson()));
    state = user;
  }

  /// RF-18: borra (anonimiza) la cuenta. Pide la contraseña.
  Future<void> deleteAccount(String password) async {
    await ref.read(apiClientProvider).delete('/me', body: {'password': password});
    await ref.read(tokenHolderProvider).clear();
    state = null;
  }

  Future<void> requestPasswordReset(String email) =>
      ref.read(apiClientProvider).post('/auth/password/forgot', body: {'email': email.trim()});

  Future<void> resetPassword({required String code, required String newPassword}) => ref
      .read(apiClientProvider)
      .post('/auth/password/reset', body: {'token': code.trim(), 'newPassword': newPassword});
}

/// Restaura token y usuario guardados. Se llama una vez antes de `runApp`.
Future<AppUser?> restoreSession(Future<({String? token, String? userJson})> Function() restore) async {
  final saved = await restore();
  if (saved.token == null || saved.userJson == null) return null;
  try {
    return AppUser.fromJson(asJson(jsonDecode(saved.userJson!)));
  } on Object {
    return null;
  }
}
