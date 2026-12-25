import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:viralsports/core/api/api_client.dart';
import 'package:viralsports/core/api/api_exception.dart';
import 'package:viralsports/core/api/decode.dart';
import 'package:viralsports/core/api/sse.dart';
import 'package:viralsports/core/api/token_holder.dart';
import 'package:viralsports/core/errors/error_text.dart';

import '../helpers.dart';

TypeMatcher<ApiException> _code(String code) => isA<ApiException>().having((e) => e.code, 'code', code);

void main() {
  group('decodeResponse', () {
    test('2xx devuelve el JSON; 204 o cuerpo vacío devuelven null', () {
      expect(decodeResponse(jsonResponse({'ok': true})), {'ok': true});
      expect(decodeResponse(http.Response('', 204)), isNull);
      expect(decodeResponse(http.Response('', 200)), isNull);
    });

    test('2xx con cuerpo que no es JSON es BAD_RESPONSE', () {
      expect(() => decodeResponse(http.Response('<html>', 200)), throwsA(_code(ApiException.badResponse)));
    });

    test('el código estable del servidor gana al estado HTTP', () {
      expect(
        () => decodeResponse(errorResponse(409, 'EMAIL_TAKEN')),
        throwsA(_code('EMAIL_TAKEN').having((e) => e.status, 'status', 409)),
      );
      expect(() => decodeResponse(errorResponse(422, 'NOT_ACTIVATABLE')), throwsA(_code('NOT_ACTIVATABLE')));
    });

    test('details del error se conservan', () {
      final response = jsonResponse({
        'error': {
          'code': 'VALIDATION_FAILED',
          'message': 'x',
          'details': {'field': 'title'},
        },
      }, status: 400);
      expect(
        () => decodeResponse(response),
        throwsA(_code('VALIDATION_FAILED').having((e) => e.details, 'details', {'field': 'title'})),
      );
    });

    test('sin cuerpo JSON (HTML de un proxy) se decide por el estado', () {
      expect(() => decodeResponse(http.Response('<html>', 401)), throwsA(_code('UNAUTHENTICATED')));
      expect(() => decodeResponse(http.Response('<html>', 403)), throwsA(_code('FORBIDDEN')));
      expect(() => decodeResponse(http.Response('', 404)), throwsA(_code('NOT_FOUND')));
      expect(() => decodeResponse(http.Response('', 413)), throwsA(_code('PAYLOAD_TOO_LARGE')));
      expect(() => decodeResponse(http.Response('', 429)), throwsA(_code('RATE_LIMITED')));
      expect(() => decodeResponse(http.Response('', 502)), throwsA(_code('INTERNAL')));
      expect(() => decodeResponse(http.Response('', 418)), throwsA(_code(ApiException.badResponse)));
    });

    test('Retry-After del 429 llega como Duration y se traduce con los segundos', () {
      try {
        decodeResponse(errorResponse(429, 'POST_TOO_SOON', headers: {'retry-after': '7'}));
        fail('debía lanzar');
      } on ApiException catch (e) {
        expect(e.retryAfter, const Duration(seconds: 7));
      }
      final limited = ApiException(code: 'RATE_LIMITED', retryAfter: const Duration(seconds: 30));
      expect(errorText(es, limited), 'Demasiadas peticiones. Inténtalo en 30 s.');
      expect(errorText(es, const ApiException(code: 'RATE_LIMITED')), 'Demasiadas peticiones. Espera un momento.');
    });

    test('solo UNAUTHENTICATED avisa de sesión caducada; INVALID_CREDENTIALS no', () {
      var calls = 0;
      void onUnauth() => calls++;
      expect(
        () => decodeResponse(errorResponse(401, 'INVALID_CREDENTIALS'), onUnauthenticated: onUnauth),
        throwsA(_code('INVALID_CREDENTIALS')),
      );
      expect(calls, 0);
      expect(
        () => decodeResponse(errorResponse(401, 'UNAUTHENTICATED'), onUnauthenticated: onUnauth),
        throwsA(_code('UNAUTHENTICATED')),
      );
      expect(calls, 1);
    });
  });

  group('errorText: todo código conocido tiene texto propio en español', () {
    const codes = [
      'NETWORK', 'TIMEOUT', 'VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'FORBIDDEN_TEAM', //
      'NOT_FOUND', 'CONFLICT', 'EMAIL_TAKEN', 'DISPLAY_NAME_TAKEN', 'INVALID_CREDENTIALS',
      'INVALID_RESET_TOKEN', 'EDIT_WINDOW_EXPIRED', 'POST_TOO_SOON', 'POST_HOURLY_LIMIT', 'RATE_LIMITED',
      'PAYLOAD_TOO_LARGE', 'UNSUPPORTED_MEDIA', 'TOO_MANY_STREAMS', 'NOT_ACTIVATABLE', 'INTERNAL',
    ];
    for (final code in codes) {
      test(code, () {
        final text = errorText(es, ApiException(code: code));
        expect(text, isNot(es.errorUnknown));
        expect(text, isNot(contains('mensaje técnico')));
      });
    }

    test('lo desconocido y lo que no es de la API dan el texto genérico', () {
      expect(errorText(es, const ApiException(code: 'X')), es.errorUnknown);
      expect(errorText(es, StateError('x')), es.errorUnknown);
    });
  });

  group('ApiClient', () {
    late TokenHolder tokens;

    setUp(() async {
      tokens = TokenHolder(MemorySecureStore({TokenHolder.tokenKey: 'tok-1', TokenHolder.userKey: '{}'}));
      await tokens.restore();
    });

    ApiClient client(MockClientHandler handler, {Duration? timeout}) => ApiClient(
      config: testConfig(),
      client: MockClient(handler),
      tokens: tokens,
      readTimeout: timeout ?? const Duration(seconds: 10),
    );

    test('manda el token, JSON en UTF-8 y el prefijo /v1', () async {
      late http.Request seen;
      final api = client((req) async {
        seen = req;
        return jsonResponse({'id': 'x'}, status: 201);
      });
      await api.post('/forum/threads/th/posts', body: {'body': '¡Vamos Ribera!'});
      expect(seen.url.toString(), 'http://api.test/v1/forum/threads/th/posts');
      expect(seen.headers['Authorization'], 'Bearer tok-1');
      expect(seen.headers['Content-Type'], startsWith('application/json'));
      expect(jsonDecode(utf8.decode(seen.bodyBytes)), {'body': '¡Vamos Ribera!'});
    });

    test('sin sesión no manda Authorization', () async {
      await tokens.clear();
      late http.Request seen;
      final api = client((req) async {
        seen = req;
        return jsonResponse({'items': <Object>[]});
      });
      await api.get('/sports');
      expect(seen.headers.containsKey('Authorization'), isFalse);
    });

    test('401 UNAUTHENTICATED con token cierra la sesión y avisa una vez', () async {
      final expired = <void>[];
      final sub = tokens.onExpired.listen(expired.add);
      final seen = <http.Request>[];
      final api = client((req) async {
        seen.add(req);
        return errorResponse(401, 'UNAUTHENTICATED');
      });

      // Ruta que exige sesión: el reintento sin token también es 401 y ese error es el que llega.
      await expectLater(api.get('/me'), throwsA(_code('UNAUTHENTICATED')));
      await pumpEventQueue();
      expect(tokens.token, isNull);
      expect(expired, hasLength(1));
      expect(seen, hasLength(2), reason: 'un solo reintento');
      expect(seen.last.headers.containsKey('Authorization'), isFalse);
      await sub.cancel();
    });

    test('lectura pública con un token que el servidor ya no acepta: cierra la sesión y se repite sin token', () async {
      // Sesión caducada (SESSION_TTL_DAYS) o base nueva: el servidor responde 401 aunque la ruta sea pública.
      // Antes, Inicio enseñaba la copia guardada con «Sin conexión» hasta refrescar a mano.
      final expired = <void>[];
      final sub = tokens.onExpired.listen(expired.add);
      final seen = <http.Request>[];
      final api = client((req) async {
        seen.add(req);
        return req.headers.containsKey('Authorization')
            ? errorResponse(401, 'UNAUTHENTICATED')
            : jsonResponse({'items': <Object>[]});
      });

      expect(await api.get('/sports'), {'items': <Object>[]});
      await pumpEventQueue();
      expect(tokens.token, isNull);
      expect(expired, hasLength(1));
      expect(seen.map((r) => r.headers['Authorization']), ['Bearer tok-1', null]);
      await sub.cancel();
    });

    test('canal SSE con un token que el servidor ya no acepta: cierra la sesión y el siguiente va sin token', () async {
      final seen = <http.BaseRequest>[];
      final api = ApiClient(
        config: testConfig(),
        client: MockClient((_) async => jsonResponse({})),
        tokens: tokens,
        streamClientFactory: () => MockClient.streaming((req, _) async {
          seen.add(req);
          return req.headers.containsKey('Authorization')
              ? http.StreamedResponse(Stream.value(utf8.encode('{"error":{"code":"UNAUTHENTICATED"}}')), 401)
              : http.StreamedResponse(Stream.value(utf8.encode('data: 1\n\n')), 200);
        }),
      );

      // Sin esto, con un partido en directo ya en pantalla, cada reconexión repetía el token viejo («Reconectando…»).
      await expectLater(api.stream('/matches/m1/stream'), emitsError(_code('UNAUTHENTICATED')));
      expect(tokens.token, isNull);
      await expectLater(api.stream('/matches/m1/stream'), emits(isA<SseEvent>()));
      expect(seen.last.headers.containsKey('Authorization'), isFalse);
    });

    test('401 INVALID_CREDENTIALS (p. ej. al borrar la cuenta) NO cierra la sesión', () async {
      final api = client((_) async => errorResponse(401, 'INVALID_CREDENTIALS'));
      await expectLater(api.delete('/me', body: {'password': 'mal'}), throwsA(_code('INVALID_CREDENTIALS')));
      expect(tokens.token, 'tok-1');
    });

    test('un token viejo rechazado no cierra una sesión nueva', () {
      tokens.expire('tok-viejo');
      expect(tokens.token, 'tok-1');
    });

    test('sin red: NETWORK', () async {
      final api = client((_) async => throw http.ClientException('Connection refused'));
      await expectLater(api.get('/home'), throwsA(_code(ApiException.network)));
    });

    test('el servidor no contesta a tiempo: TIMEOUT', () async {
      final never = Completer<http.Response>();
      final api = client((_) => never.future, timeout: const Duration(milliseconds: 50));
      await expectLater(api.get('/home'), throwsA(_code(ApiException.timeout)));
    });

    test('getJson exige un objeto', () async {
      final api = client((_) async => jsonResponse([1, 2]));
      await expectLater(api.getJson('/home'), throwsA(isA<Exception>()));
    });
  });
}
