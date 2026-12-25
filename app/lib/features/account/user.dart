import '../../core/json.dart';

class EditorTeam {
  const EditorTeam({required this.id, required this.name, required this.shortName, required this.sportId});

  factory EditorTeam.fromJson(Json j) => EditorTeam(
        id: j.str('id'),
        name: j.str('name'),
        shortName: j.str('shortName'),
        sportId: j.str('sportId'),
      );

  final String id;
  final String name;
  final String shortName;
  final String sportId;

  Json toJson() => {'id': id, 'name': name, 'shortName': shortName, 'sportId': sportId};
}

/// Usuario con sesión (`GET /me`). El rol de editor va por equipo.
class AppUser {
  const AppUser({
    required this.id,
    required this.displayName,
    required this.isAdmin,
    required this.createdAt,
    this.email,
    this.editorTeams = const [],
  });

  factory AppUser.fromJson(Json j) => AppUser(
        id: j.str('id'),
        email: j.strOrNull('email'),
        displayName: j.str('displayName'),
        isAdmin: j.str('role') == 'admin',
        createdAt: j.date('createdAt'),
        editorTeams: j.list('editorTeams', EditorTeam.fromJson),
      );

  final String id;
  final String? email;
  final String displayName;
  final bool isAdmin;
  final DateTime createdAt;
  final List<EditorTeam> editorTeams;

  bool get isEditor => editorTeams.isNotEmpty;

  /// Un editor solo actúa sobre SUS equipos; el administrador no es un editor con más botones.
  bool isEditorOf(String teamId) => editorTeams.any((t) => t.id == teamId);

  /// Cola de reportes: editores (de sus equipos) y administración (global).
  bool get canModerate => isAdmin || isEditor;

  Json toJson() => {
        'id': id,
        'email': email,
        'displayName': displayName,
        'role': isAdmin ? 'admin' : 'user',
        'createdAt': createdAt.toUtc().toIso8601String(),
        'editorTeams': [for (final t in editorTeams) t.toJson()],
      };
}
