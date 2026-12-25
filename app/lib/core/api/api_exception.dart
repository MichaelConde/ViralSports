/// Error de la API con el código estable que la app traduce con el ARB.
///
/// Además de los códigos del servidor (`VALIDATION_FAILED`, `POST_TOO_SOON`…), la app usa
/// [network], [timeout] y [badResponse] para fallos que no llegan a tener respuesta JSON.
class ApiException implements Exception {
  const ApiException({
    required this.code,
    this.status,
    this.message,
    this.retryAfter,
    this.details,
  });

  static const network = 'NETWORK';
  static const timeout = 'TIMEOUT';
  static const badResponse = 'BAD_RESPONSE';

  final String code;
  final int? status;

  /// Mensaje técnico del servidor. La interfaz nunca lo muestra tal cual.
  final String? message;
  final Duration? retryAfter;
  final Object? details;

  /// Sin red o sin respuesta: es razonable mostrar la copia guardada.
  bool get isConnectivity => code == network || code == timeout;

  @override
  String toString() => 'ApiException($code, status: $status, message: $message)';
}
