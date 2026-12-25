import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/async_views.dart';
import '../../../l10n/app_localizations.dart';
import '../session_controller.dart';
import 'validators.dart';

/// Tras entrar, vuelve a donde estaba el usuario (`?desde=`), solo si es una ruta interna.
void _goBack(BuildContext context, String? from) {
  if (from != null && from.startsWith('/') && !from.startsWith('//')) {
    context.go(from);
  } else if (context.canPop()) {
    context.pop();
  } else {
    context.go('/cuenta');
  }
}

class _SubmitButton extends StatelessWidget {
  const _SubmitButton({required this.label, required this.busy, required this.onPressed});

  final String label;
  final bool busy;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => FilledButton(
        onPressed: busy ? null : onPressed,
        child: busy
            ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
            : Text(label),
      );
}

/// Entrar (`/entrar`).
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key, this.from});

  final String? from;

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    try {
      await ref.read(sessionProvider.notifier).login(email: _email.text, password: _password.text);
      if (mounted) _goBack(context, widget.from);
    } on Object catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showErrorSnack(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final fromQuery = widget.from == null ? '' : '?desde=${Uri.encodeComponent(widget.from!)}';
    return Scaffold(
      appBar: AppBar(title: Text(l10n.login)),
      body: Form(
        key: _form,
        child: AutofillGroup(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              TextFormField(
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                autofillHints: const [AutofillHints.email],
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(labelText: l10n.emailField),
                validator: (v) => Validators.email(l10n, v),
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _password,
                obscureText: true,
                autofillHints: const [AutofillHints.password],
                onFieldSubmitted: (_) => _submit(),
                decoration: InputDecoration(labelText: l10n.passwordField),
                validator: (v) => Validators.required(l10n, v),
              ),
              const SizedBox(height: 20),
              _SubmitButton(label: l10n.login, busy: _busy, onPressed: _submit),
              TextButton(
                onPressed: () => context.push('/recuperar'),
                child: Text(l10n.forgotPassword),
              ),
              TextButton(
                onPressed: () => context.pushReplacement('/registro$fromQuery'),
                child: Text(l10n.noAccount),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Crear cuenta (`/registro`). El nombre visible es el que aparece en el foro (RF-17).
class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key, this.from});

  final String? from;

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _name = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    try {
      await ref.read(sessionProvider.notifier).register(
            email: _email.text,
            password: _password.text,
            displayName: _name.text,
          );
      if (mounted) _goBack(context, widget.from);
    } on Object catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showErrorSnack(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.register)),
      body: Form(
        key: _form,
        child: AutofillGroup(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              TextFormField(
                controller: _name,
                maxLength: 30,
                autofillHints: const [AutofillHints.nickname],
                decoration: InputDecoration(labelText: l10n.displayNameField, helperText: l10n.displayNameHelp),
                validator: (v) => Validators.displayName(l10n, v),
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                autofillHints: const [AutofillHints.email],
                decoration: InputDecoration(labelText: l10n.emailField),
                validator: (v) => Validators.email(l10n, v),
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _password,
                obscureText: true,
                autofillHints: const [AutofillHints.newPassword],
                decoration: InputDecoration(labelText: l10n.passwordField, helperText: l10n.passwordHelp),
                validator: (v) => Validators.newPassword(l10n, v),
              ),
              const SizedBox(height: 20),
              _SubmitButton(label: l10n.register, busy: _busy, onPressed: _submit),
              TextButton(onPressed: () => context.pushReplacement('/entrar'), child: Text(l10n.haveAccount)),
            ],
          ),
        ),
      ),
    );
  }
}

/// Recuperar contraseña (`/recuperar`, acepta `?token=`). El correo trae un código para pegar.
class RecoverScreen extends ConsumerStatefulWidget {
  const RecoverScreen({super.key, this.token});

  final String? token;

  @override
  ConsumerState<RecoverScreen> createState() => _RecoverScreenState();
}

class _RecoverScreenState extends ConsumerState<RecoverScreen> {
  final _emailForm = GlobalKey<FormState>();
  final _resetForm = GlobalKey<FormState>();
  final _email = TextEditingController();
  late final _code = TextEditingController(text: widget.token ?? '');
  final _password = TextEditingController();
  late bool _haveCode = widget.token != null;
  bool _busy = false;

  @override
  void dispose() {
    _email.dispose();
    _code.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _run(GlobalKey<FormState> form, Future<void> Function() action) async {
    if (!(form.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    try {
      await action();
    } on Object catch (e) {
      if (mounted) showErrorSnack(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final session = ref.read(sessionProvider.notifier);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.recoverTitle)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (!_haveCode)
            Form(
              key: _emailForm,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(l10n.recoverIntro),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _email,
                    keyboardType: TextInputType.emailAddress,
                    decoration: InputDecoration(labelText: l10n.emailField),
                    validator: (v) => Validators.email(l10n, v),
                  ),
                  const SizedBox(height: 16),
                  _SubmitButton(
                    label: l10n.recoverSend,
                    busy: _busy,
                    onPressed: () => _run(_emailForm, () async {
                      await session.requestPasswordReset(_email.text);
                      if (!context.mounted) return;
                      showSnack(context, l10n.recoverSent);
                      setState(() => _haveCode = true);
                    }),
                  ),
                  TextButton(onPressed: () => setState(() => _haveCode = true), child: Text(l10n.recoverHaveCode)),
                ],
              ),
            )
          else
            Form(
              key: _resetForm,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextFormField(
                    controller: _code,
                    decoration: InputDecoration(labelText: l10n.recoverCodeField),
                    validator: (v) => Validators.required(l10n, v),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _password,
                    obscureText: true,
                    autofillHints: const [AutofillHints.newPassword],
                    decoration: InputDecoration(labelText: l10n.recoverNewPassword, helperText: l10n.passwordHelp),
                    validator: (v) => Validators.newPassword(l10n, v),
                  ),
                  const SizedBox(height: 16),
                  _SubmitButton(
                    label: l10n.recoverSubmit,
                    busy: _busy,
                    onPressed: () => _run(_resetForm, () async {
                      await session.resetPassword(code: _code.text, newPassword: _password.text);
                      if (!context.mounted) return;
                      showSnack(context, l10n.recoverDone);
                      context.go('/entrar');
                    }),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
