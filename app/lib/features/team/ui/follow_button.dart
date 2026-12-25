import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/cache/cache_store.dart';
import '../../../core/providers.dart';
import '../../../l10n/app_localizations.dart';

/// Seguir o dejar de seguir un equipo (se guarda en el teléfono, RF-06).
class FollowButton extends ConsumerWidget {
  const FollowButton({super.key, required this.team, this.compact = false});

  final FollowedTeam team;

  /// Solo icono (listas). La etiqueta para el lector de pantalla se mantiene.
  final bool compact;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final following = ref.watch(followedTeamsProvider).any((t) => t.id == team.id);
    void toggle() => ref.read(followedTeamsProvider.notifier).toggle(team);
    final semantics = following ? l10n.unfollowSemantics(team.name) : l10n.followSemantics(team.name);

    if (compact) {
      return Semantics(
        container: true,
        button: true,
        onTap: toggle,
        toggled: following,
        label: semantics,
        excludeSemantics: true,
        child: IconButton(
          onPressed: toggle,
          icon: Icon(following ? Icons.star : Icons.star_outline),
          color: following ? Theme.of(context).colorScheme.secondary : null,
        ),
      );
    }
    // Nodo propio (no se funde con el nombre del equipo) y con su acción: excludeSemantics borra la del botón.
    return Semantics(
      container: true,
      button: true,
      onTap: toggle,
      toggled: following,
      label: semantics,
      excludeSemantics: true,
      child: following
          ? FilledButton.tonalIcon(onPressed: toggle, icon: const Icon(Icons.star), label: Text(l10n.following))
          : OutlinedButton.icon(onPressed: toggle, icon: const Icon(Icons.star_outline), label: Text(l10n.follow)),
    );
  }
}
