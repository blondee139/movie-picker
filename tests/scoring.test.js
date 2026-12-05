const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../scoring.js');

const MOVIES = ['moana', 'cars', 'frozen', 'up'];

test('1st place earns 4 points, 4th earns 1', () => {
  const r = S.tally(MOVIES, [['moana', 'cars', 'frozen', 'up']]);
  assert.deepEqual(r.results.map(x => [x.id, x.points]), [
    ['moana', 4], ['cars', 3], ['frozen', 2], ['up', 1],
  ]);
  assert.equal(r.winner, 'moana');
  assert.deepEqual(r.tieBreak, { type: 'none' });
});

test('adds up points across all four ballots', () => {
  const r = S.tally(MOVIES, [
    ['cars', 'moana', 'frozen', 'up'],
    ['cars', 'up', 'moana', 'frozen'],
    ['moana', 'cars', 'up', 'frozen'],
    ['frozen', 'cars', 'moana', 'up'],
  ]);
  const pts = Object.fromEntries(r.results.map(x => [x.id, x.points]));
  assert.deepEqual(pts, { cars: 14, moana: 11, frozen: 8, up: 7 });
  assert.equal(r.winner, 'cars');
  assert.deepEqual(r.results.find(x => x.id === 'cars').places, [2, 2, 0, 0]);
});

test('a tie on points goes to the movie with more 1st-place votes', () => {
  // moana: 4+4+1+2 = 11 (two 1st places), cars: 3+3+4+1 = 11 (one 1st place)
  const r = S.tally(MOVIES, [
    ['moana', 'cars', 'up', 'frozen'],
    ['moana', 'cars', 'frozen', 'up'],
    ['cars', 'frozen', 'up', 'moana'],
    ['frozen', 'up', 'moana', 'cars'],
  ]);
  assert.equal(r.results[0].points, 11);
  assert.equal(r.results[1].points, 11);
  assert.equal(r.winner, 'moana');
  assert.deepEqual(r.tieBreak, { type: 'place', place: 0, tiedWith: ['cars'] });
});

test('if 1st-place votes also tie, 2nd-place votes decide', () => {
  // a, b and c all score 11 with one 1st place each; a has two 2nd places
  const r = S.tally(['a', 'b', 'c', 'd'], [
    ['a', 'b', 'c', 'd'],
    ['b', 'a', 'c', 'd'],
    ['c', 'a', 'b', 'd'],
    ['d', 'c', 'b', 'a'],
  ]);
  const a = r.results.find(x => x.id === 'a');
  const b = r.results.find(x => x.id === 'b');
  assert.equal(a.points, b.points);
  assert.deepEqual(a.places, [1, 2, 0, 1]);
  assert.deepEqual(b.places, [1, 1, 2, 0]);
  assert.equal(r.winner, 'a');
  assert.deepEqual(r.tieBreak, { type: 'place', place: 1, tiedWith: ['b', 'c'] });
});

test('a perfect tie is settled by a random draw', () => {
  const ballots = [
    ['a', 'b', 'c', 'd'],
    ['b', 'a', 'd', 'c'],
    ['c', 'd', 'a', 'b'],
    ['d', 'c', 'b', 'a'],
  ];
  const first = S.tally(['a', 'b', 'c', 'd'], ballots, () => 0);
  const last = S.tally(['a', 'b', 'c', 'd'], ballots, () => 0.99);
  assert.equal(first.tieBreak.type, 'draw');
  assert.equal(first.tieBreak.tiedWith.length, 3);
  assert.notEqual(first.winner, last.winner);
  assert.equal(first.results[0].id, first.winner, 'winner is listed first');
  assert.equal(last.results[0].id, last.winner, 'winner is listed first');
});

test('missing ballots are skipped', () => {
  const r = S.tally(MOVIES, [null, ['up', 'frozen', 'cars', 'moana'], undefined]);
  assert.equal(r.winner, 'up');
  assert.equal(r.results[0].points, 4);
});

test('shuffle returns a new array with the same items', () => {
  const src = [1, 2, 3, 4];
  const out = S.shuffle(src, () => 0);
  assert.notEqual(out, src);
  assert.deepEqual(src, [1, 2, 3, 4]);
  assert.deepEqual([...out].sort(), [1, 2, 3, 4]);
});

test('move puts an item at a new position', () => {
  assert.deepEqual(S.move(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(S.move(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(S.move(['a', 'b', 'c', 'd'], 1, 1), ['a', 'b', 'c', 'd']);
});

test('ordinal names places', () => {
  assert.deepEqual([0, 1, 2, 3].map(S.ordinal), ['1st', '2nd', '3rd', '4th']);
});

test('nextFriday is today on a Friday, otherwise the coming Friday', () => {
  const fri = S.nextFriday(new Date(2026, 11, 4));
  assert.equal(fri.getDate(), 4);
  const sat = S.nextFriday(new Date(2026, 11, 5));
  assert.equal(sat.getMonth(), 11);
  assert.equal(sat.getDate(), 11);
  const mon = S.nextFriday(new Date(2026, 11, 28));
  assert.equal(mon.getFullYear(), 2027);
  assert.equal(mon.getDate(), 1);
});
