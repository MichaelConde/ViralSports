import '../../../core/json.dart';
import '../../match/match_models.dart';

/// Noticia de un medio externo tal como la sirve la API propia (ADR-002).
///
/// Todos los textos llegan como texto plano: se pintan con `Text`, nunca como HTML.
/// [originalUrl] y [attribution] son obligatorios: la app siempre enseña la fuente.
/// La API ya recorta lo que la licencia no permite (extracto, cuerpo, imagen): la app no
/// reescribe, traduce ni resume nada.
enum ContentMode { linkOnly, snippet, fullText }

ContentMode parseContentMode(String? value) => switch (value) {
      'full_text' => ContentMode.fullText,
      'snippet' => ContentMode.snippet,
      _ => ContentMode.linkOnly,
    };

class ExternalSource {
  const ExternalSource({required this.slug, required this.name, required this.homepageUrl});

  factory ExternalSource.fromJson(Json json) => ExternalSource(
        slug: json.str('slug'),
        name: json.str('name'),
        homepageUrl: Uri.parse(json.str('homepageUrl')),
      );

  final String slug;
  final String name;
  final Uri homepageUrl;
}

class Attribution {
  const Attribution({
    required this.text,
    required this.modificationsAllowed,
    this.licenseName,
    this.licenseUrl,
  });

  factory Attribution.fromJson(Json json) => Attribution(
        text: json.str('text'),
        licenseName: json.strOrNull('licenseName'),
        licenseUrl: json.uriOrNull('licenseUrl'),
        modificationsAllowed: json.boolean('modificationsAllowed'),
      );

  final String text;
  final String? licenseName;
  final Uri? licenseUrl;

  /// false: el texto no se traduce, resume ni reescribe en la app.
  final bool modificationsAllowed;
}

/// Equipo etiquetado en una noticia externa (`{id, slug, name}`).
class ExternalTeamTag {
  const ExternalTeamTag({required this.id, required this.slug, required this.name});

  factory ExternalTeamTag.fromJson(Json json) =>
      ExternalTeamTag(id: json.str('id'), slug: json.str('slug'), name: json.str('name'));

  final String id;
  final String slug;
  final String name;
}

class ExternalArticle {
  const ExternalArticle({
    required this.id,
    required this.contentMode,
    required this.title,
    required this.publishedAt,
    required this.originalUrl,
    required this.source,
    required this.attribution,
    this.excerpt,
    this.body,
    this.author,
    this.imageUrl,
    this.language,
    this.teams = const [],
  });

  factory ExternalArticle.fromJson(Json json) => ExternalArticle(
        id: json.str('id'),
        contentMode: parseContentMode(json.strOrNull('contentMode')),
        title: json.str('title'),
        excerpt: json.strOrNull('excerpt'),
        body: json.strOrNull('body'),
        author: json.strOrNull('author'),
        imageUrl: json.uriOrNull('imageUrl'),
        language: json.strOrNull('language'),
        publishedAt: json.date('publishedAt'),
        originalUrl: Uri.parse(json.str('originalUrl')),
        source: ExternalSource.fromJson(json.obj('source')),
        attribution: Attribution.fromJson(json.obj('attribution')),
        teams: json.list('teams', ExternalTeamTag.fromJson),
      );

  final String id;
  final ContentMode contentMode;
  final String title;
  final String? excerpt;
  final String? body;
  final String? author;

  /// Solo llega si la licencia de imágenes lo permite.
  final Uri? imageUrl;
  final String? language;

  /// UTC en la API; se convierte a hora local al pintar.
  final DateTime publishedAt;
  final Uri originalUrl;
  final ExternalSource source;
  final Attribution attribution;
  final List<ExternalTeamTag> teams;

  /// Solo hay pantalla de lectura si la licencia deja mostrar algo más que el titular.
  bool get hasReadableContent => (body?.isNotEmpty ?? false) || (excerpt?.isNotEmpty ?? false);
}

class ExternalNewsPage {
  const ExternalNewsPage({required this.items, this.nextCursor});

  factory ExternalNewsPage.fromJson(Json json) => ExternalNewsPage(
        items: json.list('items', ExternalArticle.fromJson),
        nextCursor: json.strOrNull('nextCursor'),
      );

  final List<ExternalArticle> items;
  final String? nextCursor;
}

/// Todo lo que enseña «Fuentes y créditos»: medios de noticias y proveedores de marcadores.
class Credits {
  const Credits({required this.media, required this.dataSources});

  factory Credits.fromJson(Json json) => Credits(
        media: json.list('items', SourceInfo.fromJson),
        // Un servidor anterior no manda esta lista.
        dataSources: json['dataSources'] == null ? const [] : json.list('dataSources', DataSource.fromJson),
      );

  final List<SourceInfo> media;
  final List<DataSource> dataSources;
}

/// Medio de la página «Fuentes y créditos» (`GET /sources`, RF-24).
class SourceInfo {
  const SourceInfo({
    required this.slug,
    required this.name,
    required this.homepageUrl,
    required this.contentMode,
    this.licenseName,
    this.licenseUrl,
  });

  factory SourceInfo.fromJson(Json json) => SourceInfo(
        slug: json.str('slug'),
        name: json.str('name'),
        homepageUrl: Uri.parse(json.str('homepageUrl')),
        contentMode: parseContentMode(json.strOrNull('contentMode')),
        licenseName: json.strOrNull('licenseName'),
        licenseUrl: json.uriOrNull('licenseUrl'),
      );

  final String slug;
  final String name;
  final Uri homepageUrl;
  final ContentMode contentMode;
  final String? licenseName;
  final Uri? licenseUrl;
}
