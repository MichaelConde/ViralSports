import '../../l10n/app_localizations.dart';
import '../api/api_exception.dart';

/// Texto en español para cualquier error. Nunca se muestra el `message` técnico del servidor.
String errorText(AppLocalizations l10n, Object? error) {
  if (error is! ApiException) return l10n.errorUnknown;
  return switch (error.code) {
    ApiException.network => l10n.errorNetwork,
    ApiException.timeout => l10n.errorTimeout,
    'VALIDATION_FAILED' => l10n.errorValidationFailed,
    'UNAUTHENTICATED' => l10n.errorUnauthenticated,
    'FORBIDDEN' => l10n.errorForbidden,
    'FORBIDDEN_TEAM' => l10n.errorForbiddenTeam,
    'NOT_FOUND' => l10n.errorNotFound,
    'CONFLICT' => l10n.errorConflict,
    'EMAIL_TAKEN' => l10n.errorEmailTaken,
    'DISPLAY_NAME_TAKEN' => l10n.errorDisplayNameTaken,
    'INVALID_CREDENTIALS' => l10n.errorInvalidCredentials,
    'INVALID_RESET_TOKEN' => l10n.errorInvalidResetToken,
    'EDIT_WINDOW_EXPIRED' => l10n.errorEditWindowExpired,
    'POST_TOO_SOON' => l10n.errorPostTooSoon,
    'POST_HOURLY_LIMIT' => l10n.errorPostHourlyLimit,
    'RATE_LIMITED' => error.retryAfter == null
        ? l10n.errorRateLimitedNoTime
        : l10n.errorRateLimited(error.retryAfter!.inSeconds),
    'PAYLOAD_TOO_LARGE' => l10n.errorPayloadTooLarge,
    'UNSUPPORTED_MEDIA' => l10n.errorUnsupportedMedia,
    'TOO_MANY_STREAMS' => l10n.errorTooManyStreams,
    'NOT_ACTIVATABLE' => l10n.errorNotActivatable,
    'INTERNAL' => l10n.errorInternal,
    _ => l10n.errorUnknown,
  };
}
