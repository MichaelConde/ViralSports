import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'api_exception.dart';
import 'decode.dart';

/// Un evento de Server-Sent Events ya completo.
class SseEvent {
  const SseEvent({required this.event, required this.data, this.id, this.retry});

  final String event;
  final String data;
  final String? id;

  /// Último `retry:` recibido del servidor (el backend manda 3000 ms al conectar).
  final Duration? retry;

  @override
  String toString() => 'SseEvent($event, ${data.length} bytes)';
}

/// Parser incremental de `text/event-stream` según la especificación de HTML:
/// trozos partidos en cualquier punto, finales de línea LF, CRLF o CR, comentarios (`: ping`),
/// `data:` en varias líneas, `id:` y `retry:`.
class SseParser {
  final _line = StringBuffer();
  final _data = StringBuffer();
  String _event = '';
  bool _hasData = false;
  bool _pendingCr = false;

  String? lastEventId;
  Duration? retry;

  /// Número de comentarios recibidos (latidos del servidor).
  int comments = 0;

  /// Añade un trozo recibido y devuelve los eventos que quedan completos.
  List<SseEvent> add(String chunk) {
    final events = <SseEvent>[];
    for (var i = 0; i < chunk.length; i++) {
      final c = chunk[i];
      if (_pendingCr) {
        _pendingCr = false;
        if (c == '\n') continue; // CRLF ya contado en el CR.
      }
      if (c == '\r') {
        _pendingCr = true;
        _endLine(events);
      } else if (c == '\n') {
        _endLine(events);
      } else {
        _line.write(c);
      }
    }
    return events;
  }

  void _endLine(List<SseEvent> out) {
    final line = _line.toString();
    _line.clear();
    if (line.isEmpty) {
      _dispatch(out);
      return;
    }
    if (line.startsWith(':')) {
      comments++;
      return;
    }
    final colon = line.indexOf(':');
    final field = colon < 0 ? line : line.substring(0, colon);
    var value = colon < 0 ? '' : line.substring(colon + 1);
    if (value.startsWith(' ')) value = value.substring(1);
    switch (field) {
      case 'event':
        _event = value;
      case 'data':
        if (_hasData) _data.write('\n');
        _data.write(value);
        _hasData = true;
      case 'id':
        if (!value.contains('\u0000')) lastEventId = value;
      case 'retry':
        final ms = int.tryParse(value);
        if (ms != null && RegExp(r'^\d+$').hasMatch(value)) retry = Duration(milliseconds: ms);
    }
    // Cualquier otro campo se ignora.
  }

  void _dispatch(List<SseEvent> out) {
    if (_hasData) {
      out.add(
        SseEvent(event: _event.isEmpty ? 'message' : _event, data: _data.toString(), id: lastEventId, retry: retry),
      );
    }
    _data.clear();
    _hasData = false;
    _event = '';
  }
}

/// Abre un canal SSE con un cliente HTTP propio.
///
/// Al cancelar la suscripción se cierra ese cliente en el acto: el servidor ve la desconexión y
/// no queda ninguna conexión abierta fuera de la pantalla de partido (RNF-07).
/// Un estado distinto de 200 llega como [ApiException] (p. ej. `TOO_MANY_STREAMS`); con `UNAUTHENTICATED` se
/// llama antes a [onUnauthenticated], como en [decodeResponse].
Stream<SseEvent> openSse({
  required http.Client Function() newClient,
  required Uri uri,
  Map<String, String> headers = const {},
  Duration connectTimeout = const Duration(seconds: 10),
  void Function()? onUnauthenticated,
}) {
  http.Client? client;
  StreamSubscription<String>? subscription;
  var closed = false;
  late final StreamController<SseEvent> controller;

  /// Al cancelar la app: suelta el cuerpo de la respuesta y cierra el cliente.
  Future<void> shutdown() async {
    if (closed) return;
    closed = true;
    final sub = subscription;
    subscription = null;
    await sub?.cancel();
    client?.close();
  }

  /// El canal ya terminó (fin o error): se libera sin esperar a una suscripción acabada.
  void release() {
    if (closed) return;
    closed = true;
    final sub = subscription;
    subscription = null;
    unawaited(sub?.cancel());
    client?.close();
  }

  Future<void> fail(Object error) async {
    if (!closed) controller.addError(error);
    release();
    await controller.close();
  }

  Future<void> connect() async {
    final c = newClient();
    client = c;
    final request = http.Request('GET', uri)
      ..headers.addAll(headers)
      ..headers['Accept'] = 'text/event-stream'
      ..headers['Cache-Control'] = 'no-cache';
    final http.StreamedResponse response;
    try {
      response = await c.send(request).timeout(connectTimeout);
    } on TimeoutException {
      return fail(const ApiException(code: ApiException.timeout));
    } on http.ClientException catch (e) {
      if (closed) return;
      return fail(ApiException(code: ApiException.network, message: e.message));
    }
    if (closed) return;
    if (response.statusCode != 200) {
      Object error = ApiException(code: ApiException.badResponse, status: response.statusCode);
      try {
        decodeResponse(await http.Response.fromStream(response), onUnauthenticated: onUnauthenticated);
      } on ApiException catch (e) {
        error = e;
      }
      return fail(error);
    }
    final parser = SseParser();
    subscription = response.stream
        .transform(utf8.decoder)
        .listen(
          (chunk) {
            for (final event in parser.add(chunk)) {
              if (!closed) controller.add(event);
            }
          },
          onError: (Object e) => fail(ApiException(code: ApiException.network, message: '$e')),
          onDone: () {
            release();
            unawaited(controller.close());
          },
          cancelOnError: true,
        );
  }

  controller = StreamController<SseEvent>(onListen: () => unawaited(connect()), onCancel: shutdown);
  return controller.stream;
}
