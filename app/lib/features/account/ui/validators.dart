import '../../../l10n/app_localizations.dart';

/// Validaciones de formulario en el cliente. Coinciden con las del servidor, que es quien decide.
abstract final class Validators {
  static final _email = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');
  static final _displayName = RegExp(r'^[\p{L}\p{N}][\p{L}\p{N} ._-]*$', unicode: true);

  static String? email(AppLocalizations l10n, String? v) =>
      _email.hasMatch(v?.trim() ?? '') ? null : l10n.validationEmail;

  static String? newPassword(AppLocalizations l10n, String? v) =>
      (v?.length ?? 0) >= 10 ? null : l10n.validationPassword;

  static String? required(AppLocalizations l10n, String? v) =>
      (v?.trim().isEmpty ?? true) ? l10n.validationRequired : null;

  static String? displayName(AppLocalizations l10n, String? v) {
    final name = v?.trim() ?? '';
    if (name.length < 3 || name.length > 30) return l10n.validationLength(3, 30);
    return _displayName.hasMatch(name) ? null : l10n.errorValidationFailed;
  }

  static String? length(AppLocalizations l10n, String? v, int min, int max) {
    final n = v?.trim().length ?? 0;
    if (min > 0 && n < min) return l10n.validationLength(min, max);
    return n > max ? l10n.validationMax(max) : null;
  }

  /// Enlace http(s) completo, o vacío.
  static String? optionalUrl(AppLocalizations l10n, String? v) {
    final text = v?.trim() ?? '';
    if (text.isEmpty) return null;
    final uri = Uri.tryParse(text);
    final ok = uri != null && (uri.scheme == 'https' || uri.scheme == 'http') && uri.host.isNotEmpty;
    return ok ? null : l10n.validationUrl;
  }
}
