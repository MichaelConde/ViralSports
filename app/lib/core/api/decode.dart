import 'dart:convert';

import 'package:http/http.dart' as http;

import '../json.dart';
import 'api_exception.dart';

/// Convierte la respuesta en JSON o en [ApiException] (`{ "error": { "code", "message", "details" } }`).
///
/// [onUnauthenticated] se llama solo con el código `UNAUTHENTICATED`: un 401 por contraseña
/// incorrecta (`INVALID_CREDENTIALS`, p. ej. al borrar la cuenta) no cierra la sesión.
Object? decodeResponse(http.Response response, {void Function()? onUnauthenticated}) {
  final status = response.statusCode;
  if (status >= 200 && status < 300) {
    if (status == 204 || response.bodyBytes.isEmpty) return null;
    try {
      return jsonDecode(utf8.decode(response.bodyBytes));
    } on FormatException catch (e) {
      throw ApiException(code: ApiException.badResponse, status: status, message: e.message);
    }
  }

  String? code;
  String? message;
  Object? details;
  try {
    final body = asJson(jsonDecode(utf8.decode(response.bodyBytes)));
    final error = body.objOrNull('error');
    code = error?.strOrNull('code');
    message = error?.strOrNull('message');
    details = error?['details'];
  } on Object {
    // Cuerpo vacío o HTML de un proxy: se decide por el estado HTTP.
  }
  code ??= switch (status) {
    401 => 'UNAUTHENTICATED',
    403 => 'FORBIDDEN',
    404 => 'NOT_FOUND',
    413 => 'PAYLOAD_TOO_LARGE',
    429 => 'RATE_LIMITED',
    >= 500 => 'INTERNAL',
    _ => ApiException.badResponse,
  };
  if (code == 'UNAUTHENTICATED') onUnauthenticated?.call();
  final retryAfter = int.tryParse(response.headers['retry-after'] ?? '');
  throw ApiException(
    code: code,
    status: status,
    message: message,
    details: details,
    retryAfter: retryAfter == null ? null : Duration(seconds: retryAfter),
  );
}
