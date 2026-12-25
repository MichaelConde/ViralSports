import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:viralsports/core/api/api_exception.dart';
import 'package:viralsports/core/api/token_holder.dart';
import 'package:viralsports/core/providers.dart';
import 'package:viralsports/core/router.dart';
import 'package:viralsports/features/account/session_controller.dart';
import 'package:viralsports/features/account/ui/validators.dart';

import '../../helpers.dart';

void main() {
  group('sesión', () {
    late FakeApi api;
    late MemorySecureStore store;
    late TokenHolder tokens;

    ProviderContainer make() => ProviderContainer.test(
          retry: (_, _) => null,
          overrides: [
            configProvider.overrideWithValue(testConfig()),
            httpClientProvider.overrideWithValue(api.client),
            tokenHolderProvider.overrideWithValue(tokens),
          ],
        );

    setUp(() {
      api = FakeApi();
      store = MemorySecureStore();
      tokens = TokenHolder(store);
    });

    test('entrar guarda token y usuario en el almacén cifrado', () async {
      api.json('POST /auth/login', {'token': 'tok-nuevo', 'user': userJson()});
      final c = make();
      await c.read(sessionProvider.notifier).login(email: '  aficionada@viralsports.test ', password: 'x' * 10);

      expect(api.lastBody('POST /auth/login'), {'email': 'aficionada@viralsports.test', 'password': 'x' * 10});
      expect(c.read(sessionProvider)!.displayName, 'AficionadaRoja');
      expect(store.values[TokenHolder.tokenKey], 'tok-nuevo');
      expect(jsonDecode(store.values[TokenHolder.userKey]!), containsPair('displayName', 'AficionadaRoja'));
    });

    test('credenciales malas: error y sigue como visitante', () async {
      api.error('POST /auth/login', 401, 'INVALID_CREDENTIALS');
      final c = make();
      await expectLater(
        c.read(sessionProvider.notifier).login(email: 'a@b.test', password: 'mala-clave'),
        throwsA(isA<ApiException>().having((e) => e.code, 'code', 'INVALID_CREDENTIALS')),
      );
      expect(c.read(sessionProvider), isNull);
    });

    test('si el servidor rechaza el token, la sesión se cierra sola', () async {
      api.json('POST /auth/login', {'token': 'tok', 'user': userJson()});
      api.error('GET /me', 401, 'UNAUTHENTICATED');
      final c = make();
      await c.read(sessionProvider.notifier).login(email: 'a@b.test', password: 'x' * 10);
      await c.read(sessionProvider.notifier).refresh();
      await pumpEventQueue();
      expect(c.read(sessionProvider), isNull);
      expect(store.values, isEmpty);
    });

    test('borrar la cuenta con contraseña incorrecta no cierra la sesión', () async {
      api.json('POST /auth/login', {'token': 'tok', 'user': userJson()});
      api.error('DELETE /me', 401, 'INVALID_CREDENTIALS');
      final c = make();
      await c.read(sessionProvider.notifier).login(email: 'a@b.test', password: 'x' * 10);
      await expectLater(c.read(sessionProvider.notifier).deleteAccount('mala'), throwsA(isA<ApiException>()));
      expect(c.read(sessionProvider), isNotNull);
      expect(tokens.token, 'tok');
    });

    test('salir cierra la sesión local aunque el servidor no responda', () async {
      api.json('POST /auth/login', {'token': 'tok', 'user': userJson()});
      api.error('POST /auth/logout', 500, 'INTERNAL');
      final c = make();
      await c.read(sessionProvider.notifier).login(email: 'a@b.test', password: 'x' * 10);
      await c.read(sessionProvider.notifier).logout();
      expect(c.read(sessionProvider), isNull);
      expect(store.values, isEmpty);
    });

    test('restoreSession: sin token o con usuario ilegible arranca como visitante', () async {
      expect(await restoreSession(() async => (token: null, userJson: null)), isNull);
      expect(await restoreSession(() async => (token: 't', userJson: '{roto')), isNull);
      final user = await restoreSession(() async => (token: 't', userJson: jsonEncode(riberaEditor().toJson())));
      expect(user!.isEditorOf('t-ribera'), isTrue);
      expect(user.isEditorOf('t-halcones'), isFalse);
      expect(user.canModerate, isTrue);
    });
  });

  group('rutas que exigen sesión (RF-19: el resto se lee sin cuenta)', () {
    test('publicar, escribir noticia y moderar', () {
      expect(requiresSession('/equipo/t-ribera/foro/nuevo'), isTrue);
      expect(requiresSession('/editor/noticia'), isTrue);
      expect(requiresSession('/moderacion'), isTrue);
      expect(requiresSession('/equipo/t-ribera/foro'), isFalse);
      expect(requiresSession('/hilo/th-1'), isFalse);
      expect(requiresSession('/partido/m-1'), isFalse);
    });

    test('al visitante se le manda a entrar y luego vuelve donde estaba', () {
      final to = sessionRedirect(signedIn: false, location: Uri.parse('/editor/noticia?equipo=t-ribera'));
      expect(to, '/entrar?desde=${Uri.encodeComponent('/editor/noticia?equipo=t-ribera')}');
      expect(sessionRedirect(signedIn: true, location: Uri.parse('/editor/noticia')), isNull);
      expect(sessionRedirect(signedIn: false, location: Uri.parse('/equipo/x')), isNull);
    });
  });

  group('validaciones del formulario (coinciden con el servidor)', () {
    test('correo, contraseña de 10 y nombre visible de 3 a 30', () {
      expect(Validators.email(es, 'aficionada@viralsports.test'), isNull);
      expect(Validators.email(es, 'no-es-correo'), es.validationEmail);
      expect(Validators.newPassword(es, '123456789'), es.validationPassword);
      expect(Validators.newPassword(es, '1234567890'), isNull);
      expect(Validators.displayName(es, 'Yo'), es.validationLength(3, 30));
      expect(Validators.displayName(es, 'AficionadaRoja'), isNull);
      expect(Validators.displayName(es, '<script>'), es.errorValidationFailed);
    });

    test('el enlace a la nota original debe ser http(s) completo', () {
      expect(Validators.optionalUrl(es, ''), isNull);
      expect(Validators.optionalUrl(es, 'https://diario-ejemplo.test/nota'), isNull);
      expect(Validators.optionalUrl(es, 'diario-ejemplo.test/nota'), es.validationUrl);
      expect(Validators.optionalUrl(es, 'javascript:alert(1)'), es.validationUrl);
    });
  });
}
