import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../features/account/session_controller.dart';
import '../features/account/ui/account_screen.dart';
import '../features/account/ui/auth_screens.dart';
import '../features/editor/moderation_screen.dart';
import '../features/editor/news_editor_screen.dart';
import '../features/external_news/data/external_article.dart';
import '../features/external_news/ui/external_article_screen.dart';
import '../features/external_news/ui/sources_screen.dart';
import '../features/forum/ui/forum_screen.dart';
import '../features/forum/ui/new_thread_screen.dart';
import '../features/forum/ui/thread_screen.dart';
import '../features/home/home_screen.dart';
import '../features/match/ui/match_screen.dart';
import '../features/match/ui/results_screen.dart';
import '../features/news/ui/news_screen.dart';
import '../features/team/ui/team_screen.dart';
import '../features/team/ui/teams_screen.dart';
import '../l10n/app_localizations.dart';
import 'widgets/async_views.dart';

/// Rutas que exigen sesión. El resto se lee sin cuenta (RF-19).
bool requiresSession(String path) => path.endsWith('/foro/nuevo') || path == '/editor/noticia' || path == '/moderacion';

/// Ruta a la que mandar a un visitante que intenta entrar en [location], o null si puede pasar.
String? sessionRedirect({required bool signedIn, required Uri location}) {
  if (signedIn || !requiresSession(location.path)) return null;
  return '/entrar?desde=${Uri.encodeComponent(location.toString())}';
}

final routerProvider = Provider<GoRouter>((ref) {
  final refresh = ValueNotifier<int>(0);
  // Solo al PERDER la sesión puede cambiar una redirección (quien tiene sesión nunca es redirigido).
  // Refrescar también al entrar volvía a crear la página `/entrar` abierta con push: el formulario
  // que acababa de entrar ya no estaba montado y quedaba encima uno vacío (visto en el emulador).
  ref.listen(sessionProvider, (previous, next) {
    if (previous != null && next == null) refresh.value++;
  });
  ref.onDispose(refresh.dispose);

  final router = GoRouter(
    initialLocation: '/',
    refreshListenable: refresh,
    redirect: (context, state) => sessionRedirect(signedIn: ref.read(sessionProvider) != null, location: state.uri),
    errorBuilder: (context, state) => Scaffold(
      appBar: AppBar(),
      body: EmptyView(message: AppLocalizations.of(context).errorNotFound, icon: Icons.explore_off),
    ),
    routes: [
      StatefulShellRoute.indexedStack(
        builder: (context, state, shell) => AppShell(shell: shell),
        branches: [
          StatefulShellBranch(
            routes: [GoRoute(path: '/', builder: (_, _) => const HomeScreen())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: '/resultados', builder: (_, _) => const ResultsScreen())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: '/equipos', builder: (_, _) => const TeamsScreen())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: '/cuenta', builder: (_, _) => const AccountScreen())],
          ),
        ],
      ),
      GoRoute(
        path: '/equipo/:id',
        builder: (_, state) => TeamScreen(teamKey: state.pathParameters['id']!),
        routes: [
          GoRoute(
            path: 'foro',
            builder: (_, state) => ForumScreen(teamId: state.pathParameters['id']!),
            routes: [
              GoRoute(
                path: 'nuevo',
                builder: (_, state) => NewThreadScreen(teamId: state.pathParameters['id']!),
              ),
            ],
          ),
        ],
      ),
      GoRoute(
        path: '/noticia/:id',
        builder: (_, state) => NewsScreen(newsId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/externa/:id',
        builder: (_, state) => ExternalArticleRoute(
          id: state.pathParameters['id']!,
          initial: state.extra is ExternalArticle ? state.extra! as ExternalArticle : null,
        ),
      ),
      GoRoute(path: '/fuentes', builder: (_, _) => const SourcesScreen()),
      GoRoute(
        path: '/partido/:id',
        builder: (_, state) => MatchScreen(matchId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/hilo/:id',
        builder: (_, state) => ThreadScreen(threadId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/editor/noticia',
        builder: (_, state) => NewsEditorScreen(teamId: state.uri.queryParameters['equipo']),
      ),
      GoRoute(path: '/moderacion', builder: (_, _) => const ModerationScreen()),
      GoRoute(
        path: '/entrar',
        builder: (_, state) => LoginScreen(from: state.uri.queryParameters['desde']),
      ),
      GoRoute(
        path: '/registro',
        builder: (_, state) => RegisterScreen(from: state.uri.queryParameters['desde']),
      ),
      GoRoute(
        path: '/recuperar',
        builder: (_, state) => RecoverScreen(token: state.uri.queryParameters['token']),
      ),
    ],
  );
  ref.onDispose(router.dispose);
  return router;
});

/// Barra inferior: Inicio, Resultados, Equipos, Cuenta.
class AppShell extends StatelessWidget {
  const AppShell({super.key, required this.shell});

  final StatefulNavigationShell shell;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      body: shell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: shell.currentIndex,
        onDestinationSelected: (i) => shell.goBranch(i, initialLocation: i == shell.currentIndex),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.home_outlined),
            selectedIcon: const Icon(Icons.home),
            label: l10n.navHome,
          ),
          NavigationDestination(
            icon: const Icon(Icons.scoreboard_outlined),
            selectedIcon: const Icon(Icons.scoreboard),
            label: l10n.navResults,
          ),
          NavigationDestination(
            icon: const Icon(Icons.shield_outlined),
            selectedIcon: const Icon(Icons.shield),
            label: l10n.navTeams,
          ),
          NavigationDestination(
            icon: const Icon(Icons.person_outline),
            selectedIcon: const Icon(Icons.person),
            label: l10n.navAccount,
          ),
        ],
      ),
    );
  }
}
