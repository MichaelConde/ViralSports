import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:viralsports/features/external_news/data/external_article.dart';
import 'package:viralsports/features/external_news/ui/external_article_screen.dart';
import 'package:viralsports/features/external_news/ui/external_news_card.dart';
import 'package:viralsports/l10n/app_localizations.dart';

Map<String, dynamic> _json({String contentMode = 'snippet', String? excerpt = 'Un gol en el descuento.', String? body, String language = 'es'}) => {
      'id': '7d1c1d6e-0000-4000-8000-000000000001',
      'kind': 'external',
      'contentMode': contentMode,
      'title': 'El Atlético Ribera gana el derbi',
      'excerpt': excerpt,
      'body': body,
      'author': 'Ana Ruiz',
      'imageUrl': null,
      'language': language,
      'publishedAt': '2026-12-17T09:30:00.000Z',
      'originalUrl': 'https://diario-ejemplo.test/deportes/ribera-derbi',
      'source': {'slug': 'diario-ejemplo', 'name': 'Diario Ejemplo', 'homepageUrl': 'https://diario-ejemplo.test/'},
      'attribution': {
        'text': 'Fuente: Diario Ejemplo · Ana Ruiz',
        'licenseName': contentMode == 'full_text' ? 'CC BY 4.0' : null,
        'licenseUrl': contentMode == 'full_text' ? 'https://creativecommons.org/licenses/by/4.0/' : null,
        'modificationsAllowed': false,
      },
      'teams': [
        {'id': 't1', 'slug': 'atletico-ribera', 'name': 'Atlético Ribera'}
      ],
    };

Widget _wrap(Widget child) => MaterialApp(
      locale: const Locale('es'),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: Scaffold(body: child),
    );

void main() {
  testWidgets('la tarjeta muestra medio, atribución y enlace a la nota original', (tester) async {
    final opened = <Uri>[];
    await tester.pumpWidget(_wrap(ExternalNewsCard(
      article: ExternalArticle.fromJson(_json()),
      onOpenDetail: (_) {},
      openUrl: (u) async {
        opened.add(u);
        return true;
      },
    )));

    expect(find.text('Medio externo'), findsOneWidget);
    expect(find.text('Fuente: Diario Ejemplo · Ana Ruiz'), findsOneWidget);
    expect(find.text('Un gol en el descuento.'), findsOneWidget);

    await tester.tap(find.text('Leer en Diario Ejemplo'));
    await tester.pump();
    expect(opened, [Uri.parse('https://diario-ejemplo.test/deportes/ribera-derbi')]);
  });

  testWidgets('solo titular: tocar la tarjeta abre directamente la web del medio', (tester) async {
    final opened = <Uri>[];
    var detail = false;
    await tester.pumpWidget(_wrap(ExternalNewsCard(
      article: ExternalArticle.fromJson(_json(contentMode: 'link_only', excerpt: null)),
      onOpenDetail: (_) => detail = true,
      openUrl: (u) async {
        opened.add(u);
        return true;
      },
    )));
    await tester.tap(find.text('El Atlético Ribera gana el derbi'));
    await tester.pump();
    expect(detail, isFalse);
    expect(opened, hasLength(1));
  });

  testWidgets('con extracto, la pantalla avisa de que la nota completa está en el medio', (tester) async {
    await tester.pumpWidget(_wrap(ExternalArticleScreen(article: ExternalArticle.fromJson(_json()), openUrl: (_) async => true)));
    expect(find.text('Esto es un extracto. La nota completa está en Diario Ejemplo.'), findsOneWidget);
    expect(find.text('Leer la nota completa en Diario Ejemplo'), findsOneWidget);
  });

  testWidgets('con licencia de texto completo muestra cuerpo y licencia', (tester) async {
    final handle = tester.ensureSemantics();
    final opened = <Uri>[];
    final article = ExternalArticle.fromJson(_json(contentMode: 'full_text', body: 'Cuerpo licenciado.'));
    await tester.pumpWidget(_wrap(ExternalArticleScreen(
      article: article,
      openUrl: (u) async {
        opened.add(u);
        return true;
      },
    )));
    expect(find.text('Cuerpo licenciado.'), findsOneWidget);
    expect(find.textContaining('extracto'), findsNothing);

    // El botón de la licencia sigue siendo accesible para el lector de pantalla.
    expect(find.bySemanticsLabel('CC BY 4.0'), findsOneWidget);
    await tester.tap(find.text('CC BY 4.0'));
    await tester.pump();
    expect(opened, [Uri.parse('https://creativecommons.org/licenses/by/4.0/')]);
    handle.dispose();
  });

  testWidgets('un texto en otro idioma se marca y no se traduce', (tester) async {
    await tester.pumpWidget(_wrap(ExternalArticleScreen(article: ExternalArticle.fromJson(_json(language: 'en')), openUrl: (_) async => true)));
    expect(find.textContaining('Texto original en inglés'), findsOneWidget);
  });

  testWidgets('la atribución tiene etiqueta para el lector de pantalla (RNF-12)', (tester) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(_wrap(ExternalNewsCard(article: ExternalArticle.fromJson(_json()), onOpenDetail: (_) {}, openUrl: (_) async => true)));
    expect(find.bySemanticsLabel('Fuente de la noticia: Fuente: Diario Ejemplo · Ana Ruiz'), findsOneWidget);
    handle.dispose();
  });
}
