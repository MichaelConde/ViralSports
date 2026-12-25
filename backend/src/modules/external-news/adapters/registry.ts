import type { SourceKind } from '../domain/types.js';
import type { SourceAdapter } from './adapter.js';
import { FeedAdapter } from './feed-adapter.js';
import { GuardianAdapter } from './guardian-adapter.js';

/** Para añadir un medio con API propia: un adaptador nuevo, su `kind` en la migración y aquí. */
export function defaultAdapters(): Map<SourceKind, SourceAdapter> {
  const list: SourceAdapter[] = [new FeedAdapter(), new GuardianAdapter()];
  return new Map(list.map((a) => [a.kind, a]));
}
