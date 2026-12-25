import 'package:material_ui/material_ui.dart';

import '../../l10n/app_localizations.dart';
import '../theme/app_theme.dart';
import 'time_ago.dart';

/// "Sin conexión · datos de hace X": se está mostrando la copia guardada en el teléfono (RNF-06).
class OfflineBanner extends StatelessWidget {
  const OfflineBanner({super.key, required this.savedAt});

  final DateTime savedAt;

  @override
  Widget build(BuildContext context) => _Banner(
        icon: Icons.cloud_off,
        child: TimeAgoText(savedAt, builder: (l10n, age) => l10n.offlineBanner(age)),
      );
}

/// Aviso de dato viejo del marcador (RF-10). Se muestra el último valor, nunca una pantalla vacía.
class StaleBanner extends StatelessWidget {
  const StaleBanner({super.key});

  @override
  Widget build(BuildContext context) => _Banner(
        icon: Icons.warning_amber_rounded,
        child: Text(AppLocalizations.of(context).matchStaleWarning),
      );
}

class _Banner extends StatelessWidget {
  const _Banner({required this.icon, required this.child});

  final IconData icon;
  final Widget child;

  @override
  Widget build(BuildContext context) => Semantics(
        container: true,
        liveRegion: true,
        child: Container(
          width: double.infinity,
          color: AppColors.staleBackground,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            children: [
              ExcludeSemantics(child: Icon(icon, color: AppColors.stale, size: 20)),
              const SizedBox(width: 10),
              Expanded(
                child: DefaultTextStyle.merge(
                  style: const TextStyle(color: Color(0xFF3D2A00)),
                  child: child,
                ),
              ),
            ],
          ),
        ),
      );
}
