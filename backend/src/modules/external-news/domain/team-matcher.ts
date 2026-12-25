import { foldForMatch } from './text.js';

export interface TeamTerms {
  teamId: string;
  /** Deporte del equipo: «Rangers» es béisbol o hockey según la noticia. */
  sportId?: string;
  terms: string[];
}

/**
 * Etiqueta una pieza con los equipos cuyo nombre o alias aparece como palabra completa
 * en el título o el extracto. «Inter» no coincide con «internacional».
 */
export class TeamMatcher {
  private readonly patterns: { teamIds: Set<string>; re: RegExp }[];

  constructor(teams: TeamTerms[]) {
    const byTerm = new Map<string, Set<string>>();
    for (const t of teams) {
      for (const raw of t.terms) {
        const term = foldForMatch(raw).trim();
        if (term.length < 3) continue;
        byTerm.set(term, (byTerm.get(term) ?? new Set()).add(t.teamId));
      }
    }
    // De más largo a más corto: «Inter Milan» se consume antes de que «Milan» pueda coincidir.
    this.patterns = [...byTerm]
      .sort(([a], [b]) => b.length - a.length)
      .map(([term, teamIds]) => ({
        teamIds,
        re: new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(term)}(?=$|[^\\p{L}\\p{N}])`, 'gu'),
      }));
  }

  match(...texts: (string | null | undefined)[]): string[] {
    let haystack = foldForMatch(texts.filter(Boolean).join('\n'));
    const found = new Set<string>();
    for (const p of this.patterns) {
      const rest = haystack.replace(p.re, '$1|');
      if (rest === haystack) continue;
      haystack = rest;
      for (const id of p.teamIds) found.add(id);
    }
    return [...found];
  }
}

// Siglas societarias que los medios suelen omitir. «Real» NO está: distingue clubes.
const GENERIC_TOKENS = new Set(['club', 'cf', 'fc', 'cd', 'ud', 'sd', 'sc', 'ac', 'afc', 'rcd', 'ca', 'cp', 'sad']);

/** «Club Atlético Ribera C.F.» → ['Club Atlético Ribera C.F.', 'Atlético Ribera']. */
export function nameVariants(name: string): string[] {
  const full = name.replace(/\./g, '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  const tokens = full.split(' ');
  while (tokens.length > 1 && GENERIC_TOKENS.has(foldForMatch(tokens[0]!))) tokens.shift();
  while (tokens.length > 1 && GENERIC_TOKENS.has(foldForMatch(tokens[tokens.length - 1]!))) tokens.pop();
  return [...new Set([name, tokens.join(' ')])].filter((v) => v.length >= 4);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
