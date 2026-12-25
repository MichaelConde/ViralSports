import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/providers.dart';
import '../../../core/widgets/async_views.dart';
import '../../../core/widgets/banners.dart';
import '../../../core/widgets/team_avatar.dart';
import '../../../core/widgets/time_ago.dart';
import '../../../l10n/app_localizations.dart';
import '../../account/session_controller.dart';
import '../../external_news/ui/external_news_card.dart';
import '../../match/ui/match_tile.dart';
import '../../news/ui/news_tile.dart';
import '../team_models.dart';
import '../team_providers.dart';
import 'follow_button.dart';

/// Ficha de equipo (`/equipo/:id`, id o slug, RF-03) en una sola petición.
class TeamScreen extends ConsumerWidget {
  const TeamScreen({super.key, required this.teamKey});

  final String teamKey;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(teamDetailProvider(teamKey));
    return Scaffold(
      appBar: AppBar(title: Text(value.value?.data.team.name ?? '')),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(teamDetailProvider(teamKey)),
        child: AsyncValueView(
          value: value,
          onRetry: () => ref.invalidate(teamDetailProvider(teamKey)),
          data: (cached) => _TeamBody(
            detail: cached.data,
            offlineSince: cached.isOfflineCopy ? cached.savedAt : null,
          ),
        ),
      ),
    );
  }
}

class _TeamBody extends ConsumerWidget {
  const _TeamBody({required this.detail, this.offlineSince});

  final TeamDetail detail;
  final DateTime? offlineSince;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final team = detail.team;
    final user = ref.watch(sessionProvider);
    final isEditor = user?.isEditorOf(team.id) ?? false;
    final openUrl = ref.watch(urlOpenerProvider);

    return ListView(
      children: [
        if (offlineSince != null) OfflineBanner(savedAt: offlineSince!),
        if (detail.hasStaleMatch) const StaleBanner(),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              TeamAvatar(shortName: team.shortName, primaryColor: team.primaryColor, logoPath: team.logoPath, size: 64),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Semantics(header: true, child: Text(team.name, style: theme.textTheme.titleLarge)),
                    Text(
                      [team.sportName, ?team.city, ?team.country].join(' · '),
                      style: theme.textTheme.bodySmall,
                    ),
                    const SizedBox(height: 8),
                    FollowButton(team: team.toFollowed()),
                  ],
                ),
              ),
            ],
          ),
        ),
        if (isEditor)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: FilledButton.icon(
              onPressed: () => context.push('/editor/noticia?equipo=${team.id}'),
              icon: const Icon(Icons.edit),
              label: Text(l10n.teamWriteNews),
            ),
          ),
        if (detail.liveMatches.isNotEmpty) ...[
          SectionHeader(l10n.teamLive),
          for (final m in detail.liveMatches) MatchTile(match: m),
        ],
        SectionHeader(l10n.teamUpcoming),
        if (detail.upcomingMatches.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(l10n.teamNoUpcoming),
          )
        else
          for (final m in detail.upcomingMatches) MatchTile(match: m, showDay: true),
        if (detail.lastResult != null) ...[
          SectionHeader(l10n.teamLastResult),
          MatchTile(match: detail.lastResult!, showDay: true),
        ],
        SectionHeader(l10n.teamNews),
        if (detail.news.isEmpty)
          Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Text(l10n.teamNoNews))
        else
          for (final n in detail.news) NewsTile(news: n),
        if (detail.external.isNotEmpty) ...[
          SectionHeader(l10n.teamExternal),
          for (final a in detail.external)
            ExternalNewsCard(
              article: a,
              openUrl: openUrl,
              onOpenDetail: (a) => context.push('/externa/${a.id}', extra: a),
            ),
        ],
        if (detail.standings.isNotEmpty) ...[
          SectionHeader(l10n.teamStandings),
          for (final s in detail.standings) _StandingCard(standing: s),
        ],
        const Divider(height: 32),
        ListTile(
          leading: const Icon(Icons.groups_outlined),
          title: Text(l10n.teamRoster(detail.rosterSize)),
          enabled: detail.rosterSize > 0,
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _showRoster(context, team),
        ),
        ListTile(
          leading: const Icon(Icons.forum_outlined),
          title: Text(l10n.teamForum),
          subtitle: Row(
            children: [
              Text(l10n.teamForumSummary(detail.forumThreadCount)),
              if (detail.forumLastPostAt != null) ...[
                const Text(' · '),
                TimeAgoText(detail.forumLastPostAt!),
              ],
            ],
          ),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => context.push('/equipo/${team.id}/foro'),
        ),
        const SizedBox(height: 32),
      ],
    );
  }

  void _showRoster(BuildContext context, Team team) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.6,
        builder: (context, scroll) => _RosterSheet(teamId: team.id, scroll: scroll),
      ),
    );
  }
}

class _StandingCard extends StatelessWidget {
  const _StandingCard({required this.standing});

  final Standing standing;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final s = standing;
    Widget cell(String label, String value) => Expanded(
          child: Column(
            children: [
              Text(label, style: theme.textTheme.labelSmall),
              Text(value, style: theme.textTheme.titleSmall),
            ],
          ),
        );
    return Card(
      child: Semantics(
        container: true,
        label: l10n.standingsSemantics(
          s.competitionName,
          s.position?.toString() ?? '—',
          s.points?.toString() ?? '—',
          s.played,
        ),
        excludeSemantics: true,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('${s.competitionName} · ${s.season}', style: theme.textTheme.titleSmall),
              const SizedBox(height: 8),
              Row(
                children: [
                  cell(l10n.standingsPosition, s.position?.toString() ?? '—'),
                  cell(l10n.standingsPlayed, '${s.played}'),
                  cell(l10n.standingsWon, '${s.won}'),
                  cell(l10n.standingsDrawn, '${s.drawn}'),
                  cell(l10n.standingsLost, '${s.lost}'),
                  cell(l10n.standingsPoints, s.points?.toString() ?? '—'),
                ],
              ),
              if (s.source == 'editor')
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(l10n.standingsByEditor, style: theme.textTheme.bodySmall),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RosterSheet extends ConsumerWidget {
  const _RosterSheet({required this.teamId, required this.scroll});

  final String teamId;
  final ScrollController scroll;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final roster = ref.watch(rosterProvider(teamId));
    return AsyncValueView(
      value: roster,
      onRetry: () => ref.invalidate(rosterProvider(teamId)),
      data: (players) => ListView(
        controller: scroll,
        children: [
          SectionHeader(l10n.rosterTitle),
          for (final p in players)
            ListTile(
              leading: CircleAvatar(child: Text(p.shirtNumber?.toString() ?? '–')),
              title: Text(p.name),
              subtitle: Text([?p.position, ?p.nationality].join(' · ')),
              trailing: p.shirtNumber == null
                  ? null
                  : ExcludeSemantics(child: Text(l10n.rosterShirt(p.shirtNumber!))),
            ),
        ],
      ),
    );
  }
}
