import 'package:material_ui/material_ui.dart';

import '../../core/format/formatters.dart';
import '../../l10n/app_localizations.dart';
import 'match_models.dart';

/// Estado en español (RF-01). "Descanso" cuando la fuente lo informa.
String statusLabel(AppLocalizations l10n, MatchView m) => switch (m.status) {
      MatchStatus.live => switch (m.detail) {
          FootballDetail(period: FootballPeriod.halfTime) => l10n.statusHalfTime,
          _ => l10n.statusLive,
        },
      MatchStatus.scheduled => l10n.statusScheduled,
      MatchStatus.finished => l10n.statusFinished,
      MatchStatus.postponed => l10n.statusPostponed,
      MatchStatus.cancelled => l10n.statusCancelled,
    };

/// Minuto o periodo del partido en juego ("Min. 67", "Min. 45+2", "2.ª parte"). Null si no hay dato.
String? progressLabel(AppLocalizations l10n, MatchView m) {
  if (m.status != MatchStatus.live) return null;
  final detail = m.detail;
  final minute = detail?.minute;
  final minuteText = switch (detail) {
    FootballDetail(:final injuryTime?) when minute != null && injuryTime > 0 =>
      l10n.matchMinuteInjury(minute, injuryTime),
    _ when minute != null => l10n.matchMinute(minute),
    _ => null,
  };
  final period = switch (detail) {
    ManualDetail(:final period?) when period.isNotEmpty => period,
    FootballDetail(period: FootballPeriod.extraTime) => l10n.periodExtraTime,
    FootballDetail(period: FootballPeriod.penalties) => l10n.periodPenalties,
    _ => null,
  };
  if (minuteText != null && period != null) return '$period · $minuteText';
  return minuteText ?? period;
}

/// Icono de estado: acompaña siempre al texto, nunca lo sustituye (RNF-12).
IconData statusIcon(MatchStatus s) => switch (s) {
      MatchStatus.live => Icons.circle,
      MatchStatus.scheduled => Icons.schedule,
      MatchStatus.finished => Icons.flag_outlined,
      MatchStatus.postponed => Icons.event_busy,
      MatchStatus.cancelled => Icons.block,
    };

/// Frase completa para el lector de pantalla: "Atlético Ribera 2, Halcones 1. En directo, Min. 67" o, sin marcador,
/// "Toros contra Halcones. Programado, 18:30" ([withDate]: con el día, donde la pantalla lo enseña).
String matchSemantics(AppLocalizations l10n, MatchView m, {bool withDate = false}) {
  final kickoff = m.status == MatchStatus.scheduled
      ? (withDate ? longDateTime(l10n, m.kickoffAt) : clockTime(l10n, m.kickoffAt))
      : null;
  final status = [statusLabel(l10n, m), ?progressLabel(l10n, m), ?kickoff].join(', ');
  if (m.score1 == null && m.score2 == null) {
    return l10n.matchNoScoreSemantics(m.team1.name, m.team2.name, status);
  }
  return l10n.matchScoreSemantics(
    m.team1.name,
    scoreText(m.score1),
    m.team2.name,
    scoreText(m.score2),
    status,
  );
}
