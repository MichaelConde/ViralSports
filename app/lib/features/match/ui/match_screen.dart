import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/format/formatters.dart';
import '../../../core/providers.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/async_views.dart';
import '../../../core/widgets/banners.dart';
import '../../../core/widgets/team_avatar.dart';
import '../../../core/widgets/time_ago.dart';
import '../../../l10n/app_localizations.dart';
import '../../account/session_controller.dart';
import '../match_format.dart';
import '../match_models.dart';
import '../match_providers.dart';
import 'match_tile.dart';

/// Pantalla de partido (`/partido/:id`). Es la ÚNICA que mantiene una conexión SSE, y solo
/// mientras está en primer plano: la cierra al pasar a segundo plano o al quedar tapada (RNF-07).
class MatchScreen extends ConsumerStatefulWidget {
  const MatchScreen({super.key, required this.matchId});

  final String matchId;

  @override
  ConsumerState<MatchScreen> createState() => _MatchScreenState();
}

class _MatchScreenState extends ConsumerState<MatchScreen> {
  late final MatchController _controller;
  late final AppLifecycleListener _lifecycle;
  bool _visible = true;
  bool _foreground = true;

  @override
  void initState() {
    super.initState();
    _controller = ref.read(matchControllerProvider(widget.matchId).notifier);
    _lifecycle = AppLifecycleListener(
      onStateChange: (s) {
        _foreground = s == AppLifecycleState.resumed;
        _sync();
      },
    );
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Otra pantalla encima (TickerMode desactivado) también cierra el canal.
    _visible = TickerMode.valuesOf(context).enabled;
    _sync();
  }

  void _sync() {
    if (_visible && _foreground) {
      _controller.resume();
    } else {
      _controller.pause();
    }
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    _controller.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final state = ref.watch(matchControllerProvider(widget.matchId));
    final user = ref.watch(sessionProvider);
    final match = state.match;
    final canEdit = match != null &&
        user != null &&
        (user.isEditorOf(match.team1.id) || user.isEditorOf(match.team2.id));

    return Scaffold(
      appBar: AppBar(title: Text(match?.competitionName ?? match?.sportName ?? '')),
      body: match == null
          ? (state.error != null
              ? ErrorView(error: state.error, onRetry: _controller.resume)
              : const LoadingView())
          : ListView(
              children: [
                if (state.fromCache && state.error != null) OfflineBanner(savedAt: match.updatedAt),
                if (match.stale) const StaleBanner(),
                _Scoreboard(match: match),
                _LiveStatus(match: match, live: state.live),
                if (match.isManual)
                  ListTile(
                    leading: const Icon(Icons.edit_note),
                    title: Text(l10n.matchManual),
                    dense: true,
                  ),
                if (match.detail case final FootballDetail detail) _FootballDetailView(match: match, detail: detail),
                if (match.dataSource case final source?) _DataSourceTile(source: source),
                if (canEdit) ...[
                  const Divider(),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    child: FilledButton.icon(
                      onPressed: () => _editScore(context, match),
                      icon: const Icon(Icons.scoreboard_outlined),
                      label: Text(l10n.matchEditScore),
                    ),
                  ),
                  if (match.manualOverride && match.hasProvider)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: OutlinedButton.icon(
                        onPressed: () => _release(context),
                        icon: const Icon(Icons.undo),
                        label: Text(l10n.matchReleaseOverride),
                      ),
                    ),
                ],
                const SizedBox(height: 24),
              ],
            ),
    );
  }

  Future<void> _release(BuildContext context) async {
    final l10n = AppLocalizations.of(context);
    try {
      await _controller.releaseOverride();
      if (context.mounted) showSnack(context, l10n.matchOverrideReleased);
    } on Object catch (e) {
      if (context.mounted) showErrorSnack(context, e);
    }
  }

  Future<void> _editScore(BuildContext context, MatchView match) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => ScoreEditorSheet(match: match, controller: _controller),
    );
    if ((saved ?? false) && context.mounted) showSnack(context, AppLocalizations.of(context).matchScoreSaved);
  }
}

/// Origen del marcador, con enlace: lo exigen las licencias de los datos.
class _DataSourceTile extends ConsumerWidget {
  const _DataSourceTile({required this.source});

  final DataSource source;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    return ListTile(
      dense: true,
      leading: const Icon(Icons.public),
      title: Text(source.text),
      trailing: Icon(Icons.open_in_new, size: 18, semanticLabel: l10n.matchDataSourceOpen(source.name)),
      onTap: () async {
        if (!await ref.read(urlOpenerProvider)(source.url) && context.mounted) {
          showSnack(context, l10n.externalOpenError);
        }
      },
    );
  }
}

class _Scoreboard extends StatelessWidget {
  const _Scoreboard({required this.match});

  final MatchView match;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    Widget team(int n) {
      final t = n == 1 ? match.team1 : match.team2;
      return Expanded(
        child: Column(
          children: [
            TeamAvatar(shortName: t.shortName, primaryColor: t.primaryColor, logoPath: t.logoPath, size: 56),
            const SizedBox(height: 8),
            Text(t.name, textAlign: TextAlign.center, style: theme.textTheme.titleSmall),
            if (match.homeSide == n) Text(l10n.matchHome, style: theme.textTheme.bodySmall),
          ],
        ),
      );
    }

    return Semantics(
      container: true,
      liveRegion: true,
      label: matchSemantics(l10n, match, withDate: true),
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 8),
        child: Column(
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                team(1),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  child: Text(
                    scoreLine(match.score1, match.score2),
                    key: const Key('match-score'),
                    style: theme.textTheme.displaySmall?.copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
                team(2),
              ],
            ),
            const SizedBox(height: 12),
            MatchStatusChip(match: match),
            const SizedBox(height: 4),
            Text(longDateTime(l10n, match.kickoffAt), style: theme.textTheme.bodySmall),
          ],
        ),
      ),
    );
  }
}

class _LiveStatus extends StatelessWidget {
  const _LiveStatus({required this.match, required this.live});

  final MatchView match;
  final bool live;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final inPlay = match.status == MatchStatus.live;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Wrap(
        alignment: WrapAlignment.center,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 12,
        children: [
          TimeAgoText(
            match.updatedAt,
            builder: (l10n, age) => l10n.updatedAgo(age),
            style: theme.textTheme.bodySmall,
          ),
          if (inPlay)
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  live ? Icons.sensors : Icons.sync_problem,
                  size: 16,
                  color: live ? AppColors.live : theme.colorScheme.outline,
                ),
                const SizedBox(width: 4),
                Text(live ? l10n.matchLiveOn : l10n.matchReconnecting, style: theme.textTheme.bodySmall),
              ],
            ),
        ],
      ),
    );
  }
}

class _FootballDetailView extends StatelessWidget {
  const _FootballDetailView({required this.match, required this.detail});

  final MatchView match;
  final FootballDetail detail;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final ht = detail.halfTime;
    final pens = detail.penalties;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (ht != null && match.status != MatchStatus.scheduled)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(l10n.matchHalfTimeScore(scoreLine(ht.$1, ht.$2)), style: theme.textTheme.bodySmall),
          ),
        if (pens != null && (pens.$1 != null || pens.$2 != null))
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(l10n.matchPenaltiesScore(scoreLine(pens.$1, pens.$2)), style: theme.textTheme.bodySmall),
          ),
        if (detail.goals.isNotEmpty) ...[
          SectionHeader(l10n.matchGoals),
          for (final g in detail.goals)
            ListTile(
              dense: true,
              leading: const Icon(Icons.sports_soccer),
              title: Text(
                [
                  g.scorer ?? '—',
                  if (g.kind == GoalKind.own) l10n.matchOwnGoal,
                  if (g.kind == GoalKind.penalty) l10n.matchPenaltyGoal,
                ].join(' '),
              ),
              subtitle: Text(g.side == 1 ? match.team1.name : match.team2.name),
              trailing: g.minute == null ? null : Text(l10n.matchMinute(g.minute!)),
            ),
        ],
      ],
    );
  }
}

/// Formulario del editor para cargar o corregir el marcador (RF-11).
class ScoreEditorSheet extends StatefulWidget {
  const ScoreEditorSheet({super.key, required this.match, required this.controller});

  final MatchView match;
  final MatchController controller;

  @override
  State<ScoreEditorSheet> createState() => _ScoreEditorSheetState();
}

class _ScoreEditorSheetState extends State<ScoreEditorSheet> {
  final _form = GlobalKey<FormState>();
  late MatchStatus _status = widget.match.status;
  late final _score1 = TextEditingController(text: widget.match.score1?.toString() ?? '');
  late final _score2 = TextEditingController(text: widget.match.score2?.toString() ?? '');
  late final _minute = TextEditingController(text: widget.match.detail?.minute?.toString() ?? '');
  late final _period = TextEditingController(
    text: switch (widget.match.detail) {
      ManualDetail(:final period) => period ?? '',
      _ => '',
    },
  );
  bool _saving = false;

  @override
  void dispose() {
    _score1.dispose();
    _score2.dispose();
    _minute.dispose();
    _period.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    try {
      await widget.controller.saveScore(
        status: _status,
        score1: int.tryParse(_score1.text),
        score2: int.tryParse(_score2.text),
        minute: int.tryParse(_minute.text),
        period: _period.text,
      );
      if (mounted) Navigator.of(context).pop(true);
    } on Object catch (e) {
      if (mounted) {
        setState(() => _saving = false);
        showErrorSnack(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final m = widget.match;
    String? scoreValidator(String? v) {
      if (v == null || v.isEmpty) return null;
      final n = int.tryParse(v);
      return n == null || n < 0 || n > 999 ? l10n.errorValidationFailed : null;
    }

    Widget scoreField(TextEditingController c, String team) => TextFormField(
          controller: c,
          decoration: InputDecoration(labelText: l10n.matchScoreOf(team)),
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          validator: scoreValidator,
        );

    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.viewInsetsOf(context).bottom),
      child: Form(
        key: _form,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Semantics(
                header: true,
                child: Text(l10n.matchEditScore, style: Theme.of(context).textTheme.titleLarge),
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<MatchStatus>(
                initialValue: _status,
                decoration: InputDecoration(labelText: l10n.matchStatusField),
                items: [
                  for (final s in MatchStatus.values)
                    DropdownMenuItem(
                      value: s,
                      child: Text(statusLabel(l10n, _withStatus(m, s))),
                    ),
                ],
                onChanged: (s) => setState(() => _status = s ?? _status),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(child: scoreField(_score1, m.team1.shortName)),
                  const SizedBox(width: 12),
                  Expanded(child: scoreField(_score2, m.team2.shortName)),
                ],
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _minute,
                decoration: InputDecoration(labelText: l10n.matchMinuteField),
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _period,
                maxLength: 20,
                decoration: InputDecoration(labelText: l10n.matchPeriodField, hintText: l10n.matchPeriodHint),
              ),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: _saving ? null : _save,
                child: _saving
                    ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                    : Text(l10n.save),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Copia mínima para reutilizar [statusLabel] con otro estado.
  static MatchView _withStatus(MatchView m, MatchStatus s) => MatchView(
        id: m.id,
        sportId: m.sportId,
        sportName: m.sportName,
        team1: m.team1,
        team2: m.team2,
        kickoffAt: m.kickoffAt,
        status: s,
        isManual: m.isManual,
        manualOverride: m.manualOverride,
        hasProvider: m.hasProvider,
        updatedAt: m.updatedAt,
        stale: m.stale,
      );
}
