import '../../core/json.dart';

/// Autor de un hilo o mensaje. `null` en la API = cuenta borrada → «Usuario eliminado».
class ForumAuthor {
  const ForumAuthor({required this.id, required this.displayName});

  static ForumAuthor? fromJson(Json? j) =>
      j == null ? null : ForumAuthor(id: j.str('id'), displayName: j.strOrNull('displayName') ?? '');

  final String id;
  final String displayName;
}

class ForumThread {
  const ForumThread({
    required this.id,
    required this.teamId,
    required this.title,
    required this.pinned,
    required this.hidden,
    required this.postCount,
    required this.lastPostAt,
    required this.createdAt,
    this.author,
  });

  factory ForumThread.fromJson(Json j) => ForumThread(
        id: j.str('id'),
        teamId: j.str('teamId'),
        title: j.str('title'),
        pinned: j.boolean('pinned'),
        hidden: j.boolean('hidden'),
        postCount: j.integer('postCount'),
        lastPostAt: j.date('lastPostAt'),
        createdAt: j.date('createdAt'),
        author: ForumAuthor.fromJson(j.objOrNull('author')),
      );

  final String id;
  final String teamId;
  final String title;
  final bool pinned;
  final bool hidden;
  final int postCount;
  final DateTime lastPostAt;
  final DateTime createdAt;
  final ForumAuthor? author;
}

class ThreadsPage {
  const ThreadsPage({required this.pinned, required this.items, this.nextCursor});

  factory ThreadsPage.fromJson(Json j) => ThreadsPage(
        pinned: j.list('pinned', ForumThread.fromJson),
        items: j.list('items', ForumThread.fromJson),
        nextCursor: j.strOrNull('nextCursor'),
      );

  final List<ForumThread> pinned;
  final List<ForumThread> items;
  final String? nextCursor;
}

enum PostState { visible, hidden, deleted }

class ForumPost {
  const ForumPost({
    required this.id,
    required this.threadId,
    required this.state,
    required this.createdAt,
    required this.editableUntil,
    this.body,
    this.editedAt,
    this.author,
  });

  factory ForumPost.fromJson(Json j) => ForumPost(
        id: j.str('id'),
        threadId: j.str('threadId'),
        state: switch (j.str('state')) {
          'hidden' => PostState.hidden,
          'deleted' => PostState.deleted,
          _ => PostState.visible,
        },
        body: j.strOrNull('body'),
        createdAt: j.date('createdAt'),
        editedAt: j.dateOrNull('editedAt'),
        editableUntil: j.date('editableUntil'),
        author: ForumAuthor.fromJson(j.objOrNull('author')),
      );

  final String id;
  final String threadId;
  final PostState state;

  /// Texto plano. Se pinta con `Text`, nunca como HTML.
  final String? body;
  final DateTime createdAt;
  final DateTime? editedAt;
  final DateTime editableUntil;
  final ForumAuthor? author;

  /// RF-14: el autor edita o borra durante 15 minutos. El servidor manda el límite.
  bool canAuthorChange(String? userId, DateTime now) =>
      userId != null &&
      author?.id == userId &&
      state == PostState.visible &&
      now.isBefore(editableUntil);

  ForumPost copyWith({PostState? state, String? body, DateTime? editedAt}) => ForumPost(
        id: id,
        threadId: threadId,
        state: state ?? this.state,
        body: body ?? this.body,
        createdAt: createdAt,
        editedAt: editedAt ?? this.editedAt,
        editableUntil: editableUntil,
        author: author,
      );
}

class PostsPage {
  const PostsPage({required this.items, this.nextCursor});

  factory PostsPage.fromJson(Json j) =>
      PostsPage(items: j.list('items', ForumPost.fromJson), nextCursor: j.strOrNull('nextCursor'));

  final List<ForumPost> items;
  final String? nextCursor;
}

/// Reporte de la cola de moderación (RF-16).
class ForumReport {
  const ForumReport({
    required this.id,
    required this.reason,
    required this.createdAt,
    required this.teamId,
    required this.teamName,
    required this.threadId,
    required this.threadTitle,
    required this.postId,
    required this.postHidden,
    this.note,
    this.reporterName,
    this.postBody,
    this.postAuthorName,
  });

  factory ForumReport.fromJson(Json j) {
    final team = j.obj('team');
    final thread = j.obj('thread');
    final post = j.obj('post');
    return ForumReport(
      id: j.str('id'),
      reason: j.str('reason'),
      note: j.strOrNull('note'),
      createdAt: j.date('createdAt'),
      reporterName: j.strOrNull('reporterName'),
      teamId: team.str('id'),
      teamName: team.str('name'),
      threadId: thread.str('id'),
      threadTitle: thread.str('title'),
      postId: post.str('id'),
      postBody: post.strOrNull('body'),
      postHidden: post.boolean('hidden'),
      postAuthorName: post.strOrNull('authorName'),
    );
  }

  final String id;
  final String reason;
  final String? note;
  final DateTime createdAt;
  final String? reporterName;
  final String teamId;
  final String teamName;
  final String threadId;
  final String threadTitle;
  final String postId;
  final String? postBody;
  final bool postHidden;
  final String? postAuthorName;
}
