/// Noticia de un medio externo tal como la sirve la API propia.
///
/// Todos los textos llegan como texto plano: se pintan con [Text], nunca como HTML.
/// [originalUrl] y [attribution] son obligatorios: la app siempre enseña la fuente.
enum ContentMode { linkOnly, snippet, fullText }

class ExternalSource {
  const ExternalSource({required this.slug, required this.name, required this.homepageUrl});

  final String slug;
  final String name;
  final Uri homepageUrl;

  factory ExternalSource.fromJson(Map<String, dynamic> json) => ExternalSource(
        slug: json['slug'] as String,
        name: json['name'] as String,
        homepageUrl: Uri.parse(json['homepageUrl'] as String),
      );
}

class Attribution {
  const Attribution({
    required this.text,
    this.licenseName,
    this.licenseUrl,
    required this.modificationsAllowed,
  });

  final String text;
  final String? licenseName;
  final Uri? licenseUrl;

  /// false: el texto no se traduce, resume ni reescribe en la app.
  final bool modificationsAllowed;

  factory Attribution.fromJson(Map<String, dynamic> json) => Attribution(
        text: json['text'] as String,
        licenseName: json['licenseName'] as String?,
        licenseUrl: json['licenseUrl'] == null ? null : Uri.parse(json['licenseUrl'] as String),
        modificationsAllowed: json['modificationsAllowed'] as bool? ?? false,
      );
}

class TeamRef {
  const TeamRef({required this.id, required this.slug, required this.name});

  final String id;
  final String slug;
  final String name;

  factory TeamRef.fromJson(Map<String, dynamic> json) =>
      TeamRef(id: json['id'] as String, slug: json['slug'] as String, name: json['name'] as String);
}

class ExternalArticle {
  const ExternalArticle({
    required this.id,
    required this.contentMode,
    required this.title,
    this.excerpt,
    this.body,
    this.author,
    this.imageUrl,
    this.language,
    required this.publishedAt,
    required this.originalUrl,
    required this.source,
    required this.attribution,
    this.teams = const [],
  });

  final String id;
  final ContentMode contentMode;
  final String title;
  final String? excerpt;
  final String? body;
  final String? author;
  final Uri? imageUrl;
  final String? language;

  /// UTC en la API; se convierte a hora local al pintar.
  final DateTime publishedAt;
  final Uri originalUrl;
  final ExternalSource source;
  final Attribution attribution;
  final List<TeamRef> teams;

  /// Solo hay pantalla de lectura si la licencia deja mostrar algo más que el titular.
  bool get hasReadableContent => (body?.isNotEmpty ?? false) || (excerpt?.isNotEmpty ?? false);

  factory ExternalArticle.fromJson(Map<String, dynamic> json) => ExternalArticle(
        id: json['id'] as String,
        contentMode: switch (json['contentMode']) {
          'full_text' => ContentMode.fullText,
          'snippet' => ContentMode.snippet,
          _ => ContentMode.linkOnly,
        },
        title: json['title'] as String,
        excerpt: json['excerpt'] as String?,
        body: json['body'] as String?,
        author: json['author'] as String?,
        imageUrl: json['imageUrl'] == null ? null : Uri.parse(json['imageUrl'] as String),
        language: json['language'] as String?,
        publishedAt: DateTime.parse(json['publishedAt'] as String),
        originalUrl: Uri.parse(json['originalUrl'] as String),
        source: ExternalSource.fromJson(json['source'] as Map<String, dynamic>),
        attribution: Attribution.fromJson(json['attribution'] as Map<String, dynamic>),
        teams: (json['teams'] as List<dynamic>? ?? const [])
            .map((t) => TeamRef.fromJson(t as Map<String, dynamic>))
            .toList(growable: false),
      );
}

class ExternalNewsPage {
  const ExternalNewsPage({required this.items, this.nextCursor});

  final List<ExternalArticle> items;
  final String? nextCursor;

  factory ExternalNewsPage.fromJson(Map<String, dynamic> json) => ExternalNewsPage(
        items: (json['items'] as List<dynamic>)
            .map((e) => ExternalArticle.fromJson(e as Map<String, dynamic>))
            .toList(growable: false),
        nextCursor: json['nextCursor'] as String?,
      );
}
