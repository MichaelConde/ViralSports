import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';
import 'package:viralsports/core/format/formatters.dart';
import 'package:viralsports/features/match/match_format.dart';
import 'package:viralsports/features/match/match_models.dart';

import '../../helpers.dart';

MatchView _m({
  String status = 'live',
  int? score1 = 1,
  int? score2 = 0,
  Map<String, Object?>? detail = const {'kind': 'manual', 'minute': 58, 'period': null},
}) =>
    MatchView.fromJson(matchJson(status: status, score1: score1, score2: score2, detail: detail));

Map<String, Object?> _football({int? minute, int? injuryTime, String? period}) => {
      'kind': 'football',
      'minute': minute,
      'injuryTime': injuryTime,
      'period': period,
      'halfTime': {'score1': 1, 'score2': 0},
      'penalties': null,
      'goals': [
        {'minute': 12, 'side': 1, 'scorer': 'Mario Esquivel', 'kind': 'regular'},
        {'minute': 40, 'side': 2, 'scorer': null, 'kind': 'own'},
      ],
    };

void main() {
  setUpAll(() => initializeDateFormatting('es'));

  group('statusLabel: estados en español (RF-01)', () {
    test('cada estado del servidor tiene su texto', () {
      expect(statusLabel(es, _m(status: 'scheduled')), 'Programado');
      expect(statusLabel(es, _m(status: 'live')), 'En directo');
      expect(statusLabel(es, _m(status: 'finished')), 'Final');
      expect(statusLabel(es, _m(status: 'postponed')), 'Aplazado');
      expect(statusLabel(es, _m(status: 'cancelled')), 'Cancelado');
    });

    test('un estado desconocido se trata como programado (no rompe la pantalla)', () {
      expect(statusLabel(es, _m(status: 'abandoned')), 'Programado');
    });

    test('descanso cuando la fuente lo informa', () {
      expect(statusLabel(es, _m(detail: _football(period: 'half_time'))), 'Descanso');
      expect(statusLabel(es, _m(detail: _football(minute: 50, period: 'second_half'))), 'En directo');
    });
  });

  group('progressLabel: minuto y periodo', () {
    test('minuto simple y con descuento', () {
      expect(progressLabel(es, _m(detail: _football(minute: 67))), 'Min. 67');
      expect(progressLabel(es, _m(detail: _football(minute: 45, injuryTime: 2))), 'Min. 45+2');
      expect(progressLabel(es, _m(detail: _football(minute: 45, injuryTime: 0))), 'Min. 45');
    });

    test('prórroga y penaltis se nombran', () {
      expect(progressLabel(es, _m(detail: _football(minute: 105, period: 'extra_time'))), 'Prórroga · Min. 105');
      expect(progressLabel(es, _m(detail: _football(period: 'penalties'))), 'Penaltis');
    });

    test('a mano: periodo libre del editor', () {
      expect(progressLabel(es, _m(detail: const {'kind': 'manual', 'minute': null, 'period': 'Set 3'})), 'Set 3');
      expect(
        progressLabel(es, _m(detail: const {'kind': 'manual', 'minute': 30, 'period': '2.ª parte'})),
        '2.ª parte · Min. 30',
      );
    });

    test('fuera de juego o sin dato no hay progreso', () {
      expect(progressLabel(es, _m(status: 'finished', detail: _football(minute: 90))), isNull);
      expect(progressLabel(es, _m(detail: null)), isNull);
    });
  });

  test('icono de estado siempre acompaña al texto (RNF-12)', () {
    expect(statusIcon(MatchStatus.live), Icons.circle);
    expect(statusIcon(MatchStatus.finished), Icons.flag_outlined);
    expect(MatchStatus.values.map(statusIcon).toSet(), hasLength(MatchStatus.values.length));
  });

  group('matchSemantics: frase para el lector de pantalla', () {
    test('con marcador y minuto', () {
      expect(matchSemantics(es, _m()), 'Atlético Ribera 1, Montaña CF 0. En directo, Min. 58');
    });

    test('sin marcador', () {
      final m = _m(status: 'scheduled', score1: null, score2: null, detail: null);
      expect(matchSemantics(es, m), 'Atlético Ribera contra Montaña CF. Programado, ${clockTime(es, m.kickoffAt)}');
      expect(
        matchSemantics(es, m, withDate: true),
        'Atlético Ribera contra Montaña CF. Programado, ${longDateTime(es, m.kickoffAt)}',
      );
    });

    test('aplazado sin marcador: sin hora, que ya no vale', () {
      final m = _m(status: 'postponed', score1: null, score2: null, detail: null);
      expect(matchSemantics(es, m), 'Atlético Ribera contra Montaña CF. ${es.statusPostponed}');
    });
  });

  group('MatchView.fromJson', () {
    test('lee el detalle de fútbol con descanso y goles', () {
      final m = _m(detail: _football(minute: 67, period: 'second_half'));
      final d = m.detail! as FootballDetail;
      expect(d.period, FootballPeriod.secondHalf);
      expect(d.halfTime, (1, 0));
      expect(d.goals.map((g) => g.kind), [GoalKind.regular, GoalKind.own]);
      expect(d.goals.last.scorer, isNull);
    });

    test('origen del dato, aviso de viejo e implicación de un equipo', () {
      final m = MatchView.fromJson(matchJson(stale: true, source: 'provider', manualOverride: true, hasProvider: true));
      expect(m.stale, isTrue);
      expect(m.isManual, isFalse);
      expect(m.manualOverride, isTrue);
      expect(m.involves('t-montana'), isTrue);
      expect(m.involves('t-halcones'), isFalse);
    });
  });
}
