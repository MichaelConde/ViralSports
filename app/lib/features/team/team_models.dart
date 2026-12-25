import '../../core/cache/cache_store.dart';
import '../../core/json.dart';
import '../external_news/data/external_article.dart';
import '../match/match_models.dart';
import '../news/news_models.dart';

/// Referencia corta a un equipo (`TeamRef` de la API).
class TeamRef {
  const TeamRef({
    required this.id,
    required this.name,
    required this.shortName,
    required this.slug,
    required this.primaryColor,
    this.logoPath,
  });

  factory TeamRef.fromJson(Json j) => TeamRef(
        id: j.str('id'),
        name: j.str('name'),
        shortName: j.str('shortName'),
        slug: j.str('slug'),
        primaryColor: j.str('primaryColor'),
        logoPath: j.strOrNull('logoPath'),
      );

  final String id;
  final String name;
  final String shortName;
  final String slug;
  final String primaryColor;
  final String? logoPath;
}

class Sport {
  const Sport({required this.id, required this.name, required this.teamCount, this.liveSource});

  factory Sport.fromJson(Json j) => Sport(
        id: j.str('id'),
        name: j.str('name'),
        liveSource: j.strOrNull('liveSource'),
        teamCount: j.integer('teamCount'),
      );

  final String id;
  final String name;
  final String? liveSource;
  final int teamCount;
}

class Team {
  const Team({
    required this.id,
    required this.sportId,
    required this.sportName,
    required this.name,
    required this.shortName,
    required this.slug,
    required this.primaryColor,
    required this.hasLiveSource,
    this.city,
    this.country,
    this.logoPath,
  });

  factory Team.fromJson(Json j) {
    final sport = j.obj('sport');
    return Team(
      id: j.str('id'),
      sportId: sport.str('id'),
      sportName: sport.str('name'),
      name: j.str('name'),
      shortName: j.str('shortName'),
      slug: j.str('slug'),
      city: j.strOrNull('city'),
      country: j.strOrNull('country'),
      primaryColor: j.str('primaryColor'),
      logoPath: j.strOrNull('logoPath'),
      hasLiveSource: j.boolean('hasLiveSource'),
    );
  }

  final String id;
  final String sportId;
  final String sportName;
  final String name;
  final String shortName;
  final String slug;
  final String? city;
  final String? country;
  final String primaryColor;
  final String? logoPath;
  final bool hasLiveSource;

  FollowedTeam toFollowed() => FollowedTeam(
        id: id,
        name: name,
        shortName: shortName,
        slug: slug,
        primaryColor: primaryColor,
        sportId: sportId,
      );
}

class TeamsPage {
  const TeamsPage({required this.items, this.nextOffset});

  factory TeamsPage.fromJson(Json j) =>
      TeamsPage(items: j.list('items', Team.fromJson), nextOffset: j.intOrNull('nextOffset'));

  final List<Team> items;
  final int? nextOffset;
}

class Standing {
  const Standing({
    required this.competitionId,
    required this.competitionName,
    required this.season,
    required this.played,
    required this.won,
    required this.drawn,
    required this.lost,
    required this.pointsFor,
    required this.pointsAgainst,
    required this.source,
    required this.updatedAt,
    this.position,
    this.points,
    this.form,
  });

  factory Standing.fromJson(Json j) {
    final c = j.obj('competition');
    return Standing(
      competitionId: c.str('id'),
      competitionName: c.str('name'),
      season: j.str('season'),
      position: j.intOrNull('position'),
      played: j.integer('played'),
      won: j.integer('won'),
      drawn: j.integer('drawn'),
      lost: j.integer('lost'),
      pointsFor: j.integer('pointsFor'),
      pointsAgainst: j.integer('pointsAgainst'),
      points: j.intOrNull('points'),
      form: j.strOrNull('form'),
      source: j.str('source'),
      updatedAt: j.date('updatedAt'),
    );
  }

  final String competitionId;
  final String competitionName;
  final String season;
  final int? position;
  final int played;
  final int won;
  final int drawn;
  final int lost;
  final int pointsFor;
  final int pointsAgainst;
  final int? points;
  final String? form;
  final String source;
  final DateTime updatedAt;
}

class Player {
  const Player({required this.id, required this.name, this.position, this.shirtNumber, this.nationality});

  factory Player.fromJson(Json j) => Player(
        id: j.str('id'),
        name: j.str('name'),
        position: j.strOrNull('position'),
        shirtNumber: j.intOrNull('shirtNumber'),
        nationality: j.strOrNull('nationality'),
      );

  final String id;
  final String name;
  final String? position;
  final int? shirtNumber;
  final String? nationality;
}

/// Ficha de equipo completa en una sola petición (`GET /teams/:idOrSlug`, RF-03).
class TeamDetail {
  const TeamDetail({
    required this.team,
    required this.news,
    required this.external,
    required this.liveMatches,
    required this.upcomingMatches,
    required this.standings,
    required this.rosterSize,
    required this.forumThreadCount,
    this.lastResult,
    this.forumLastPostAt,
  });

  factory TeamDetail.fromJson(Json j) {
    final forum = j.obj('forum');
    final last = j.objOrNull('lastResult');
    return TeamDetail(
      team: Team.fromJson(j.obj('team')),
      news: j.list('news', NewsCard.fromJson),
      external: j.list('external', ExternalArticle.fromJson),
      liveMatches: j.list('liveMatches', MatchView.fromJson),
      upcomingMatches: j.list('upcomingMatches', MatchView.fromJson),
      lastResult: last == null ? null : MatchView.fromJson(last),
      standings: j.list('standings', Standing.fromJson),
      rosterSize: j.integer('rosterSize'),
      forumThreadCount: forum.integer('threadCount'),
      forumLastPostAt: forum.dateOrNull('lastPostAt'),
    );
  }

  final Team team;
  final List<NewsCard> news;
  final List<ExternalArticle> external;
  final List<MatchView> liveMatches;
  final List<MatchView> upcomingMatches;
  final MatchView? lastResult;
  final List<Standing> standings;
  final int rosterSize;
  final int forumThreadCount;
  final DateTime? forumLastPostAt;

  /// Algún marcador mostrado puede estar viejo (RF-10).
  bool get hasStaleMatch => [...liveMatches, ...upcomingMatches, ?lastResult].any((m) => m.stale);
}
