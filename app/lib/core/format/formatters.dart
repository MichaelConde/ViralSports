import 'package:intl/intl.dart';

import '../../l10n/app_localizations.dart';

/// "hace un momento", "hace 5 min", "hace 2 h", "hace 3 días".
String timeAgo(AppLocalizations l10n, DateTime then, {required DateTime now}) {
  final diff = now.difference(then);
  if (diff.inSeconds < 60) return l10n.agoJustNow;
  if (diff.inMinutes < 60) return l10n.agoMinutes(diff.inMinutes);
  if (diff.inHours < 24) return l10n.agoHours(diff.inHours);
  return l10n.agoDays(diff.inDays);
}

/// Día LOCAL del teléfono expresado como rango UTC: así el servidor no adivina zonas horarias.
({DateTime from, DateTime to}) localDayRangeUtc(DateTime day) {
  final start = DateTime(day.year, day.month, day.day);
  final end = DateTime(day.year, day.month, day.day + 1);
  return (from: start.toUtc(), to: end.toUtc());
}

/// Fecha local a medianoche (para comparar días sin horas).
DateTime dateOnly(DateTime d) => DateTime(d.year, d.month, d.day);

/// Clave estable `aaaa-mm-dd` de un día local (caché del tablero).
String dayKey(DateTime day) => DateFormat('yyyy-MM-dd').format(day);

/// "Hoy", "Ayer", "Mañana" o "mié 17 dic".
String dayLabel(AppLocalizations l10n, DateTime day, {required DateTime today}) {
  final diff = dateOnly(day).difference(dateOnly(today)).inDays;
  return switch (diff) {
    0 => l10n.resultsToday,
    -1 => l10n.resultsYesterday,
    1 => l10n.resultsTomorrow,
    _ => DateFormat('EEE d MMM', l10n.localeName).format(day),
  };
}

/// Hora local "18:30".
String clockTime(AppLocalizations l10n, DateTime t) => DateFormat.Hm(l10n.localeName).format(t.toLocal());

/// "miércoles, 17 de diciembre · 18:30".
String longDateTime(AppLocalizations l10n, DateTime t) {
  final local = t.toLocal();
  return '${DateFormat.yMMMMEEEEd(l10n.localeName).format(local)} · ${DateFormat.Hm(l10n.localeName).format(local)}';
}

/// Tanteo de un lado: el número o un guion largo si no hay dato.
String scoreText(int? score) => score == null ? '–' : '$score';

/// Marcador compacto "2 - 1" (o "– - –").
String scoreLine(int? a, int? b) => '${scoreText(a)} - ${scoreText(b)}';
