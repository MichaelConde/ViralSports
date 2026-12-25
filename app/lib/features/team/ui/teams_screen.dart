import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/providers.dart';
import '../../../core/widgets/async_views.dart';
import '../../../core/widgets/team_avatar.dart';
import '../../../l10n/app_localizations.dart';
import '../team_providers.dart';
import 'follow_button.dart';

/// Deportes y equipos (RF-02) con búsqueda y equipos seguidos arriba.
class TeamsScreen extends ConsumerStatefulWidget {
  const TeamsScreen({super.key});

  @override
  ConsumerState<TeamsScreen> createState() => _TeamsScreenState();
}

class _TeamsScreenState extends ConsumerState<TeamsScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _query = '';
  String? _sport;

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _onSearch(String text) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      if (mounted) setState(() => _query = text);
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final sports = ref.watch(sportsProvider);
    final followed = ref.watch(followedTeamsProvider);
    final TeamsQuery query = (sport: _sport, q: _query);
    final teams = ref.watch(teamsListProvider(query));

    return Scaffold(
      appBar: AppBar(title: Text(l10n.navTeams)),
      body: ListView(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            child: TextField(
              controller: _search,
              onChanged: _onSearch,
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                labelText: l10n.teamsSearchHint,
                prefixIcon: const Icon(Icons.search),
              ),
            ),
          ),
          if (sports.value case final list?)
            SizedBox(
              height: 56,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text(l10n.teamsAllSports),
                      selected: _sport == null,
                      onSelected: (_) => setState(() => _sport = null),
                    ),
                  ),
                  for (final s in list)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: ChoiceChip(
                        label: Text(s.name),
                        selected: _sport == s.id,
                        onSelected: (_) => setState(() => _sport = s.id),
                      ),
                    ),
                ],
              ),
            ),
          if (followed.isNotEmpty && _query.isEmpty && _sport == null) ...[
            SectionHeader(l10n.teamsFollowed),
            for (final t in followed)
              ListTile(
                leading: TeamAvatar(shortName: t.shortName, primaryColor: t.primaryColor),
                title: Text(t.name),
                trailing: FollowButton(team: t, compact: true),
                onTap: () => context.push('/equipo/${t.slug}'),
              ),
            SectionHeader(l10n.teamsAll),
          ],
          AsyncValueView(
            value: teams,
            onRetry: () => ref.invalidate(teamsListProvider(query)),
            data: (list) => Column(
              children: [
                if (list.items.isEmpty) EmptyView(message: l10n.teamsEmpty, icon: Icons.search_off),
                for (final t in list.items)
                  ListTile(
                    leading: TeamAvatar(shortName: t.shortName, primaryColor: t.primaryColor, logoPath: t.logoPath),
                    title: Text(t.name),
                    subtitle: Text([t.sportName, ?t.city].join(' · ')),
                    trailing: FollowButton(team: t.toFollowed(), compact: true),
                    onTap: () => context.push('/equipo/${t.slug}'),
                  ),
                if (list.nextOffset != null)
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: OutlinedButton(
                      onPressed: list.loadingMore
                          ? null
                          : () => ref.read(teamsListProvider(query).notifier).loadMore().catchError(
                                (Object e) {
                                  if (context.mounted) showErrorSnack(context, e);
                                },
                              ),
                      child: Text(l10n.loadMore),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}
