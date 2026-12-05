const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../library.js');

const moana = { id: 'tt3521164', title: 'Moana', year: '2016', poster: 'https://p/moana.jpg', rated: 'PG' };
const elio = { id: 'typed:elio', title: 'Elio', year: '', poster: 'N/A' };

test('add puts a new movie on Want to watch, newest first', () => {
  const lib = [];
  L.add(lib, moana, 3, 1000);
  L.add(lib, elio, null, 2000);
  assert.deepEqual(lib.map(e => e.id), ['typed:elio', 'tt3521164']);
  const e = L.find(lib, 'tt3521164');
  assert.equal(e.want, true);
  assert.equal(e.fav, false);
  assert.equal(e.watchedOn, null);
  assert.equal(e.by, 3);
  assert.equal(e.addedAt, 1000);
});

test('adding a movie that is already there keeps one copy and fills in missing details', () => {
  const lib = [];
  L.add(lib, { id: 'tt1', title: 'Cars', poster: 'N/A' }, 1, 1000);
  L.find(lib, 'tt1').want = false;
  L.add(lib, { id: 'tt1', title: 'Cars', poster: 'https://p/cars.jpg', rated: 'G' }, 2, 5000);
  assert.equal(lib.length, 1);
  const e = lib[0];
  assert.equal(e.want, true);
  assert.equal(e.poster, 'https://p/cars.jpg');
  assert.equal(e.rated, 'G');
  assert.equal(e.by, 1, 'whoever added it first keeps the credit');
});

test('prune drops a movie that is on no list', () => {
  const lib = [];
  const e = L.add(lib, moana, 0, 1);
  e.want = false;
  L.prune(lib, e);
  assert.equal(lib.length, 0);
  const f = L.add(lib, moana, 0, 1);
  f.want = false;
  f.fav = true;
  L.prune(lib, f);
  assert.equal(lib.length, 1, 'favorites stay');
});

test('markWatched moves the winner off Want to watch and dates it', () => {
  const lib = [];
  L.add(lib, moana, 2, 1);
  const undo = L.markWatched(lib, moana, 2, '2026-12-04');
  const e = L.find(lib, moana.id);
  assert.equal(e.want, false);
  assert.equal(e.watchedOn, '2026-12-04');
  assert.deepEqual(undo, { id: moana.id, created: false, want: true, watchedOn: null });
});

test('undoWatched puts things back the way they were', () => {
  const lib = [];
  L.add(lib, moana, 2, 1);
  const undo = L.markWatched(lib, moana, 2, '2026-12-04');
  L.find(lib, moana.id).fav = true; // hearted after the reveal: keep that
  L.undoWatched(lib, undo);
  const e = L.find(lib, moana.id);
  assert.equal(e.want, true);
  assert.equal(e.watchedOn, null);
  assert.equal(e.fav, true);
});

test('undoWatched removes a winner that was new to the lists, unless it became a favorite', () => {
  const lib = [];
  const undo = L.markWatched(lib, elio, 3, '2026-12-04');
  assert.equal(undo.created, true);
  L.undoWatched(lib, undo);
  assert.equal(lib.length, 0);

  const undo2 = L.markWatched(lib, elio, 3, '2026-12-04');
  L.find(lib, elio.id).fav = true;
  L.undoWatched(lib, undo2);
  assert.equal(lib.length, 1);
  assert.equal(lib[0].watchedOn, null);
});

test('lists sorts each list', () => {
  const lib = [];
  L.add(lib, { id: 'a', title: 'A' }, 0, 1);
  L.add(lib, { id: 'b', title: 'B' }, 0, 2);
  L.markWatched(lib, { id: 'c', title: 'C' }, 0, '2026-11-27');
  L.markWatched(lib, { id: 'd', title: 'D' }, 0, '2026-12-04');
  L.find(lib, 'a').fav = true;
  L.find(lib, 'd').fav = true;
  const v = L.lists(lib);
  assert.deepEqual(v.want.map(e => e.id), ['b', 'a']);
  assert.deepEqual(v.watched.map(e => e.id), ['d', 'c']);
  assert.deepEqual(v.fav.map(e => e.id).sort(), ['a', 'd']);
});

test('clean rejects junk and tidies fields', () => {
  assert.equal(L.clean(null), null);
  assert.equal(L.clean({ title: 'No id' }), null);
  assert.equal(L.clean({ id: 'x' }), null);
  const e = L.clean({ id: 'x', title: '  Up  ', want: 'yes', fav: 1, by: 9, watchedOn: 'last week', addedAt: 'soon', extra: 'gone' });
  assert.deepEqual(e, { id: 'x', title: 'Up', year: '', poster: 'N/A', rated: '', runtime: '', by: null, addedAt: 0, want: true, fav: true, watchedOn: null });
  assert.equal(L.clean({ id: 'x', title: 'Up', by: 2, watchedOn: '2026-12-04' }).watchedOn, '2026-12-04');
});

test('backup round-trips and merge keeps what is already there', () => {
  const lib = [];
  L.add(lib, moana, 0, 1);
  L.markWatched(lib, elio, 3, '2026-12-04');
  const text = L.backup(['Mommy', 'Daddy', 'Logan', 'Dylan'], lib);
  const parsed = L.parseBackup(text);
  assert.deepEqual(parsed.names, ['Mommy', 'Daddy', 'Logan', 'Dylan']);
  assert.equal(parsed.library.length, 2);

  const other = [];
  L.add(other, { id: 'tt9', title: 'Up' }, 1, 5);
  const added = L.merge(other, parsed.library);
  assert.equal(added, 2);
  assert.deepEqual(other.map(e => e.id).sort(), ['tt3521164', 'tt9', 'typed:elio']);
  assert.equal(L.merge(other, parsed.library), 0, 'merging twice adds nothing');
});

test('merge combines flags and keeps the latest watch date', () => {
  const lib = [L.clean({ id: 'x', title: 'X', want: true, fav: false, watchedOn: '2026-01-02' })];
  L.merge(lib, [L.clean({ id: 'x', title: 'X', want: false, fav: true, watchedOn: '2026-03-04' })]);
  assert.equal(lib[0].want, true);
  assert.equal(lib[0].fav, true);
  assert.equal(lib[0].watchedOn, '2026-03-04');
});

test('parseBackup explains a bad paste', () => {
  assert.throws(() => L.parseBackup('hello'), /doesn't look like a Movie Night backup/);
  assert.throws(() => L.parseBackup('{"library": 5}'), /doesn't look like a Movie Night backup/);
});

test('today gives the local date', () => {
  assert.equal(L.today(new Date(2026, 11, 4, 23, 30)), '2026-12-04');
  assert.equal(L.today(new Date(2026, 0, 9, 0, 5)), '2026-01-09');
});
