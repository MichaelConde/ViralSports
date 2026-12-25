/// Configuración de la app. Solo lleva la dirección de NUESTRA API: ninguna clave de proveedor
/// ni de medio externo viaja en el binario (las consulta el worker en el servidor).
class AppConfig {
  AppConfig({required Uri apiOrigin, this.appVersion = defaultAppVersion})
      : apiOrigin = _withoutTrailingSlash(apiOrigin);

  /// `flutter run --dart-define=API_ORIGIN=http://10.0.2.2:3000` (emulador Android).
  factory AppConfig.fromEnvironment() => AppConfig(
        apiOrigin: Uri.parse(
          const String.fromEnvironment('API_ORIGIN', defaultValue: 'http://10.0.2.2:3000'),
        ),
      );

  static const defaultAppVersion = '0.1.0';

  final Uri apiOrigin;
  final String appVersion;

  /// Prefijo de la API: origen + `/v1`.
  Uri api(String path, [Map<String, String>? query]) {
    final clean = path.startsWith('/') ? path : '/$path';
    return apiOrigin.replace(
      path: '${apiOrigin.path}/v1$clean',
      queryParameters: query == null || query.isEmpty ? null : query,
    );
  }

  /// Imágenes subidas por editores (`/media/...`): se sirven en el mismo origen, sin `/v1`.
  Uri? media(String? path) {
    if (path == null || path.isEmpty) return null;
    if (!path.startsWith('/')) return null;
    return apiOrigin.replace(path: '${apiOrigin.path}$path');
  }

  static Uri _withoutTrailingSlash(Uri u) =>
      u.path.endsWith('/') ? u.replace(path: u.path.substring(0, u.path.length - 1)) : u;
}
