import 'package:flutter_test/flutter_test.dart';
import 'package:viralsports/features/forum/forum_models.dart';

import '../../helpers.dart';

void main() {
  group('ForumPost.canAuthorChange (RF-14: 15 minutos)', () {
    final created = testNow;
    final post = ForumPost.fromJson(postJson(authorId: 'u-1', createdAt: created));

    test('el autor puede durante la ventana que manda el servidor', () {
      expect(post.canAuthorChange('u-1', created.add(const Duration(minutes: 14, seconds: 59))), isTrue);
    });

    test('a los 15 minutos ya no', () {
      expect(post.canAuthorChange('u-1', created.add(const Duration(minutes: 15))), isFalse);
      expect(post.canAuthorChange('u-1', created.add(const Duration(hours: 1))), isFalse);
    });

    test('otro usuario o un visitante nunca', () {
      expect(post.canAuthorChange('u-2', created), isFalse);
      expect(post.canAuthorChange(null, created), isFalse);
    });

    test('un mensaje oculto o borrado no se edita', () {
      expect(post.copyWith(state: PostState.hidden).canAuthorChange('u-1', created), isFalse);
      expect(post.copyWith(state: PostState.deleted).canAuthorChange('u-1', created), isFalse);
    });

    test('autor borrado (null) → nadie puede', () {
      final orphan = ForumPost.fromJson(postJson(deletedAuthor: true, createdAt: created));
      expect(orphan.author, isNull);
      expect(orphan.canAuthorChange('u-1', created), isFalse);
    });
  });

  test('ThreadsPage separa fijados y el resto', () {
    final page = ThreadsPage.fromJson({
      'pinned': [threadJson(pinned: true)],
      'items': [threadJson(id: 'th-2', title: 'Otro hilo')],
      'nextCursor': 'c2',
    });
    expect(page.pinned.single.pinned, isTrue);
    expect(page.items.single.title, 'Otro hilo');
    expect(page.nextCursor, 'c2');
  });

  test('estados de mensaje del servidor', () {
    expect(ForumPost.fromJson(postJson(state: 'hidden')).state, PostState.hidden);
    expect(ForumPost.fromJson(postJson(state: 'deleted')).state, PostState.deleted);
    expect(ForumPost.fromJson(postJson(state: 'raro')).state, PostState.visible);
  });
}
