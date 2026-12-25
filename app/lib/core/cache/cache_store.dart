/// Equipo seguido. Vive en el teléfono (también sin cuenta) y se manda a `/home?follow=`.
class FollowedTeam {
  const FollowedTeam({
    required this.id,
    required this.name,
    required this.shortName,
    required this.slug,
    required this.primaryColor,
    required this.sportId,
  });

  final String id;
  final String name;
  final String shortName;
  final String slug;
  final String primaryColor;
  final String sportId;

  @override
  bool operator ==(Object other) => other is FollowedTeam && other.id == id;

  @override
  int get hashCode => id.hashCode;
}

/// Copia guardada de una respuesta de la API.
class CacheEntry {
  const CacheEntry({required this.json, required this.savedAt});

  final String json;
  final DateTime savedAt;
}

/// Almacén local: respuestas de la API para leer sin red (RNF-06) y equipos seguidos.
///
/// La app usa [DriftCacheStore] (SQLite); las pruebas usan [MemoryCacheStore] para no depender
/// de la librería nativa de SQLite.
abstract interface class CacheStore {
  Future<CacheEntry?> read(String key);
  Future<void> write(String key, String json, DateTime savedAt);
  Future<List<FollowedTeam>> followedTeams();
  Future<void> follow(FollowedTeam team);
  Future<void> unfollow(String teamId);
  Future<void> close();
}

class MemoryCacheStore implements CacheStore {
  MemoryCacheStore({Map<String, CacheEntry>? entries, List<FollowedTeam>? followed})
      : entries = {...?entries},
        followed = [...?followed];

  final Map<String, CacheEntry> entries;
  final List<FollowedTeam> followed;

  @override
  Future<CacheEntry?> read(String key) async => entries[key];

  @override
  Future<void> write(String key, String json, DateTime savedAt) async =>
      entries[key] = CacheEntry(json: json, savedAt: savedAt);

  @override
  Future<List<FollowedTeam>> followedTeams() async => List.unmodifiable(followed);

  @override
  Future<void> follow(FollowedTeam team) async {
    followed
      ..removeWhere((t) => t.id == team.id)
      ..add(team);
  }

  @override
  Future<void> unfollow(String teamId) async => followed.removeWhere((t) => t.id == teamId);

  @override
  Future<void> close() async {}
}
