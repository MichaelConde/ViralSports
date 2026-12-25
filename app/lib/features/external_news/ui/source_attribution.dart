import 'package:material_ui/material_ui.dart';

import '../../../l10n/app_localizations.dart';
import '../data/external_article.dart';

/// Bloque de atribución: medio, autor y licencia. No se puede ocultar ni sustituir.
///
/// El texto lleva una etiqueta propia para el lector de pantalla; el botón de la licencia
/// queda fuera de esa etiqueta para que siga siendo accesible con TalkBack y VoiceOver.
class SourceAttribution extends StatelessWidget {
  const SourceAttribution({super.key, required this.article, this.onOpenLicense});

  final ExternalArticle article;
  final ValueChanged<Uri>? onOpenLicense;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final licenseName = article.attribution.licenseName;
    final licenseUrl = article.attribution.licenseUrl;
    return Row(
      children: [
        ExcludeSemantics(child: Icon(Icons.public, size: 16, color: theme.colorScheme.onSurfaceVariant)),
        const SizedBox(width: 6),
        Flexible(
          child: Semantics(
            label: l10n.externalAttributionSemantics(article.attribution.text),
            excludeSemantics: true,
            child: Text(
              article.attribution.text,
              style: theme.textTheme.labelMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ),
        if (licenseName != null && licenseUrl != null) ...[
          const SizedBox(width: 8),
          TextButton(
            onPressed: onOpenLicense == null ? null : () => onOpenLicense!(licenseUrl),
            child: Text(licenseName),
          ),
        ],
      ],
    );
  }
}
