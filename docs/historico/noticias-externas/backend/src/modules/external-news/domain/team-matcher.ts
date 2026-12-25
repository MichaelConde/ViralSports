import { foldForMatch } from './text.js';

export interface TeamTerms {
  teamId: string;
  terms: string[];
}

/**
 * Etiqueta una pieza con los equipos cuyo nombre o alias aparece como palabra completa
 * en el título o el extracto. «Inter» no coincide con «internacional».
 */
export class TeamMatcher {
  private readonly patterns: { teamId: string; re: RegExp }[];

  constructor(teams: TeamTerms[]) {
    this.patterns = teams.flatMap((t) =>
      t.terms
        .map((term) => foldForMatch(term).trim())
        .filter((term) => term.length >= 3)
        .map((term) => ({
          teamId: t.teamId,
          re: new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(term)}($|[^\\p{L}\\p{N}])`, 'u'),
        })),
    );
  }

  match(...texts: (string | null | undefined)[]): string[] {
    const haystack = foldForMatch(texts.filter(Boolean).join('\n'));
    const found = new Set<string>();
    for (const p of this.patterns) if (p.re.test(haystack)) found.add(p.teamId);
    return [...found];
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
