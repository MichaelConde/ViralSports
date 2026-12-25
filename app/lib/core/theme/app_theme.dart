import 'package:material_ui/material_ui.dart';

/// Colores de marca. Los estados nunca dependen solo del color: siempre llevan texto e icono (RNF-12).
abstract final class AppColors {
  static const navy = Color(0xFF0C1F3A);
  static const orange = Color(0xFFE0662B);
  static const live = Color(0xFFD62839);
  static const stale = Color(0xFF8A5A00);
  static const staleBackground = Color(0xFFFFF1D6);
}

ThemeData buildAppTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: AppColors.navy,
    primary: AppColors.navy,
    secondary: AppColors.orange,
    error: AppColors.live,
  );
  return ThemeData(
    colorScheme: scheme,
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.navy,
      foregroundColor: Colors.white,
      centerTitle: false,
    ),
    cardTheme: const CardThemeData(margin: EdgeInsets.symmetric(horizontal: 12, vertical: 6)),
    // Área táctil holgada en botones principales (RNF-12).
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(minimumSize: const Size(64, 48)),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(minimumSize: const Size(64, 48)),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
    ),
    materialTapTargetSize: MaterialTapTargetSize.padded,
    inputDecorationTheme: const InputDecorationTheme(border: OutlineInputBorder()),
  );
}
