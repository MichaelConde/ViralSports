import '../../core/json.dart';
import '../team/team_models.dart';

enum MatchStatus {
  scheduled('scheduled'),
  live('live'),
  finished('finished'),
  postponed('postponed'),
  cancelled('cancelled');

  const MatchStatus(this.wire);

  final String wire;

  static MatchStatus parse(String value) =>
      values.firstWhere((s) => s.wire == value, orElse: () => MatchStatus.scheduled);
}

enum GoalKind { regular, own, penalty }

class Goal {
  const Goal({required this.side, required this.kind, this.minute, this.scorer});

  factory Goal.fromJson(Json j) => Goal(
        minute: j.intOrNull('minute'),
        side: j.integer('side'),
        scorer: j.strOrNull('scorer'),
        kind: switch (j.strOrNull('kind')) {
          'own' => GoalKind.own,
          'penalty' => GoalKind.penalty,
          _ => GoalKind.regular,
        },
      );

  final int? minute;
  final int side;
  final String? scorer;
  final GoalKind kind;
}

/// Detalle opcional del partido. En fútbol con fuente trae minuto y goles; a mano, minuto y periodo.
sealed class MatchDetail {
  const MatchDetail({this.minute});

  static MatchDetail? fromJson(Json? j) {
    if (j == null) return null;
    return switch (j.strOrNull('kind')) {
      'football' => FootballDetail.fromJson(j),
      'manual' => ManualDetail(minute: j.intOrNull('minute'), period: j.strOrNull('period')),
      _ => null,
    };
  }

  final int? minute;
}

enum FootballPeriod { firstHalf, halfTime, secondHalf, extraTime, penalties }

class FootballDetail extends MatchDetail {
  const FootballDetail({
    super.minute,
    this.injuryTime,
    this.period,
    this.halfTime,
    this.penalties,
    this.goals = const [],
  });

  factory FootballDetail.fromJson(Json j) {
    (int?, int?)? pair(String key) {
      final o = j.objOrNull(key);
      return o == null ? null : (o.intOrNull('score1'), o.intOrNull('score2'));
    }

    return FootballDetail(
      minute: j.intOrNull('minute'),
      injuryTime: j.intOrNull('injuryTime'),
      period: switch (j.strOrNull('period')) {
        'first_half' => FootballPeriod.firstHalf,
        'half_time' => FootballPeriod.halfTime,
        'second_half' => FootballPeriod.secondHalf,
        'extra_time' => FootballPeriod.extraTime,
        'penalties' => FootballPeriod.penalties,
        _ => null,
      },
      halfTime: pair('halfTime'),
      penalties: pair('penalties'),
      goals: j.list('goals', Goal.fromJson),
    );
  }

  final int? injuryTime;
  final FootballPeriod? period;
  final (int?, int?)? halfTime;
  final (int?, int?)? penalties;
  final List<Goal> goals;
}

class ManualDetail extends MatchDetail {
  const ManualDetail({super.minute, this.period});

  final String? period;
}

/// De dónde sale un marcador automático y con qué licencia. Se enseña siempre junto al dato.
class DataSource {
  const DataSource({required this.name, required this.text, required this.url, this.licenseName, this.licenseUrl});

  factory DataSource.fromJson(Json j) => DataSource(
        name: j.str('name'),
        text: j.str('text'),
        url: Uri.parse(j.str('url')),
        licenseName: j.strOrNull('licenseName'),
        licenseUrl: j.uriOrNull('licenseUrl'),
      );

  final String name;

  /// Texto de atribución tal como lo pide el proveedor.
  final String text;
  final Uri url;
  final String? licenseName;
  final Uri? licenseUrl;
}

/// Partido tal como lo sirve la API (`MatchView`). Igual para REST y para los eventos SSE.
class MatchView {
  const MatchView({
    required this.id,
    required this.sportId,
    required this.sportName,
    required this.team1,
    required this.team2,
    required this.kickoffAt,
    required this.status,
    required this.isManual,
    required this.manualOverride,
    required this.hasProvider,
    required this.updatedAt,
    required this.stale,
    this.competitionId,
    this.competitionName,
    this.homeSide,
    this.score1,
    this.score2,
    this.detail,
    this.dataSource,
  });

  factory MatchView.fromJson(Json j) {
    final sport = j.obj('sport');
    final competition = j.objOrNull('competition');
    final home = j.intOrNull('homeSide');
    final dataSource = j.objOrNull('dataSource');
    return MatchView(
      id: j.str('id'),
      sportId: sport.str('id'),
      sportName: sport.str('name'),
      competitionId: competition?.str('id'),
      competitionName: competition?.str('name'),
      team1: TeamRef.fromJson(j.obj('team1')),
      team2: TeamRef.fromJson(j.obj('team2')),
      homeSide: home == 1 || home == 2 ? home : null,
      kickoffAt: j.date('kickoffAt'),
      status: MatchStatus.parse(j.str('status')),
      score1: j.intOrNull('score1'),
      score2: j.intOrNull('score2'),
      detail: MatchDetail.fromJson(j.objOrNull('detail')),
      isManual: j.str('source') == 'editor',
      manualOverride: j.boolean('manualOverride'),
      hasProvider: j.boolean('hasProvider'),
      dataSource: dataSource == null ? null : DataSource.fromJson(dataSource),
      updatedAt: j.date('updatedAt'),
      stale: j.boolean('stale'),
    );
  }

  final String id;
  final String sportId;
  final String sportName;
  final String? competitionId;
  final String? competitionName;
  final TeamRef team1;
  final TeamRef team2;
  final int? homeSide;
  final DateTime kickoffAt;
  final MatchStatus status;
  final int? score1;
  final int? score2;
  final MatchDetail? detail;

  /// El marcador lo cargó un editor (`source: 'editor'`).
  final bool isManual;

  /// Corrección manual que gana al dato automático hasta que el editor la suelta.
  final bool manualOverride;
  final bool hasProvider;

  /// Proveedor del dato automático; `null` si el partido es solo del editor.
  final DataSource? dataSource;
  final DateTime updatedAt;

  /// El dato puede estar viejo (RF-10): se muestra igualmente, con aviso.
  final bool stale;

  bool involves(String teamId) => team1.id == teamId || team2.id == teamId;
}
