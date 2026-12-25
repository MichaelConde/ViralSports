import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../config.dart';
import '../json.dart';
import 'api_exception.dart';
import 'decode.dart';
import 'sse.dart';
import 'token_holder.dart';

/// Único punto de salida de red de la app: solo habla con NUESTRA API.
///
/// - Lecturas con tope de 10 s y escrituras con 12 s (RNF-06: publicar avisa, no gira para siempre).
/// - Los errores llegan como [ApiException] con el código estable del servidor.
/// - Un `UNAUTHENTICATED` con token cierra la sesión a través de [TokenHolder] y la petición JSON se repite
///   una vez sin token (las lecturas públicas siguen funcionando con una sesión caducada).
class ApiClient {
  ApiClient({
    required this.config,
    required this._client,
    required this.tokens,
    http.Client Function()? streamClientFactory,
    this.readTimeout = const Duration(seconds: 10),
    this.writeTimeout = const Duration(seconds: 12),
  }) : _streamClientFactory = streamClientFactory ?? http.Client.new;

  final AppConfig config;
  final TokenHolder tokens;
  final Duration readTimeout;
  final Duration writeTimeout;
  final http.Client _client;
  final http.Client Function() _streamClientFactory;

  Future<Object?> get(String path, {Map<String, String>? query}) => _send('GET', path, query: query);

  Future<Json> getJson(String path, {Map<String, String>? query}) async => asJson(await get(path, query: query));

  Future<Object?> post(String path, {Object? body}) => _send('POST', path, body: body ?? const <String, Object?>{});

  Future<Object?> patch(String path, {required Object body}) => _send('PATCH', path, body: body);

  Future<Object?> put(String path, {required Object body}) => _send('PUT', path, body: body);

  Future<Object?> delete(String path, {Object? body}) => _send('DELETE', path, body: body);

  /// Sube una imagen de editor (`POST /uploads`, multipart). Devuelve la ruta `/media/...`.
  Future<String> uploadImage({required List<int> bytes, required String filename}) async {
    final request = http.MultipartRequest('POST', config.api('/uploads'))
      ..headers.addAll(_headers(tokens.token))
      ..files.add(http.MultipartFile.fromBytes('file', bytes, filename: filename));
    final json = asJson(await _execute(request, tokens.token, const Duration(seconds: 30)));
    return json.str('path');
  }

  /// Canal SSE de un partido. Cada suscripción abre su propio cliente HTTP y al cancelarla
  /// se cierra al instante (RNF-07: solo la pantalla de partido en primer plano lo mantiene).
  /// Un `UNAUTHENTICATED` al abrirlo cierra la sesión, así que la reconexión siguiente ya va sin token.
  Stream<SseEvent> stream(String path) {
    final token = tokens.token;
    return openSse(
      newClient: _streamClientFactory,
      uri: config.api(path),
      headers: _headers(token),
      onUnauthenticated: token == null ? null : () => tokens.expire(token),
    );
  }

  Map<String, String> _headers(String? token) => {
    'Accept': 'application/json',
    if (token != null) 'Authorization': 'Bearer $token',
  };

  Future<Object?> _send(String method, String path, {Map<String, String>? query, Object? body}) async {
    final timeout = method == 'GET' ? readTimeout : writeTimeout;
    final token = tokens.token;
    try {
      return await _execute(_jsonRequest(method, path, query, body, token), token, timeout);
    } on ApiException catch (e) {
      // El servidor ya no acepta el token (sesión caducada o cerrada en otro sitio). `_execute` ya cerró la
      // sesión; la petición se repite UNA vez con el token actual (ninguno). Un 401 no ha hecho nada en el
      // servidor, así que repetir es seguro. Si la ruta exige sesión, el segundo 401 es el error que llega;
      // si es pública (Inicio, fichas…), llega el dato en vez de una copia con «Sin conexión».
      if (token == null || e.code != 'UNAUTHENTICATED' || tokens.token == token) rethrow;
      final current = tokens.token;
      return _execute(_jsonRequest(method, path, query, body, current), current, timeout);
    }
  }

  http.Request _jsonRequest(String method, String path, Map<String, String>? query, Object? body, String? token) {
    final request = http.Request(method, config.api(path, query))..headers.addAll(_headers(token));
    if (body != null) {
      request.headers['Content-Type'] = 'application/json; charset=utf-8';
      request.bodyBytes = utf8.encode(jsonEncode(body));
    }
    return request;
  }

  Future<Object?> _execute(http.BaseRequest request, String? token, Duration timeout) async {
    final http.Response response;
    try {
      final streamed = await _client.send(request).timeout(timeout);
      response = await http.Response.fromStream(streamed).timeout(timeout);
    } on TimeoutException {
      throw const ApiException(code: ApiException.timeout);
    } on http.ClientException catch (e) {
      throw ApiException(code: ApiException.network, message: e.message);
    }
    return decodeResponse(response, onUnauthenticated: token == null ? null : () => tokens.expire(token));
  }
}
