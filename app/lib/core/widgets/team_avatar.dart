import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../providers.dart';

/// `#RRGGBB` → Color. Si el valor no es válido, azul de la marca.
Color parseTeamColor(String hex) {
  final clean = hex.replaceFirst('#', '');
  final value = int.tryParse(clean.length == 6 ? 'FF$clean' : clean, radix: 16);
  return value == null ? const Color(0xFF0C1F3A) : Color(value);
}

/// Escudo del equipo: el logo subido por un editor o un círculo con su color e iniciales.
/// Decorativo: el nombre del equipo siempre va en texto al lado.
class TeamAvatar extends ConsumerWidget {
  const TeamAvatar({
    super.key,
    required this.shortName,
    required this.primaryColor,
    this.logoPath,
    this.size = 36,
  });

  final String shortName;
  final String primaryColor;
  final String? logoPath;
  final double size;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final color = parseTeamColor(primaryColor);
    final initials = shortName.length <= 3 ? shortName : shortName.substring(0, 3);
    final fallback = CircleAvatar(
      radius: size / 2,
      backgroundColor: color,
      child: Text(
        initials.toUpperCase(),
        style: TextStyle(
          color: color.computeLuminance() > 0.5 ? Colors.black : Colors.white,
          fontSize: size * 0.32,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
    final logo = ref.watch(configProvider).media(logoPath);
    return ExcludeSemantics(
      child: SizedBox.square(
        dimension: size,
        child: logo == null
            ? fallback
            : ClipOval(
                child: Image.network(
                  logo.toString(),
                  width: size,
                  height: size,
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => fallback,
                ),
              ),
      ),
    );
  }
}
