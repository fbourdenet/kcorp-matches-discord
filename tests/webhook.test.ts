import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { describe, it } from 'node:test';
import { buildPayload, sendPayload } from '../src/webhook.ts';
import { first, makeMatch } from './helpers.ts';

const DAY = new Date('2026-09-24T12:00:00.000Z');

interface TestServer {
  url: string;
  close: () => Promise<void>;
}

function startServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<TestServer> {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('Expected a TCP address');
      }
      resolve({
        url: `http://127.0.0.1:${address.port}/api/webhooks/1/test`,
        close: () =>
          new Promise((closeResolve, closeReject) => {
            server.closeAllConnections();
            server.close((error) => (error ? closeReject(error) : closeResolve()));
          }),
      });
    });
  });
}

describe('buildPayload: the Discord message of the day', () => {
  it('a game with matches gets its own field, at Paris time, with a bracket link and Liquipedia credited', () => {
    const matches = [
      makeMatch({ date: new Date('2026-09-24T10:00:00.000Z') }),
      makeMatch({ date: new Date('2026-09-24T18:00:00.000Z'), teamRight: 'Team Vitality' }),
    ];
    const embed = first(buildPayload(matches, [], DAY).embeds);

    assert.equal(embed.title, 'Récap des matchs KC du 2026-09-24');
    assert.equal(embed.description, undefined);
    assert.equal(embed.footer.text, 'Source : Liquipedia (CC BY-SA 3.0)');
    assert.match(embed.thumbnail.url, /\/assets\/kc-logo\.png$/);

    const lol = first(embed.fields);
    assert.match(
      lol.value,
      /🕙 12:00\n⚔️ Karmine Corp vs G2 Esports\n🏆 LEC 2026 Summer Playoffs\n🔗 \[Bracket\]/,
    );
    assert.match(lol.value, /🕙 20:00\n⚔️ Karmine Corp vs Team Vitality/);
    assert.match(lol.value, /🔗 \[Bracket\]\(https:\/\/liquipedia\.net\/leagueoflegends\/LEC\)/);
  });

  it('a recap for today says "du jour" instead of the date', () => {
    const embed = first(buildPayload([], [], new Date()).embeds);

    assert.equal(embed.title, 'Récap des matchs KC du jour');
  });

  it('a match after midnight in Paris is marked "(demain)"', () => {
    const tonight = makeMatch({ date: new Date('2026-09-24T22:30:00.000Z') });
    const lol = first(first(buildPayload([tonight], [], DAY).embeds).fields);

    assert.match(lol.value, /🕙 00:30 \(demain\)\n⚔️ Karmine Corp vs G2 Esports/);
  });

  it('a day with no match says the target date when it is not today', () => {
    const embed = first(buildPayload([], [], DAY).embeds);

    assert.equal(embed.description, 'Aucun match trouvé le 2026-09-24.');
    assert.deepEqual(embed.fields, []);
  });

  it("a day with no match on today says Aucun match trouvé pour aujourd'hui.", () => {
    const embed = first(buildPayload([], [], new Date()).embeds);

    assert.equal(embed.description, "Aucun match trouvé pour aujourd'hui.");
    assert.deepEqual(embed.fields, []);
  });

  it('only the games with matches get a field, in the usual game order', () => {
    const matches = [makeMatch({ game: 'valorant' }), makeMatch({ game: 'leagueoflegends' })];
    const embed = first(buildPayload(matches, [], DAY).embeds);

    assert.deepEqual(
      embed.fields.map((field) => field.name),
      ['League of Legends', 'Valorant'],
    );
  });

  it('pages that failed to load are listed on top, and the matches found still show', () => {
    const failures = ['Karmine_Corp (valorant)', 'Karmine_Corp_GC (valorant)'];
    const embed = first(buildPayload([makeMatch()], failures, DAY).embeds);

    assert.match(embed.description ?? '', /⚠️ .*Karmine_Corp \(valorant\), Karmine_Corp_GC/);
    assert.match(first(embed.fields).value, /🕙 20:30\n⚔️ Karmine Corp vs G2 Esports/);
  });

  it('a game with 10 matches is cut to stay under the Discord limit of 1024 characters', () => {
    const matches = Array.from({ length: 10 }, () => makeMatch());
    const lol = first(first(buildPayload(matches, [], DAY).embeds).fields);

    assert.ok(lol.value.length <= 1024);
    assert.ok(lol.value.endsWith('\n…'));
  });

  it('a single match longer than the field limit stays under 1024 characters', () => {
    const long = makeMatch({
      tournament: { name: 'X'.repeat(1200), link: null },
    });
    const lol = first(first(buildPayload([long], [], DAY).embeds).fields);

    assert.ok(lol.value.length <= 1024);
    assert.ok(lol.value.endsWith('\n…'));
  });
});

describe('sendPayload: posting to the Discord webhook', () => {
  it('posts the payload and resolves on 204', async () => {
    let body = '';
    const server = await startServer((req, res) => {
      req.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      req.on('end', () => res.writeHead(204).end());
    });

    try {
      await sendPayload(server.url, { embeds: [] });
      assert.equal(body, '{"embeds":[]}');
    } finally {
      await server.close();
    }
  });

  it('retries once on 500 with Retry-After, then succeeds', async () => {
    let calls = 0;
    const server = await startServer((req, res) => {
      req.resume();
      calls++;
      if (calls === 1) {
        res.writeHead(500, { 'Retry-After': '0' }).end('temporaire');
        return;
      }
      res.writeHead(204).end();
    });

    try {
      await sendPayload(server.url, { embeds: [] });
      assert.equal(calls, 2);
    } finally {
      await server.close();
    }
  });

  it('does not retry a 400 and reports the status and body', async () => {
    let calls = 0;
    const server = await startServer((req, res) => {
      req.resume();
      calls++;
      res.writeHead(400).end('payload invalide');
    });

    try {
      await assert.rejects(
        sendPayload(server.url, { embeds: [] }),
        /Discord webhook 400: payload invalide/,
      );
      assert.equal(calls, 1);
    } finally {
      await server.close();
    }
  });
});
