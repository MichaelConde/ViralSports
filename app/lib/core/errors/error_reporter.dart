import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../config.dart';

/// Registra los errores de la app en nuestra API (`POST /v1/telemetry/errors`, RNF-14).
///
/// No usa servicios de terceros. Tiene tope por sesión y descarta repetidos para no inundar
/// el servidor si un error se repite en cada fotograma.
class ErrorReporter {
  ErrorReporter({
    required this.config,
    http.Client? client,
    this.maxPerSession = 20,
    TargetPlatform? platform,
  })  : _client = client ?? http.Client(),
        _platform = platform ?? defaultTargetPlatform;

  final AppConfig config;
  final int maxPerSession;
  final http.Client _client;
  final TargetPlatform _platform;
  final _seen = <String>{};
  int _sent = 0;

  int get sentCount => _sent;

  /// Engancha los manejadores globales de Flutter y de la plataforma.
  void install() {
    final previous = FlutterError.onError;
    FlutterError.onError = (details) {
      previous?.call(details);
      unawaited(report(details.exception, details.stack));
    };
    PlatformDispatcher.instance.onError = (error, stack) {
      unawaited(report(error, stack));
      return true;
    };
  }

  Future<void> report(Object error, StackTrace? stack) async {
    final message = _truncate(error.toString(), 2000);
    if (_sent >= maxPerSession || !_seen.add(message)) return;
    _sent++;
    final body = {
      'platform': switch (_platform) {
        TargetPlatform.android => 'android',
        TargetPlatform.iOS => 'ios',
        _ => 'other',
      },
      'appVersion': config.appVersion,
      'message': message,
      if (stack != null) 'stack': _truncate(stack.toString(), 20000),
    };
    try {
      await _client
          .post(
            config.api('/telemetry/errors'),
            headers: {'Content-Type': 'application/json; charset=utf-8'},
            body: jsonEncode(body),
          )
          .timeout(const Duration(seconds: 10));
    } on Object {
      // Si no se puede avisar, no se hace nada más: informar nunca debe provocar otro error.
    }
  }

  static String _truncate(String s, int max) => s.length <= max ? s : s.substring(0, max);
}
