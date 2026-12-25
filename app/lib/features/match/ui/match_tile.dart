import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/format/formatters.dart';
import '../../../core/providers.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/team_avatar.dart';
import '../../../l10n/app_localizations.dart';
import '../match_format.dart';
import '../match_models.dart';

/// Estado del partido con icono + texto (no solo color, RNF-12).
class MatchStatusChip extends StatelessWidget {
  const MatchStatusChip({super.key, required this.match, this.day});

  final MatchView match;

  /// Día en texto («Mañana»), para listas que mezclan fechas.
  final String? day;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final live = match.status == MatchStatus.live;
    final color = live ? AppColors.live : Theme.of(context).colorScheme.onSurfaceVariant;
    final progress = progressLabel(l10n, match);
    final label = match.status == MatchStatus.scheduled
        ? [?day, clockTime(l10n, match.kickoffAt)].join(' · ')
        : [statusLabel(l10n, match), ?progress, if (!live) ?day].join(' · ');
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(statusIcon(match.status), size: live ? 10 : 14, color: color),
        const SizedBox(width: 4),
        Flexible(
          child: Text(
            label,
            style: TextStyle(color: color, fontWeight: live ? FontWeight.w700 : FontWeight.w500, fontSize: 13),
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }
}

/// Fila de partido para tableros y listas. Toca para abrir el partido (`/partido/:id`).
class MatchTile extends ConsumerWidget {
  const MatchTile({super.key, required this.match, this.showDay = false});

  final MatchView match;

  /// Actívalo cuando la lista no es de un solo día: una hora suelta parecería de hoy.
  final bool showDay;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final day = showDay ? dayLabel(l10n, match.kickoffAt.toLocal(), today: ref.watch(clockProvider)()) : null;
    final showScore = match.status != MatchStatus.scheduled || match.score1 != null;
    Widget side(int n) {
      final team = n == 1 ? match.team1 : match.team2;
      final score = n == 1 ? match.score1 : match.score2;
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          children: [
            TeamAvatar(shortName: team.shortName, primaryColor: team.primaryColor, logoPath: team.logoPath, size: 24),
            const SizedBox(width: 8),
            Expanded(child: Text(team.name, overflow: TextOverflow.ellipsis)),
            if (showScore)
              Text(scoreText(score), style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
          ],
        ),
      );
    }

    void open() => context.push('/partido/${match.id}');

    return Card(
      child: Semantics(
        button: true,
        // excludeSemantics borra también la acción del InkWell: sin este onTap, TalkBack no podía abrir el partido.
        onTap: open,
        label: matchSemantics(l10n, match, withDate: showDay),
        excludeSemantics: true,
        child: InkWell(
          onTap: open,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 16, 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(child: MatchStatusChip(match: match, day: day)),
                    if (match.stale)
                      const Icon(Icons.warning_amber_rounded, size: 16, color: AppColors.stale),
                    if (match.isManual) ...[
                      const SizedBox(width: 4),
                      Icon(Icons.edit_note, size: 18, color: theme.colorScheme.outline),
                    ],
                  ],
                ),
                const SizedBox(height: 6),
                side(1),
                side(2),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
