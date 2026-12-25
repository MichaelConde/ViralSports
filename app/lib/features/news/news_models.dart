import '../../core/json.dart';
import '../team/team_models.dart';

/// Medio en el que se basa una noticia PROPIA: se cita y se enlaza, no se copia.
class NewsSourceRef {
  const NewsSourceRef({required this.name, required this.url});

  final String name;
  final Uri url;
}

class NewsCard {
  const NewsCard({
    required this.id,
    required this.title,
    required this.summary,
    required this.publishedAt,
    required this.team,
    this.coverImagePath,
    this.authorName,
    this.source,
  });

  factory NewsCard.fromJson(Json j) {
    final src = j.objOrNull('source');
    return NewsCard(
      id: j.str('id'),
      title: j.str('title'),
      summary: j.str('summary'),
      coverImagePath: j.strOrNull('coverImagePath'),
      publishedAt: j.date('publishedAt'),
      team: TeamRef.fromJson(j.obj('team')),
      authorName: j.strOrNull('authorName'),
      source: src == null ? null : NewsSourceRef(name: src.str('name'), url: Uri.parse(src.str('url'))),
    );
  }

  final String id;
  final String title;
  final String summary;
  final String? coverImagePath;
  final DateTime publishedAt;
  final TeamRef team;
  final String? authorName;
  final NewsSourceRef? source;
}

class NewsArticle {
  const NewsArticle({
    required this.card,
    required this.body,
    required this.isDraft,
    required this.relatedTeams,
    required this.updatedAt,
  });

  factory NewsArticle.fromJson(Json j) => NewsArticle(
        card: NewsCard.fromJson(j),
        body: j.str('body'),
        isDraft: j.str('status') == 'draft',
        relatedTeams: j.list('relatedTeams', TeamRef.fromJson),
        updatedAt: j.date('updatedAt'),
      );

  final NewsCard card;
  final String body;
  final bool isDraft;
  final List<TeamRef> relatedTeams;
  final DateTime updatedAt;
}

class NewsPage {
  const NewsPage({required this.items, this.nextCursor});

  factory NewsPage.fromJson(Json j) =>
      NewsPage(items: j.list('items', NewsCard.fromJson), nextCursor: j.strOrNull('nextCursor'));

  final List<NewsCard> items;
  final String? nextCursor;
}
