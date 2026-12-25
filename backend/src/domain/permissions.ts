/**
 * Política de permisos en un solo lugar, en funciones puras y probadas.
 * Las rutas nunca deciden permisos "a mano": llaman a estas funciones.
 *
 * - Visitante (actor null): solo lee.
 * - Usuario: publica, responde, reporta; edita/borra lo suyo 15 minutos.
 * - Editor de equipo: además noticias, marcador, plantilla y moderación de SUS equipos.
 * - Administrador: cuenta aparte. Crea equipos/competiciones/fuentes, nombra editores y
 *   resuelve la cola global de reportes. No escribe noticias ni corrige marcadores.
 */
export interface Actor {
  id: string;
  role: 'user' | 'admin';
  editorTeamIds: ReadonlySet<string>;
}

export const isAdmin = (a: Actor | null): boolean => a?.role === 'admin';

export const isEditorOf = (a: Actor | null, teamId: string): boolean => !!a && a.editorTeamIds.has(teamId);

export const policy = {
  postInForum: (a: Actor | null): a is Actor => a !== null,
  reportPost: (a: Actor | null): a is Actor => a !== null,

  writeNews: (a: Actor | null, primaryTeamId: string) => isEditorOf(a, primaryTeamId),
  editRoster: (a: Actor | null, teamId: string) => isEditorOf(a, teamId),
  editStandings: (a: Actor | null, teamId: string) => isEditorOf(a, teamId),

  /** Corregir marcador: editor de cualquiera de los dos equipos del partido. */
  editScore: (a: Actor | null, match: { team1Id: string; team2Id: string }) =>
    isEditorOf(a, match.team1Id) || isEditorOf(a, match.team2Id),

  /** Ocultar/restaurar mensajes y fijar hilos: solo en el foro de sus equipos. */
  moderateForum: (a: Actor | null, teamId: string) => isEditorOf(a, teamId),

  /** Resolver un reporte: editor del equipo o administrador (cola global). */
  resolveReport: (a: Actor | null, teamId: string) => isEditorOf(a, teamId) || isAdmin(a),

  /** Desetiquetar una noticia externa de un equipo (falso positivo del emparejado automático). */
  untagExternal: (a: Actor | null, teamId: string) => isEditorOf(a, teamId),

  administer: (a: Actor | null) => isAdmin(a),
};
