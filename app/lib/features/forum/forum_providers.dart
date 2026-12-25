import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/json.dart';
import '../../core/providers.dart';
import '../account/session_controller.dart';
import 'forum_models.dart';

class ThreadsState {
  const ThreadsState({required this.pinned, required this.items, this.nextCursor, this.loadingMore = false});

  final List<ForumThread> pinned;
  final List<ForumThread> items;
  final String? nextCursor;
  final bool loadingMore;

  bool get isEmpty => pinned.isEmpty && items.isEmpty;
}

/// Hilos del foro de un equipo (RF-12: lectura libre).
final threadsProvider =
    AsyncNotifierProvider.autoDispose.family<ThreadsController, ThreadsState, String>(ThreadsController.new);

class ThreadsController extends AsyncNotifier<ThreadsState> {
  ThreadsController(this.teamId);

  final String teamId;

  Future<ThreadsPage> _fetch(String? cursor) async => ThreadsPage.fromJson(
        await ref.read(apiClientProvider).getJson(
          '/teams/$teamId/forum/threads',
          query: {'cursor': ?cursor},
        ),
      );

  @override
  Future<ThreadsState> build() async {
    // Con sesión de editor la API también devuelve hilos ocultos: se recarga al cambiar de sesión.
    ref.watch(sessionProvider);
    final page = await _fetch(null);
    return ThreadsState(pinned: page.pinned, items: page.items, nextCursor: page.nextCursor);
  }

  Future<void> loadMore() async {
    final current = state.value;
    if (current == null || current.nextCursor == null || current.loadingMore) return;
    state = AsyncData(
      ThreadsState(pinned: current.pinned, items: current.items, nextCursor: current.nextCursor, loadingMore: true),
    );
    try {
      final page = await _fetch(current.nextCursor);
      if (!ref.mounted) return;
      state = AsyncData(
        ThreadsState(pinned: current.pinned, items: [...current.items, ...page.items], nextCursor: page.nextCursor),
      );
    } on Object {
      if (ref.mounted) state = AsyncData(current);
      rethrow;
    }
  }

  /// RF-13: publicar exige cuenta. Devuelve el hilo creado.
  Future<ForumThread> create({required String title, required String body}) async {
    final json = asJson(
      await ref.read(apiClientProvider).post(
        '/teams/$teamId/forum/threads',
        body: {'title': title.trim(), 'body': body.trim()},
      ),
    );
    final thread = ForumThread.fromJson(json);
    ref.invalidateSelf();
    return thread;
  }
}

class ThreadState {
  const ThreadState({required this.thread, required this.posts, this.nextCursor, this.loadingMore = false});

  final ForumThread thread;
  final List<ForumPost> posts;
  final String? nextCursor;
  final bool loadingMore;

  ThreadState copyWith({ForumThread? thread, List<ForumPost>? posts, String? nextCursor, bool? loadingMore}) =>
      ThreadState(
        thread: thread ?? this.thread,
        posts: posts ?? this.posts,
        nextCursor: nextCursor ?? this.nextCursor,
        loadingMore: loadingMore ?? this.loadingMore,
      );
}

/// Un hilo con sus mensajes, en orden cronológico.
final threadProvider =
    AsyncNotifierProvider.autoDispose.family<ThreadController, ThreadState, String>(ThreadController.new);

class ThreadController extends AsyncNotifier<ThreadState> {
  ThreadController(this.threadId);

  final String threadId;

  Future<PostsPage> _fetchPosts(String? cursor) async => PostsPage.fromJson(
        await ref.read(apiClientProvider).getJson('/forum/threads/$threadId/posts', query: {'cursor': ?cursor}),
      );

  Future<ForumThread> _fetchThread() async =>
      ForumThread.fromJson(await ref.read(apiClientProvider).getJson('/forum/threads/$threadId'));

  @override
  Future<ThreadState> build() async {
    ref.watch(sessionProvider);
    final (thread, page) = await (_fetchThread(), _fetchPosts(null)).wait;
    return ThreadState(thread: thread, posts: page.items, nextCursor: page.nextCursor);
  }

  Future<void> loadMore() async {
    final current = state.value;
    if (current == null || current.nextCursor == null || current.loadingMore) return;
    state = AsyncData(current.copyWith(loadingMore: true));
    try {
      final page = await _fetchPosts(current.nextCursor);
      if (!ref.mounted) return;
      state = AsyncData(
        ThreadState(thread: current.thread, posts: [...current.posts, ...page.items], nextCursor: page.nextCursor),
      );
    } on Object {
      if (ref.mounted) state = AsyncData(current);
      rethrow;
    }
  }

  void _replacePost(ForumPost post) {
    final current = state.value;
    if (current == null || !ref.mounted) return;
    state = AsyncData(current.copyWith(posts: [for (final p in current.posts) p.id == post.id ? post : p]));
  }

  ForumPost? _post(String id) => state.value?.posts.where((p) => p.id == id).firstOrNull;

  /// Responde en el hilo. El mensaje nuevo aparece al final sin recargar.
  Future<void> reply(String body) async {
    final json = asJson(
      await ref.read(apiClientProvider).post('/forum/threads/$threadId/posts', body: {'body': body.trim()}),
    );
    final post = ForumPost.fromJson(json);
    final current = state.value;
    if (current == null || !ref.mounted) return;
    // Si quedan páginas sin cargar, el mensaje llegará con ellas; si no, se añade ya.
    if (current.nextCursor == null) {
      state = AsyncData(
        current.copyWith(
          posts: [...current.posts, post],
          thread: ForumThread(
            id: current.thread.id,
            teamId: current.thread.teamId,
            title: current.thread.title,
            pinned: current.thread.pinned,
            hidden: current.thread.hidden,
            postCount: current.thread.postCount + 1,
            lastPostAt: post.createdAt,
            createdAt: current.thread.createdAt,
            author: current.thread.author,
          ),
        ),
      );
    }
  }

  /// RF-14: el autor edita durante 15 minutos (el servidor manda `EDIT_WINDOW_EXPIRED` si no).
  Future<void> edit(String postId, String body) async {
    final json = asJson(await ref.read(apiClientProvider).patch('/forum/posts/$postId', body: {'body': body.trim()}));
    _replacePost(ForumPost.fromJson(json));
  }

  Future<void> deletePost(String postId) async {
    await ref.read(apiClientProvider).delete('/forum/posts/$postId');
    final post = _post(postId);
    if (post != null) _replacePost(post.copyWith(state: PostState.deleted));
  }

  /// RF-16: cualquier usuario con cuenta reporta un mensaje.
  Future<void> report(String postId, {required String reason, String? note}) async {
    await ref.read(apiClientProvider).post(
      '/forum/posts/$postId/report',
      body: {'reason': reason, if (note != null && note.trim().isNotEmpty) 'note': note.trim()},
    );
  }

  /// RF-15: el editor del equipo oculta o restaura un mensaje.
  Future<void> setPostHidden(String postId, {required bool hidden}) async {
    await ref.read(apiClientProvider).post('/forum/posts/$postId/${hidden ? 'hide' : 'restore'}');
    final post = _post(postId);
    if (post != null) _replacePost(post.copyWith(state: hidden ? PostState.hidden : PostState.visible));
  }

  Future<void> setPinned({required bool pinned}) async {
    await ref.read(apiClientProvider).post('/forum/threads/$threadId/pin', body: {'pinned': pinned});
    await _reloadThread();
  }

  Future<void> setThreadHidden({required bool hidden}) async {
    await ref.read(apiClientProvider).post('/forum/threads/$threadId/${hidden ? 'hide' : 'restore'}');
    await _reloadThread();
  }

  Future<void> _reloadThread() async {
    final thread = await _fetchThread();
    final current = state.value;
    if (current != null && ref.mounted) state = AsyncData(current.copyWith(thread: thread));
  }
}

/// Cola de reportes (RF-16): el editor ve los de sus equipos; la administración, todos.
final reportsProvider = AsyncNotifierProvider.autoDispose<ReportsController, List<ForumReport>>(ReportsController.new);

class ReportsController extends AsyncNotifier<List<ForumReport>> {
  @override
  Future<List<ForumReport>> build() async {
    ref.watch(sessionProvider);
    final json = await ref.read(apiClientProvider).getJson('/moderation/reports', query: {'status': 'open'});
    return json.list('items', ForumReport.fromJson);
  }

  Future<void> resolve(String reportId, {required bool hide}) async {
    await ref.read(apiClientProvider).post(
      '/moderation/reports/$reportId/resolve',
      body: {'action': hide ? 'hide' : 'dismiss'},
    );
    final current = state.value;
    if (current == null || !ref.mounted) return;
    final postId = current.where((r) => r.id == reportId).firstOrNull?.postId;
    // Ocultar o descartar resuelve todos los reportes abiertos de ese mensaje.
    state = AsyncData([
      for (final r in current)
        if (r.id != reportId && r.postId != postId) r,
    ]);
  }
}
