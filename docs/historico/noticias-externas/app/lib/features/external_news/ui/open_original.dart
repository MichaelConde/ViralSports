import 'package:url_launcher/url_launcher.dart';

/// Abre la nota en la web del medio, con su URL, su diseño y su publicidad.
///
/// Se usa la pestaña del navegador del sistema (Custom Tabs en Android, SFSafariViewController
/// en iOS), no un WebView incrustado: el lector ve que está en el sitio del medio.
Future<bool> openOriginal(Uri url) async {
  if (url.scheme != 'https' && url.scheme != 'http') return false;
  if (await launchUrl(url, mode: LaunchMode.inAppBrowserView)) return true;
  return launchUrl(url, mode: LaunchMode.externalApplication);
}
