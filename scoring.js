/* Vote counting for movie night. Loaded by the page (window.Scoring) and by the tests (require). */
(function (root) {
  'use strict';

  /**
   * Ranked-choice points (a Borda count): with n movies, 1st place earns n points
   * and last place earns 1. Highest total wins.
   * Ties: the movie with more 1st-place votes wins, then more 2nd-place votes, and so on.
   * If two movies still match exactly, one is drawn at random.
   *
   * @param {string[]} movieIds  the movies on the ballot
   * @param {(string[]|null)[]} ballots  each voter's movie ids, favorite first
   * @param {() => number} [rng]  random source in [0, 1), for the draw
   */
  function tally(movieIds, ballots, rng) {
    rng = rng || Math.random;
    const n = movieIds.length;
    const rows = movieIds.map(id => ({ id, points: 0, places: new Array(n).fill(0) }));
    const byId = new Map(rows.map(r => [r.id, r]));

    for (const ballot of ballots) {
      if (!Array.isArray(ballot)) continue;
      ballot.forEach((id, pos) => {
        const row = byId.get(id);
        if (!row || pos >= n) return;
        row.points += n - pos;
        row.places[pos] += 1;
      });
    }

    const compare = (a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      for (let i = 0; i < n; i++) {
        if (b.places[i] !== a.places[i]) return b.places[i] - a.places[i];
      }
      return 0;
    };
    const results = rows.slice().sort(compare);
    if (!results.length) return { results, winner: null, tieBreak: { type: 'none' } };

    const topScore = results[0].points;
    const tied = results.filter(r => r.points === topScore);
    let tieBreak = { type: 'none' };

    if (tied.length > 1) {
      // Narrow the field one place at a time, the same way compare() does.
      let field = tied;
      let decidedAt = -1;
      for (let i = 0; i < n && field.length > 1; i++) {
        const best = Math.max(...field.map(r => r.places[i]));
        field = field.filter(r => r.places[i] === best);
        if (field.length === 1) decidedAt = i;
      }
      if (field.length === 1) {
        tieBreak = { type: 'place', place: decidedAt, tiedWith: tied.slice(1).map(r => r.id) };
      } else {
        const pick = field[Math.min(field.length - 1, Math.floor(rng() * field.length))];
        results.splice(results.indexOf(pick), 1);
        results.unshift(pick);
        tieBreak = { type: 'draw', tiedWith: field.filter(r => r !== pick).map(r => r.id) };
      }
    }

    return { results, winner: results[0].id, tieBreak };
  }

  /** A shuffled copy (Fisher-Yates). */
  function shuffle(list, rng) {
    rng = rng || Math.random;
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** A copy with the item at `from` moved to `to`. */
  function move(list, from, to) {
    const out = list.slice();
    const [item] = out.splice(from, 1);
    out.splice(to, 0, item);
    return out;
  }

  function ordinal(index) {
    const n = index + 1;
    const tens = n % 100;
    if (tens >= 11 && tens <= 13) return n + 'th';
    return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  }

  /** Today if it's Friday, otherwise the coming Friday (local time). */
  function nextFriday(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7));
    return d;
  }

  const api = { tally, shuffle, move, ordinal, nextFriday };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Scoring = api;
})(typeof window !== 'undefined' ? window : null);
