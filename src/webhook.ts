import { setTimeout as sleep } from 'node:timers/promises';
import { parisDay, parisTime } from './date.ts';
import type { Embed, EmbedField, GameId, Match, WebhookPayload } from './types.ts';

const MAX_FIELD_LENGTH = 1024;
const COLOR_BLUE = 0x0099ff;
const WEBHOOK_TIMEOUT_MS = 15_000;
const MAX_RETRY_DELAY_MS = 30_000;
const DEFAULT_RETRY_DELAY_MS = 2_000;

/**
 * Served by GitHub from this repo, so it only shows once the repo is public and
 * pushed to main.
 */
const KC_LOGO_URL =
  'https://raw.githubusercontent.com/fbourdenet/kcorp-matches-discord/main/assets/kc-logo.png';

const GAME_LABELS: Record<GameId, string> = {
  leagueoflegends: 'League of Legends',
  rocketleague: 'Rocket League',
  valorant: 'Valorant',
  tft: 'Teamfight Tactics',
};

/**
 * Keeps a field value under the Discord limit, above which Discord rejects the
 * whole post. It cuts on the blank line between two matches, so a match is
 * never split unless one match alone is longer than the limit.
 */
function truncate(value: string): string {
  if (value.length <= MAX_FIELD_LENGTH) return value;

  const cut = value.lastIndexOf('\n\n', MAX_FIELD_LENGTH - 2);
  const head = cut > 0 ? value.slice(0, cut) : value.slice(0, MAX_FIELD_LENGTH - 2);
  return `${head}\n…`;
}

/**
 * Lists the matches of one game: time, teams, tournament and bracket link, one
 * per line, with a blank line between two matches.
 *
 * The 24 h window runs past midnight, so a match on the next Paris day gets
 * "(demain)". Without it, 00:30 under a recap "du jour" reads as this morning.
 */
function gameField(label: string, matches: readonly Match[], day: string): EmbedField {
  const blocks = matches.map((match) => {
    const lines = [
      `🕙 ${parisTime(match.date)}${parisDay(match.date) === day ? '' : ' (demain)'}`,
      `⚔️ ${match.teamLeft} vs ${match.teamRight}`,
      `🏆 ${match.tournament.name}`,
    ];
    if (match.tournament.link) lines.push(`🔗 [Bracket](${match.tournament.link})`);
    return lines.join('\n');
  });
  return { name: label, value: truncate(blocks.join('\n\n')) };
}

/**
 * Builds the webhook payload for one day.
 *
 * Only the games with matches get a field. With no match at all, the
 * description says so. Failed pages are listed in the description too. The footer credits Liquipedia, as its CC BY-SA
 * license requires. The title says "du jour" when the target is today in Paris.
 */
export function buildPayload(
  matches: Match[],
  failures: readonly string[],
  targetDate: Date,
): WebhookPayload {
  const day = parisDay(targetDate);
  const isToday = day === parisDay(new Date());
  const embed: Embed = {
    title: `Récap des matchs KC du ${isToday ? 'jour' : day}`,
    color: COLOR_BLUE,
    footer: { text: 'Source : Liquipedia (CC BY-SA 3.0)' },
    thumbnail: { url: KC_LOGO_URL },
    fields: Object.entries(GAME_LABELS).flatMap(([game, label]) => {
      const gameMatches = matches.filter((match) => match.game === game);
      return gameMatches.length > 0 ? [gameField(label, gameMatches, day)] : [];
    }),
  };

  const notes: string[] = [];
  if (matches.length === 0) {
    notes.push(isToday ? "Aucun match trouvé pour aujourd'hui." : `Aucun match trouvé le ${day}.`);
  }
  if (failures.length > 0) notes.push(`⚠️ Pages Liquipedia en échec : ${failures.join(', ')}.`);

  if (notes.length > 0) {
    embed.description = notes.join('\n');
  }

  return { embeds: [embed] };
}

/**
 * Delay before the retry, read from Retry-After when Discord sends a number of
 * seconds. Capped so a bad header cannot stall the daily run for hours.
 */
function retryDelayMs(response: Response): number {
  const retryAfter = response.headers.get('retry-after');
  if (retryAfter !== null) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS);
    }
  }
  return DEFAULT_RETRY_DELAY_MS;
}

/**
 * Posts the payload to a Discord webhook.
 *
 * Retries once on 429 or 5xx, honoring Retry-After. Each attempt times out
 * after 15 s, so a stalled connection fails the run instead of hanging it.
 */
export async function sendPayload(webhookUrl: string, payload: WebhookPayload): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });

    if (response.ok) return;

    if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
      const delay = retryDelayMs(response);
      await response.text();
      await sleep(delay);
      continue;
    }

    throw new Error(`Discord webhook ${response.status}: ${await response.text()}`);
  }
}
