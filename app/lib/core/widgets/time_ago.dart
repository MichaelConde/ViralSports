import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../l10n/app_localizations.dart';
import '../format/formatters.dart';
import '../providers.dart';

/// Texto "hace X" que se actualiza solo cada 30 s mientras está en pantalla.
class TimeAgoText extends ConsumerStatefulWidget {
  const TimeAgoText(this.time, {super.key, this.builder, this.style});

  final DateTime time;

  /// Envuelve la expresión ("hace 5 min") en una frase, p. ej. "Actualizado hace 5 min".
  final String Function(AppLocalizations l10n, String age)? builder;
  final TextStyle? style;

  @override
  ConsumerState<TimeAgoText> createState() => _TimeAgoTextState();
}

class _TimeAgoTextState extends ConsumerState<TimeAgoText> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final now = ref.watch(clockProvider)();
    final age = timeAgo(l10n, widget.time, now: now);
    return Text(widget.builder?.call(l10n, age) ?? age, style: widget.style);
  }
}
