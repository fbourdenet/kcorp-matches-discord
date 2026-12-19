import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dedupeMatches, sortMatches } from '../src/match.ts';
import { makeMatch } from './helpers.ts';

describe('sortMatches: ordering matches by date', () => {
  it('sorts earliest first without mutating the input', () => {
    const late = makeMatch({ date: new Date('2026-09-24T20:00:00.000Z') });
    const early = makeMatch({ date: new Date('2026-09-24T10:00:00.000Z') });
    const matches = [late, early];

    assert.deepEqual(sortMatches(matches), [early, late]);
    assert.deepEqual(matches, [late, early]);
  });
});

describe('dedupeMatches: removing a match shown on two team pages', () => {
  it('keeps one copy when the two pages swap the teams', () => {
    const fromKc = makeMatch({ teamLeft: 'Karmine Corp', teamRight: 'Karmine Corp Blue' });
    const fromBlue = makeMatch({
      teamLeft: ' Karmine Corp Blue ',
      teamRight: 'Karmine Corp',
      tournament: { name: 'LEC 2026 Summer Playoffs', link: null },
    });

    assert.deepEqual(dedupeMatches([fromKc, fromBlue]), [fromKc]);
  });

  it('keeps two matches between the same teams at different times', () => {
    const firstLeg = makeMatch();
    const secondLeg = makeMatch({ date: new Date('2026-09-25T18:30:00.000Z') });

    assert.deepEqual(dedupeMatches([firstLeg, secondLeg]), [firstLeg, secondLeg]);
  });

  it('keeps two games between the same teams at the same time', () => {
    const lol = makeMatch();
    const tft = makeMatch({ game: 'tft' });

    assert.deepEqual(dedupeMatches([lol, tft]), [lol, tft]);
  });
});
