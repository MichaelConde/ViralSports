import 'package:flutter_test/flutter_test.dart';
import 'package:viralsports/features/external_news/data/external_article.dart';
import 'package:viralsports/features/external_news/ui/external_article_screen.dart';
import 'package:viralsports/features/external_news/ui/external_news_card.dart';

import '../../helpers.dart';

/// Portadas de `docs/historico/noticias-externas/app/test` (ADR-002): siempre la fuente visible, solo lo que
/// permite la licencia y el enlace a la nota original.
void main() {
  final original = Uri.parse('https://diario-ejemplo.test/deportes/demo-1');

  testWidgets('la tarjeta muestra medio, atribución y enlace a la nota original', (tester) async {
    final opened = <Uri>[];
    await tester.pumpWidget(
      wrapLocalized(
        ExternalNewsCard(
          article: ExternalArticle.fromJson(externalJson(excerpt: 'Un gol en el descuento.')),
          onOpenDetail: (_) {},
          openUrl: (u) async {
            opened.add(u);
            return true;
          },
        ),
      ),
    );

    expect(find.text('Medio externo'), findsOneWidget);
    expect(find.text('Diario Ejemplo (ficticio)'), findsOneWidget);
    expect(find.text('Fuente: Diario Ejemplo (ficticio) · Ana Ruiz'), findsOneWidget);
    expect(find.text('Un gol en el descuento.'), findsOneWidget);

    await tester.tap(find.text('Leer en Diario Ejemplo (ficticio)'));
    await tester.pump();
    expect(opened, [original]);
  });

  testWidgets('con extracto, tocar la tarjeta abre la lectura dentro de la app', (tester) async {
    ExternalArticle? detail;
    final opened = <Uri>[];
    await tester.pumpWidget(
      wrapLocalized(
        ExternalNewsCard(
          article: ExternalArticle.fromJson(externalJson()),
          onOpenDetail: (a) => detail = a,
          openUrl: (u) async {
            opened.add(u);
            return true;
          },
        ),
      ),
    );
    await tester.tap(find.text('El Atlético Ribera llega al derbi como líder'));
    await tester.pump();
    expect(detail?.id, 'e-1');
    expect(opened, isEmpty);
  });

  testWidgets('solo titular: tocar la tarjeta abre directamente la web del medio (RF-22)', (tester) async {
    final opened = <Uri>[];
    var detail = false;
    await tester.pumpWidget(
      wrapLocalized(
        ExternalNewsCard(
          article: ExternalArticle.fromJson(externalJson(contentMode: 'link_only', excerpt: null)),
          onOpenDetail: (_) => detail = true,
          openUrl: (u) async {
            opened.add(u);
            return true;
          },
        ),
      ),
    );
    await tester.tap(find.text('El Atlético Ribera llega al derbi como líder'));
    await tester.pump();
    expect(detail, isFalse);
    expect(opened, [original]);
  });

  testWidgets('si no se puede abrir el navegador, se avisa en español', (tester) async {
    await tester.pumpWidget(
      wrapLocalized(
        ExternalNewsCard(
          article: ExternalArticle.fromJson(externalJson()),
          onOpenDetail: (_) {},
          openUrl: (_) async => false,
        ),
      ),
    );
    await tester.tap(find.text('Leer en Diario Ejemplo (ficticio)'));
    await tester.pump();
    expect(find.text('No se pudo abrir la nota original. Inténtalo de nuevo.'), findsOneWidget);
  });

  testWidgets('con extracto, la pantalla avisa de que la nota completa está en el medio', (tester) async {
    await tester.pumpWidget(
      wrapLocalized(ExternalArticleScreen(article: ExternalArticle.fromJson(externalJson()), openUrl: (_) async => true)),
    );
    expect(find.text('Esto es un extracto. La nota completa está en Diario Ejemplo (ficticio).'), findsOneWidget);
    expect(find.text('Leer la nota completa en Diario Ejemplo (ficticio)'), findsOneWidget);
  });

  testWidgets('solo titular: la pantalla lo explica y ofrece la web del medio', (tester) async {
    final opened = <Uri>[];
    await tester.pumpWidget(
      wrapLocalized(
        ExternalArticleScreen(
          article: ExternalArticle.fromJson(externalJson(contentMode: 'link_only', excerpt: null)),
          openUrl: (u) async {
            opened.add(u);
            return true;
          },
        ),
      ),
    );
    expect(
      find.text('Diario Ejemplo (ficticio) solo permite mostrar el titular. Lee la nota en su web.'),
      findsOneWidget,
    );
    await tester.tap(find.text('Leer la nota completa en Diario Ejemplo (ficticio)'));
    await tester.pump();
    expect(opened, [original]);
  });

  testWidgets('con licencia de texto completo muestra cuerpo y licencia', (tester) async {
    final handle = tester.ensureSemantics();
    final opened = <Uri>[];
    final article = ExternalArticle.fromJson(externalJson(contentMode: 'full_text', body: 'Cuerpo licenciado.'));
    await tester.pumpWidget(
      wrapLocalized(
        ExternalArticleScreen(
          article: article,
          openUrl: (u) async {
            opened.add(u);
            return true;
          },
        ),
      ),
    );
    expect(find.text('Cuerpo licenciado.'), findsOneWidget);
    expect(find.textContaining('extracto'), findsNothing);
    // La atribución sigue visible también con texto completo.
    expect(find.text('Fuente: Diario Ejemplo (ficticio) · Ana Ruiz'), findsOneWidget);

    // El botón de la licencia sigue siendo accesible para el lector de pantalla.
    expect(find.bySemanticsLabel('CC BY 4.0'), findsOneWidget);
    await tester.tap(find.text('CC BY 4.0'));
    await tester.pump();
    expect(opened, [Uri.parse('https://creativecommons.org/licenses/by/4.0/')]);
    handle.dispose();
  });

  testWidgets('un texto en otro idioma se marca y no se traduce', (tester) async {
    await tester.pumpWidget(
      wrapLocalized(
        ExternalArticleScreen(
          article: ExternalArticle.fromJson(externalJson(language: 'en')),
          openUrl: (_) async => true,
        ),
      ),
    );
    expect(find.textContaining('Texto original en inglés'), findsOneWidget);
  });

  testWidgets('la atribución tiene etiqueta para el lector de pantalla (RNF-12)', (tester) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(
      wrapLocalized(
        ExternalNewsCard(
          article: ExternalArticle.fromJson(externalJson()),
          onOpenDetail: (_) {},
          openUrl: (_) async => true,
        ),
      ),
    );
    // La tarjeta es un único elemento tocable: el lector la anuncia entera y la atribución va
    // dentro de esa etiqueta. El botón «Leer en…» sigue siendo un botón aparte.
    final attribution = RegExp(RegExp.escape('Fuente de la noticia: Fuente: Diario Ejemplo (ficticio) · Ana Ruiz'));
    expect(find.bySemanticsLabel(attribution), findsOneWidget);
    expect(find.bySemanticsLabel('Leer en Diario Ejemplo (ficticio)'), findsOneWidget);
    handle.dispose();
  });
}
