import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:viralsports/core/config.dart';
import 'package:viralsports/core/format/formatters.dart';

import '../helpers.dart';

void main() {
  setUpAll(() => initializeDateFormatting('es'));

  group('timeAgo', () {
    final now = DateTime(2026, 12, 17, 18);

    test('menos de un minuto: "hace un momento"', () {
      expect(timeAgo(es, now.subtract(const Duration(seconds: 59)), now: now), 'hace un momento');
    });

    test('minutos, horas y días', () {
      expect(timeAgo(es, now.subtract(const Duration(minutes: 5)), now: now), 'hace 5 min');
      expect(timeAgo(es, now.subtract(const Duration(minutes: 59)), now: now), 'hace 59 min');
      expect(timeAgo(es, now.subtract(const Duration(hours: 2)), now: now), 'hace 2 h');
      expect(timeAgo(es, now.subtract(const Duration(days: 1)), now: now), 'hace 1 día');
      expect(timeAgo(es, now.subtract(const Duration(days: 3)), now: now), 'hace 3 días');
    });

    test('una hora del futuro (reloj desajustado) no da números negativos', () {
      expect(timeAgo(es, now.add(const Duration(minutes: 3)), now: now), 'hace un momento');
    });
  });

  group('localDayRangeUtc', () {
    test('el día LOCAL va de medianoche a medianoche, expresado en UTC', () {
      final range = localDayRangeUtc(DateTime(2026, 12, 17, 15, 30));
      expect(range.from.isUtc, isTrue);
      expect(range.to.isUtc, isTrue);
      expect(range.from.toLocal(), DateTime(2026, 12, 17));
      expect(range.to.toLocal(), DateTime(2026, 12, 18));
    });

    test('a última hora del día sigue siendo el mismo día', () {
      final late = localDayRangeUtc(DateTime(2026, 12, 31, 23, 59));
      expect(late.from.toLocal(), DateTime(2026, 12, 31));
      expect(late.to.toLocal(), DateTime(2027));
    });
  });

  group('marcador', () {
    test('scoreText usa un guion largo si no hay dato', () {
      expect(scoreText(null), '–');
      expect(scoreText(0), '0');
      expect(scoreText(112), '112');
    });

    test('scoreLine', () {
      expect(scoreLine(2, 1), '2 - 1');
      expect(scoreLine(null, null), '– - –');
    });
  });

  group('días', () {
    final today = DateTime(2026, 12, 17, 10);

    test('Hoy, Ayer, Mañana y si no la fecha corta en español', () {
      expect(dayLabel(es, DateTime(2026, 12, 17, 23), today: today), 'Hoy');
      expect(dayLabel(es, DateTime(2026, 12, 16), today: today), 'Ayer');
      expect(dayLabel(es, DateTime(2026, 12, 18), today: today), 'Mañana');
      expect(dayLabel(es, DateTime(2026, 12, 20), today: today), contains('20'));
      expect(dayLabel(es, DateTime(2026, 12, 20), today: today), contains('dic'));
    });

    test('dayKey es estable aaaa-mm-dd', () {
      expect(dayKey(DateTime(2026, 1, 5, 23)), '2026-01-05');
    });

    test('longDateTime incluye día de la semana y hora local', () {
      final t = DateTime(2026, 12, 17, 18, 30);
      final text = longDateTime(es, t);
      expect(text, contains('diciembre'));
      expect(text, endsWith('18:30'));
    });
  });

  group('AppConfig', () {
    test('la API cuelga de /v1 y las imágenes del mismo origen sin /v1', () {
      final c = AppConfig(apiOrigin: Uri.parse('http://10.0.2.2:3000/'));
      expect(c.api('/teams', {'q': 'ribera'}).toString(), 'http://10.0.2.2:3000/v1/teams?q=ribera');
      expect(c.api('home').toString(), 'http://10.0.2.2:3000/v1/home');
      expect(c.media('/media/a.jpg').toString(), 'http://10.0.2.2:3000/media/a.jpg');
    });

    test('una imagen que no es ruta propia no se carga', () {
      final c = testConfig();
      expect(c.media(null), isNull);
      expect(c.media(''), isNull);
      expect(c.media('https://otro.test/x.jpg'), isNull);
    });
  });
}
