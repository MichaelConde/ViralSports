import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/format/formatters.dart';
import '../../../core/providers.dart';
import '../../../core/widgets/async_views.dart';
import '../../../core/widgets/banners.dart';
import '../../../l10n/app_localizations.dart';
import '../match_models.dart';
import '../match_providers.dart';
import 'match_tile.dart';

/// Tablero del día (RF-07). Sin conexión SSE: el directo solo vive en la pantalla de partido.
class ResultsScreen extends ConsumerStatefulWidget {
  const ResultsScreen({super.key});

  @override
  ConsumerState<ResultsScreen> createState() => _ResultsScreenState();
}

class _ResultsScreenState extends ConsumerState<ResultsScreen> {
  late DateTime _today = dateOnly(ref.read(clockProvider)());
  late DateTime _day = _today;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    _today = dateOnly(ref.watch(clockProvider)());
    final days = [for (var i = -3; i <= 3; i++) DateTime(_today.year, _today.month, _today.day + i)];
    final value = ref.watch(dayMatchesProvider(_day));

    return Scaffold(
      appBar: AppBar(title: Text(l10n.navResults)),
      body: Column(
        children: [
          SizedBox(
            height: 60,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
              children: [
                for (final d in days)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text(dayLabel(l10n, d, today: _today)),
                      selected: d == _day,
                      onSelected: (_) => setState(() => _day = d),
                    ),
                  ),
              ],
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async => ref.invalidate(dayMatchesProvider(_day)),
              child: AsyncValueView(
                value: value,
                onRetry: () => ref.invalidate(dayMatchesProvider(_day)),
                data: (cached) => ListView(
                  children: [
                    if (cached.isOfflineCopy) OfflineBanner(savedAt: cached.savedAt),
                    if (cached.data.isEmpty)
                      EmptyView(message: l10n.resultsEmpty, icon: Icons.event_available)
                    else
                      for (final group in _byCompetition(cached.data, l10n.resultsNoCompetition)) ...[
                        SectionHeader(group.$1),
                        for (final m in group.$2) MatchTile(match: m),
                      ],
                    const SizedBox(height: 24),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// Agrupa por competición; primero las que tienen partidos en juego.
  static List<(String, List<MatchView>)> _byCompetition(List<MatchView> items, String other) {
    final groups = <String, List<MatchView>>{};
    for (final m in items) {
      (groups[m.competitionName ?? other] ??= []).add(m);
    }
    final entries = groups.entries.map((e) => (e.key, e.value)).toList()
      ..sort((a, b) {
        final liveA = a.$2.any((m) => m.status == MatchStatus.live) ? 0 : 1;
        final liveB = b.$2.any((m) => m.status == MatchStatus.live) ? 0 : 1;
        return liveA != liveB ? liveA - liveB : a.$1.compareTo(b.$1);
      });
    return entries;
  }
}
