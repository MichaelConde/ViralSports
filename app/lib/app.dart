import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'core/providers.dart';
import 'core/router.dart';
import 'core/theme/app_theme.dart';
import 'features/account/session_controller.dart';
import 'l10n/app_localizations.dart';

class ViralSportsApp extends ConsumerStatefulWidget {
  const ViralSportsApp({super.key});

  @override
  ConsumerState<ViralSportsApp> createState() => _ViralSportsAppState();
}

class _ViralSportsAppState extends ConsumerState<ViralSportsApp> {
  final _messenger = GlobalKey<ScaffoldMessengerState>();
  StreamSubscription<void>? _expired;

  @override
  void initState() {
    super.initState();
    // Si el servidor rechaza el token guardado, se avisa una vez y se sigue como visitante.
    _expired = ref.read(tokenHolderProvider).onExpired.listen((_) {
      final ctx = _messenger.currentContext;
      if (ctx == null || !ctx.mounted) return;
      final text = AppLocalizations.of(ctx).sessionExpired;
      _messenger.currentState?.showSnackBar(SnackBar(content: Text(text)));
    });
    // Roles de editor al día sin bloquear el arranque (RNF-03).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(ref.read(sessionProvider.notifier).refresh());
    });
  }

  @override
  void dispose() {
    unawaited(_expired?.cancel());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp.router(
        onGenerateTitle: (context) => AppLocalizations.of(context).appTitle,
        debugShowCheckedModeBanner: false,
        theme: buildAppTheme(),
        locale: const Locale('es'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        scaffoldMessengerKey: _messenger,
        routerConfig: ref.watch(routerProvider),
      );
}
