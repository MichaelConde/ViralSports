/// Lectura de JSON con tipos explícitos (el análisis usa `strict-casts`).
///
/// Si la API cambia un campo, el error salta aquí con el nombre del campo, no en un widget.
typedef Json = Map<String, Object?>;

class JsonFormatException implements Exception {
  const JsonFormatException(this.field, this.value);

  final String field;
  final Object? value;

  @override
  String toString() => 'JsonFormatException: campo "$field" inesperado ($value)';
}

Json asJson(Object? value, [String field = '(raíz)']) {
  if (value is Map<String, Object?>) return value;
  if (value is Map) return value.cast<String, Object?>();
  throw JsonFormatException(field, value);
}

List<Object?> asList(Object? value, [String field = '(lista)']) {
  if (value is List<Object?>) return value;
  throw JsonFormatException(field, value);
}

extension JsonRead on Json {
  String str(String key) {
    final v = this[key];
    if (v is String) return v;
    throw JsonFormatException(key, v);
  }

  String? strOrNull(String key) {
    final v = this[key];
    if (v == null || v is String) return v as String?;
    throw JsonFormatException(key, v);
  }

  int integer(String key) {
    final v = this[key];
    if (v is int) return v;
    if (v is num) return v.toInt();
    throw JsonFormatException(key, v);
  }

  int? intOrNull(String key) {
    final v = this[key];
    if (v == null) return null;
    if (v is int) return v;
    if (v is num) return v.toInt();
    throw JsonFormatException(key, v);
  }

  bool boolean(String key, {bool fallback = false}) {
    final v = this[key];
    if (v == null) return fallback;
    if (v is bool) return v;
    throw JsonFormatException(key, v);
  }

  DateTime date(String key) {
    final v = this[key];
    if (v is String) {
      final parsed = DateTime.tryParse(v);
      if (parsed != null) return parsed;
    }
    throw JsonFormatException(key, v);
  }

  DateTime? dateOrNull(String key) => this[key] == null ? null : date(key);

  Uri? uriOrNull(String key) {
    final v = strOrNull(key);
    return v == null ? null : Uri.tryParse(v);
  }

  Json obj(String key) => asJson(this[key], key);

  Json? objOrNull(String key) => this[key] == null ? null : asJson(this[key], key);

  List<T> list<T>(String key, T Function(Json json) decode) {
    final v = this[key];
    if (v == null) return const [];
    return asList(v, key).map((e) => decode(asJson(e, key))).toList(growable: false);
  }
}
