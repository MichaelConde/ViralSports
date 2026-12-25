import 'package:drift/drift.dart';
import 'package:drift_flutter/drift_flutter.dart';

import 'cache_store.dart';

/// Base de datos local con SQL escrito a mano (sin generación de código).
class AppDatabase extends GeneratedDatabase {
  AppDatabase(super.executor);

  /// Archivo `viralsports.sqlite` en la carpeta de datos de la app.
  factory AppDatabase.open() => AppDatabase(driftDatabase(name: 'viralsports'));

  @override
  Iterable<TableInfo<Table, Object?>> get allTables => const [];

  @override
  int get schemaVersion => 1;

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (m) async {
          await customStatement(
            'CREATE TABLE cached_responses ('
            ' key TEXT NOT NULL PRIMARY KEY,'
            ' json TEXT NOT NULL,'
            ' saved_at INTEGER NOT NULL)',
          );
          await customStatement(
            'CREATE TABLE followed_teams ('
            ' id TEXT NOT NULL PRIMARY KEY,'
            ' name TEXT NOT NULL,'
            ' short_name TEXT NOT NULL,'
            ' slug TEXT NOT NULL,'
            ' primary_color TEXT NOT NULL,'
            ' sport_id TEXT NOT NULL,'
            ' followed_at INTEGER NOT NULL)',
          );
        },
      );
}

class DriftCacheStore implements CacheStore {
  DriftCacheStore(this._db);

  final AppDatabase _db;

  /// Tope de respuestas guardadas: se borran las más antiguas.
  static const maxEntries = 300;

  @override
  Future<CacheEntry?> read(String key) async {
    final rows = await _db
        .customSelect(
          'SELECT json, saved_at FROM cached_responses WHERE key = ?',
          variables: [Variable.withString(key)],
        )
        .get();
    if (rows.isEmpty) return null;
    final row = rows.first;
    return CacheEntry(
      json: row.read<String>('json'),
      savedAt: DateTime.fromMillisecondsSinceEpoch(row.read<int>('saved_at'), isUtc: true),
    );
  }

  @override
  Future<void> write(String key, String json, DateTime savedAt) async {
    await _db.customStatement(
      'INSERT INTO cached_responses (key, json, saved_at) VALUES (?, ?, ?) '
      'ON CONFLICT(key) DO UPDATE SET json = excluded.json, saved_at = excluded.saved_at',
      [key, json, savedAt.toUtc().millisecondsSinceEpoch],
    );
    await _db.customStatement(
      'DELETE FROM cached_responses WHERE key NOT IN '
      '(SELECT key FROM cached_responses ORDER BY saved_at DESC LIMIT ?)',
      [maxEntries],
    );
  }

  @override
  Future<List<FollowedTeam>> followedTeams() async {
    final rows = await _db
        .customSelect(
          'SELECT id, name, short_name, slug, primary_color, sport_id '
          'FROM followed_teams ORDER BY followed_at',
        )
        .get();
    return rows
        .map(
          (r) => FollowedTeam(
            id: r.read<String>('id'),
            name: r.read<String>('name'),
            shortName: r.read<String>('short_name'),
            slug: r.read<String>('slug'),
            primaryColor: r.read<String>('primary_color'),
            sportId: r.read<String>('sport_id'),
          ),
        )
        .toList(growable: false);
  }

  @override
  Future<void> follow(FollowedTeam team) => _db.customStatement(
        'INSERT INTO followed_teams (id, name, short_name, slug, primary_color, sport_id, followed_at) '
        'VALUES (?, ?, ?, ?, ?, ?, ?) '
        'ON CONFLICT(id) DO UPDATE SET name = excluded.name, short_name = excluded.short_name, '
        'slug = excluded.slug, primary_color = excluded.primary_color',
        [
          team.id,
          team.name,
          team.shortName,
          team.slug,
          team.primaryColor,
          team.sportId,
          DateTime.now().millisecondsSinceEpoch,
        ],
      );

  @override
  Future<void> unfollow(String teamId) =>
      _db.customStatement('DELETE FROM followed_teams WHERE id = ?', [teamId]);

  @override
  Future<void> close() => _db.close();
}
