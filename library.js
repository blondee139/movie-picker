/* The family's movie lists: Want to watch, Favorites and Watched.
   Loaded by the page (window.Library) and by the tests (require). */
(function (root) {
  'use strict';

  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

  /** A tidy copy of one saved movie, or null if it can't be used. */
  function clean(e) {
    if (!e || typeof e !== 'object') return null;
    const id = str(e.id, 100);
    const title = str(e.title, 120);
    if (!id || !title) return null;
    const by = Number.isInteger(e.by) && e.by >= 0 && e.by <= 3 ? e.by : null;
    return {
      id,
      title,
      year: str(e.year, 12),
      poster: /^https:\/\//.test(e.poster || '') ? str(e.poster, 500) : 'N/A',
      rated: str(e.rated, 20),
      runtime: str(e.runtime, 20),
      by,
      addedAt: Number.isFinite(e.addedAt) ? e.addedAt : 0,
      want: !!e.want,
      fav: !!e.fav,
      watchedOn: DAY.test(e.watchedOn || '') ? e.watchedOn : null,
    };
  }

  const find = (lib, id) => lib.find(e => e.id === id);

  /** Copy over details the saved copy is missing (a poster found later, say). */
  function fillIn(e, m) {
    const c = clean(Object.assign({}, m, { id: e.id, title: m.title || e.title }));
    if (!c) return;
    if (e.poster === 'N/A' && c.poster !== 'N/A') e.poster = c.poster;
    for (const k of ['year', 'rated', 'runtime']) if (!e[k] && c[k]) e[k] = c[k];
  }

  /** Put a movie on Want to watch. Returns the saved entry. */
  function add(lib, movie, by, now) {
    let e = find(lib, movie.id);
    if (e) {
      e.want = true;
      fillIn(e, movie);
      return e;
    }
    e = clean(Object.assign({}, movie, { by, addedAt: now, want: true, fav: false, watchedOn: null }));
    if (e) lib.unshift(e);
    return e;
  }

  /** Drop a movie that is on no list any more. */
  function prune(lib, e) {
    if (e && !e.want && !e.fav && !e.watchedOn) {
      const i = lib.indexOf(e);
      if (i >= 0) lib.splice(i, 1);
    }
  }

  /** Record tonight's winner. Returns what undoWatched needs to take it back. */
  function markWatched(lib, movie, by, date) {
    let e = find(lib, movie.id);
    const created = !e;
    if (created) {
      e = clean(Object.assign({}, movie, { by, addedAt: Date.now(), want: false, fav: false, watchedOn: null }));
      if (!e) return null;
      lib.unshift(e);
    } else {
      fillIn(e, movie);
    }
    const undo = { id: e.id, created, want: created ? false : e.want, watchedOn: created ? null : e.watchedOn };
    e.want = false;
    e.watchedOn = date;
    return undo;
  }

  /** Take back a recorded winner (when the family votes again). Favorites are kept. */
  function undoWatched(lib, undo) {
    if (!undo) return;
    const e = find(lib, undo.id);
    if (!e) return;
    e.want = undo.want;
    e.watchedOn = undo.watchedOn;
    if (undo.created) prune(lib, e);
  }

  /** The three lists, each in a sensible order. */
  function lists(lib) {
    const newest = (a, b) => b.addedAt - a.addedAt;
    return {
      want: lib.filter(e => e.want).sort(newest),
      fav: lib.filter(e => e.fav).sort(newest),
      watched: lib.filter(e => e.watchedOn).sort((a, b) => (a.watchedOn < b.watchedOn ? 1 : a.watchedOn > b.watchedOn ? -1 : newest(a, b))),
    };
  }

  /** Fold movies from a backup into the lists. Returns how many were new. */
  function merge(lib, incoming) {
    let added = 0;
    for (const raw of incoming) {
      const inc = clean(raw);
      if (!inc) continue;
      const e = find(lib, inc.id);
      if (!e) {
        lib.push(inc);
        added++;
        continue;
      }
      e.want = e.want || inc.want;
      e.fav = e.fav || inc.fav;
      if (inc.watchedOn && (!e.watchedOn || inc.watchedOn > e.watchedOn)) e.watchedOn = inc.watchedOn;
      fillIn(e, inc);
    }
    return added;
  }

  function backup(names, lib) {
    return JSON.stringify({ app: 'friday-movie-night', version: 1, names, library: lib });
  }

  function parseBackup(text) {
    const bad = new Error("That doesn't look like a Movie Night backup. Copy the whole backup text and try again.");
    let data;
    try { data = JSON.parse(String(text || '').trim()); } catch (e) { throw bad; }
    if (!data || typeof data !== 'object' || !Array.isArray(data.library)) throw bad;
    const names = Array.isArray(data.names) && data.names.length === 4 ? data.names.map(n => str(n, 20)) : null;
    return { names, library: data.library.map(clean).filter(Boolean) };
  }

  /** Local date as YYYY-MM-DD. */
  function today(d) {
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  const api = { clean, find, add, prune, markWatched, undoWatched, lists, merge, backup, parseBackup, today };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Library = api;
})(typeof window !== 'undefined' ? window : null);
