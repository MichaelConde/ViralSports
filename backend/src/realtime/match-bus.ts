import type { Db, Queryable } from '../db/db.js';
import type { MatchView } from '../modules/matches/match-repo.js';

export const MATCH_CHANNEL = 'match_updated';

/** Se llama dentro de la transacción que cambia el partido: Postgres entrega el aviso al confirmar. */
export async function notifyMatchUpdated(q: Queryable, matchId: string): Promise<void> {
  await q.query('SELECT pg_notify($1, $2)', [MATCH_CHANNEL, matchId]);
}

type Listener = (view: MatchView) => void;

/**
 * Reparte cambios de marcador a las conexiones SSE abiertas.
 * Una sola escucha LISTEN por proceso; el worker puede vivir en otro proceso o máquina.
 * Si nadie está mirando un partido, el aviso se descarta sin tocar la base.
 */
export class MatchBus {
  private readonly listeners = new Map<string, Set<Listener>>();
  private unlisten: (() => Promise<void>) | null = null;

  constructor(
    private readonly db: Db,
    private readonly loadView: (matchId: string) => Promise<MatchView | null>,
    private readonly onError: (err: unknown) => void = () => undefined,
  ) {}

  async start(): Promise<void> {
    if (this.unlisten) return;
    this.unlisten = await this.db.listen(MATCH_CHANNEL, (payload) => {
      void this.dispatch(payload);
    });
  }

  subscribe(matchId: string, listener: Listener): () => void {
    let set = this.listeners.get(matchId);
    if (!set) {
      set = new Set();
      this.listeners.set(matchId, set);
    }
    set.add(listener);
    return () => {
      set!.delete(listener);
      if (set!.size === 0) this.listeners.delete(matchId);
    };
  }

  /** Conexiones abiertas: sirve para comprobar RNF-07 (al salir del partido, se cierra). */
  openStreams(matchId?: string): number {
    if (matchId) return this.listeners.get(matchId)?.size ?? 0;
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }

  private async dispatch(matchId: string) {
    const set = this.listeners.get(matchId);
    if (!set || set.size === 0) return;
    try {
      const view = await this.loadView(matchId);
      if (!view) return;
      for (const listener of [...set]) listener(view);
    } catch (err) {
      this.onError(err);
    }
  }

  async stop(): Promise<void> {
    await this.unlisten?.();
    this.unlisten = null;
    this.listeners.clear();
  }
}
