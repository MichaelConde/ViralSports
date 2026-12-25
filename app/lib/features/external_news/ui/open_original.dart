import 'package:url_launcher/url_launcher.dart';

/// Abre una URL en la web del medio, con su dirección, su diseño y su publicidad.
///
/// Se usa la pestaña del navegador del sistema (Custom Tabs en Android, SFSafariViewController
/// en iOS) y si no está disponible, el navegador. Nunca un WebView incrustado: el lector ve que
/// está en el sitio del medio.
Future<bool> openOriginal(Uri url) async {
  if (url.scheme != 'https' && url.scheme != 'http') return false;
  try {
    if (await launchUrl(url, mode: LaunchMode.inAppBrowserView)) return true;
  } on Object {
    // Sin pestaña del sistema: se intenta con el navegador.
  }
  try {
    return await launchUrl(url, mode: LaunchMode.externalApplication);
  } on Object {
    return false;
  }
}

/// Firma inyectable para pruebas.
typedef UrlOpener = Future<bool> Function(Uri url);
