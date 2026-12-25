import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:viralsports/core/api/api_exception.dart';
import 'package:viralsports/core/api/sse.dart';

void main() {
  group('SseParser', () {
    test('un evento completo con nombre y datos', () {
      final events = SseParser().add('event: score\ndata: {"a":1}\n\n');
      expect(events, hasLength(1));
      expect(events.single.event, 'score');
      expect(events.single.data, '{"a":1}');
    });

    test('sin "event:" el evento se llama "message"', () {
      expect(SseParser().add('data: hola\n\n').single.event, 'message');
    });

    test('trozos partidos en cualquier punto, incluso a mitad de campo', () {
      final parser = SseParser();
      const full = 'event: snapshot\ndata: {"id":"m1","score1":2}\n\n';
      final out = <SseEvent>[];
      for (var i = 0; i < full.length; i++) {
        out.addAll(parser.add(full[i]));
      }
      expect(out, hasLength(1));
      expect(out.single.event, 'snapshot');
      expect(out.single.data, '{"id":"m1","score1":2}');
    });

    test('nada se emite hasta la línea en blanco', () {
      final parser = SseParser();
      expect(parser.add('event: score\ndata: x\n'), isEmpty);
      expect(parser.add('\n'), hasLength(1));
    });

    test('finales de línea CRLF y CR solos', () {
      final crlf = SseParser().add('event: a\r\ndata: 1\r\n\r\n');
      expect(crlf.single.event, 'a');
      expect(crlf.single.data, '1');

      final cr = SseParser().add('event: b\rdata: 2\r\r');
      expect(cr.single.event, 'b');
      expect(cr.single.data, '2');
    });

    test('CRLF partido entre dos trozos no crea una línea vacía de más', () {
      final parser = SseParser();
      expect(parser.add('data: x\r'), isEmpty);
      // El \n que completa el CRLF no debe despachar el evento.
      expect(parser.add('\n'), isEmpty);
      expect(parser.add('\r\n').single.data, 'x');
    });

    test('data en varias líneas se une con saltos de línea', () {
      final e = SseParser().add('data: uno\ndata: dos\ndata:tres\n\n').single;
      expect(e.data, 'uno\ndos\ntres');
    });

    test('los comentarios (latidos ": ping") se cuentan y no generan eventos', () {
      final parser = SseParser();
      expect(parser.add(': ping\n\n: ping\n\n'), isEmpty);
      expect(parser.comments, 2);
    });

    test('retry en milisegundos; un valor no numérico se ignora', () {
      final parser = SseParser();
      parser.add('retry: 3000\n\n');
      expect(parser.retry, const Duration(seconds: 3));
      parser.add('retry: 2s\n\n');
      expect(parser.retry, const Duration(seconds: 3));
      final e = parser.add('data: x\n\n').single;
      expect(e.retry, const Duration(seconds: 3));
    });

    test('id se recuerda entre eventos; con NUL se ignora', () {
      final parser = SseParser();
      expect(parser.add('id: 7\ndata: a\n\n').single.id, '7');
      expect(parser.add('data: b\n\n').single.id, '7');
      expect(parser.add('id: 8\u0000\ndata: c\n\n').single.id, '7');
    });

    test('un evento sin data no se despacha y su nombre no contamina el siguiente', () {
      final parser = SseParser();
      expect(parser.add('event: score\n\n'), isEmpty);
      expect(parser.add('data: x\n\n').single.event, 'message');
    });

    test('campos desconocidos se ignoran y solo se quita un espacio tras los dos puntos', () {
      final e = SseParser().add('foo: bar\ndata:  dos espacios\n\n').single;
      expect(e.data, ' dos espacios');
    });

    test('varios eventos en un mismo trozo', () {
      final out = SseParser().add('event: snapshot\ndata: 1\n\nevent: score\ndata: 2\n\n');
      expect(out.map((e) => e.event), ['snapshot', 'score']);
    });
  });

  group('openSse', () {
    test('entrega los eventos y al cancelar cierra el cliente HTTP en el acto (RNF-07)', () async {
      final body = StreamController<List<int>>();
      var closed = false;
      late http.BaseRequest seen;
      final client = _ClosingClient(
        MockClient.streaming((req, _) async {
          seen = req;
          return http.StreamedResponse(body.stream, 200);
        }),
        onClose: () => closed = true,
      );

      final events = <SseEvent>[];
      final sub = openSse(
        newClient: () => client,
        uri: Uri.parse('http://api.test/v1/matches/m1/stream'),
        headers: {'Authorization': 'Bearer t'},
      ).listen(events.add);

      await pumpEventQueue();
      expect(seen.headers['Accept'], 'text/event-stream');
      expect(seen.headers['Authorization'], 'Bearer t');

      body.add(utf8.encode('event: snapshot\ndata: {"x":1}\n'));
      body.add(utf8.encode('\n'));
      await pumpEventQueue();
      expect(events.single.event, 'snapshot');

      await sub.cancel();
      expect(closed, isTrue);
      expect(body.hasListener, isFalse);
    });

    test('un estado distinto de 200 llega como ApiException con el código del servidor', () async {
      final stream = openSse(
        newClient: () => MockClient.streaming(
          (_, _) async => http.StreamedResponse(
            Stream.value(utf8.encode('{"error":{"code":"TOO_MANY_STREAMS","message":"x"}}')),
            429,
          ),
        ),
        uri: Uri.parse('http://api.test/v1/matches/m1/stream'),
      );
      await expectLater(
        stream,
        emitsError(isA<ApiException>().having((e) => e.code, 'code', 'TOO_MANY_STREAMS')),
      );
    });

    test('un fallo de red llega como NETWORK', () async {
      final stream = openSse(
        newClient: () => MockClient.streaming((_, _) async => throw http.ClientException('sin red')),
        uri: Uri.parse('http://api.test/v1/matches/m1/stream'),
      );
      await expectLater(stream, emitsError(isA<ApiException>().having((e) => e.code, 'code', ApiException.network)));
    });

    test('si el servidor cierra, el stream termina', () async {
      final body = StreamController<List<int>>();
      final stream = openSse(
        newClient: () => MockClient.streaming((_, _) async => http.StreamedResponse(body.stream, 200)),
        uri: Uri.parse('http://api.test/v1/matches/m1/stream'),
      );
      final done = expectLater(stream, emitsInOrder([isA<SseEvent>(), emitsDone]));
      await pumpEventQueue();
      body.add(utf8.encode('data: 1\n\n'));
      await body.close();
      await done;
    });
  });
}

/// Cliente que avisa cuando lo cierran.
class _ClosingClient extends http.BaseClient {
  _ClosingClient(this._inner, {required this.onClose});

  final http.Client _inner;
  final void Function() onClose;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) => _inner.send(request);

  @override
  void close() {
    onClose();
    _inner.close();
  }
}
