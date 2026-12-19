import config from './config.ts';
import { getMatches } from './liquipedia.ts';
import { dedupeMatches, sortMatches } from './match.ts';
import { buildPayload, sendPayload } from './webhook.ts';

/**
 * Fetches every Liquipedia team page, keeps the matches of the next 24 hours,
 * builds one Discord embed and posts it.
 *
 * A run lasts about 3 min 30 because of the Liquipedia rate limit. A failed page
 * does not stop the run, it is listed in the post. DRY_RUN prints the payload
 * instead of posting it, so it needs no webhook. TARGET_DATE starts the window
 * at another date, past or future.
 *
 * The Liquipedia ToS require a User-Agent with a contact. It has no default, so
 * that no personal contact ends up in the repo. An invalid TARGET_DATE or
 * webhook URL stops the run before any request, since every date comparison
 * with it would be false and a webhook typo would only surface at the end.
 */

/**
 * Rejects a malformed webhook URL before the 3 min 30 run spends Liquipedia
 * requests. The error never echoes the URL, which contains the webhook secret.
 */
function validateWebhookUrl(value: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      'DISCORD_WEBHOOK_URL invalide. Format attendu : https://discord.com/api/webhooks/...',
    );
  }

  const allowedHost =
    url.hostname === 'discord.com' ||
    url.hostname.endsWith('.discord.com') ||
    url.hostname === 'discordapp.com';
  const validPath = /^\/api\/(?:v\d+\/)?webhooks\//.test(url.pathname);

  if (url.protocol !== 'https:' || !allowedHost || !validPath) {
    throw new Error(
      'DISCORD_WEBHOOK_URL invalide. Format attendu : https://discord.com/api/webhooks/...',
    );
  }
}

if (!config.userAgent) {
  throw new Error('LIQUIPEDIA_USER_AGENT manquant. Copie .env.example vers .env.');
}

if (!config.dryRun) {
  if (!config.webhookUrl) {
    throw new Error('DISCORD_WEBHOOK_URL manquant. Copie .env.example vers .env.');
  }
  validateWebhookUrl(config.webhookUrl);
}

const date = config.targetDate ?? new Date();

if (Number.isNaN(date.getTime())) {
  throw new Error(
    `TARGET_DATE invalide : ${process.env.TARGET_DATE}. Exemple : 2026-09-24T08:00:00+02:00.`,
  );
}

const { matches, failures } = await getMatches(date);
const sortedMatches = sortMatches(dedupeMatches(matches));

const payload = buildPayload(sortedMatches, failures, date);

console.log(`${sortedMatches.length} match(s).`);

if (config.dryRun) {
  console.log(JSON.stringify(payload, null, 2));
} else {
  await sendPayload(config.webhookUrl, payload);
}
