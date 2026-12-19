import type { Match } from './types.ts';

/**
 * Sorts the matches earliest first, without mutating the input.
 */
export function sortMatches(matches: readonly Match[]): Match[] {
  return [...matches].sort((a, b) => a.date.getTime() - b.date.getTime());
}

/**
 * Removes duplicate matches seen from two watched pages, for example when two
 * Karmine Corp teams play each other. Team order, case and surrounding spaces
 * do not affect the key.
 */
export function dedupeMatches(matches: readonly Match[]): Match[] {
  const seen = new Set<string>();

  return matches.filter((match) => {
    const teams = [match.teamLeft, match.teamRight]
      .map((team) => team.trim().toLowerCase())
      .sort()
      .join('|');
    const key = [
      match.date.getTime(),
      match.game,
      teams,
      match.tournament.name.trim().toLowerCase(),
    ].join('|');

    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
