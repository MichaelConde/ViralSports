import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app.dart';
import 'core/api/token_holder.dart';
import 'core/cache/app_database.dart';
import 'core/cache/cache_store.dart';
import 'core/config.dart';
import 'core/errors/error_reporter.dart';
import 'core/providers.dart';
import 'features/account/session_controller.dart';
import 'features/account/user.dart';

/// Arranque: `flutter run --dart-define=API_ORIGIN=http://10.0.2.2:3000`.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final config = AppConfig.fromEnvironment();
  final reporter = ErrorReporter(config: config)..install();

  final CacheStore cache = DriftCacheStore(AppDatabase.open());
  final tokens = TokenHolder(const FlutterSecureStore());

  AppUser? user;
  try {
    user = await restoreSession(tokens.restore);
    if (user == null && tokens.token != null) await tokens.clear();
  } on Object catch (e, s) {
    // Un almacén cifrado ilegible (p. ej. tras restaurar una copia) no impide leer como visitante.
    unawaited(reporter.report(e, s));
  }

  var followed = const <FollowedTeam>[];
  try {
    followed = await cache.followedTeams();
  } on Object catch (e, s) {
    unawaited(reporter.report(e, s));
  }

  runApp(
    ProviderScope(
      // Sin reintentos automáticos: el usuario ve el error en español y pulsa «Reintentar».
      retry: (_, _) => null,
      overrides: [
        configProvider.overrideWithValue(config),
        cacheStoreProvider.overrideWithValue(cache),
        tokenHolderProvider.overrideWithValue(tokens),
        initialUserProvider.overrideWithValue(user),
        initialFollowedProvider.overrideWithValue(followed),
      ],
      child: const ViralSportsApp(),
    ),
  );
}
