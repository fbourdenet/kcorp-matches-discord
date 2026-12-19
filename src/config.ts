import type { Team } from './types.ts';

const TEAMS: readonly Team[] = [
  { teamId: 'Karmine_Corp', gameIds: ['leagueoflegends', 'rocketleague', 'valorant', 'tft'] },
  { teamId: 'Karmine_Corp_Blue', gameIds: ['leagueoflegends'] },
  { teamId: 'Karmine_Corp_Blue_Stars', gameIds: ['leagueoflegends', 'valorant'] },
  { teamId: 'Karmine_Corp_GC', gameIds: ['valorant'] },
];

const ISO_DATE =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

/**
 * Accepts 1/true and 0/false, so a typo in DRY_RUN stops the run instead of
 * silently posting to Discord.
 */
function parseDryRun(value: string | undefined): boolean {
  if (!value || value === '0' || value === 'false') return false;
  if (value === '1' || value === 'true') return true;
  throw new Error(`DRY_RUN invalide : ${value}. Utilise 1 ou 0.`);
}

/**
 * Reads an ISO date with an optional time and mandatory offset when a time is
 * given. A date alone means midnight UTC. Invalid calendar days such as
 * 2026-02-31 are rejected instead of rolling over to March.
 */
function parseTargetDate(value: string | undefined): Date | null {
  if (!value) return null;

  const match = ISO_DATE.exec(value);
  if (!match) return new Date(Number.NaN);

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4] ?? '0');
  const minute = Number(match[5] ?? '0');
  const second = Number(match[6] ?? '0');
  const calendar = new Date(Date.UTC(year, month - 1, day));
  const validDay =
    calendar.getUTCFullYear() === year &&
    calendar.getUTCMonth() === month - 1 &&
    calendar.getUTCDate() === day;
  const validTime = hour <= 23 && minute <= 59 && second <= 59;

  return validDay && validTime ? new Date(value) : new Date(Number.NaN);
}

export default {
  userAgent: (process.env.LIQUIPEDIA_USER_AGENT || '').trim(),
  webhookUrl: (process.env.DISCORD_WEBHOOK_URL || '').trim(),
  dryRun: parseDryRun(process.env.DRY_RUN),
  targetDate: parseTargetDate(process.env.TARGET_DATE),
  liquipedia: {
    apiUrl: 'https://liquipedia.net',
    teams: TEAMS,
  },
};
