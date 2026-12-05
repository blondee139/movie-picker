/* Friday Movie Night: pick, rank, watch. Plain JavaScript, no build step. */
{
  'use strict';

  const S = window.Scoring;
  const LIB = window.Library;
  const STORE = 'friday-movie-night-v1';
  const PEOPLE = 4;
  const PERSON_TINT = ['pc0', 'pc1', 'pc2', 'pc3']; // purple, blue, red, yellow
  const IDEAS = ['Toy Story', 'Moana', 'Paddington', 'Kung Fu Panda', 'Frozen', 'Spider-Man', 'Cars', 'The Lego Movie'];
  const KEY_URL = 'https://www.omdbapi.com/apikey.aspx';

  /* ---------- Icons ---------- */

  // Each person's picture, in seat order: Mommy, Daddy, Logan, Dylan.
  const AVATARS = ['❤️', '🚀', '🏈', '🦕'];
  const ICON = {
    speaker: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.5 9.2v5.6h3.8l5.2 4.2V5L7.3 9.2z"/><path d="M15.6 8.9a4.4 4.4 0 0 1 0 6.2M18.3 6.3a8.1 8.1 0 0 1 0 11.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M15.5 15.5L21 21" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>',
    grip: '<svg viewBox="0 0 20 30" aria-hidden="true"><g fill="currentColor"><circle cx="6" cy="7" r="2.3"/><circle cx="14" cy="7" r="2.3"/><circle cx="6" cy="15" r="2.3"/><circle cx="14" cy="15" r="2.3"/><circle cx="6" cy="23" r="2.3"/><circle cx="14" cy="23" r="2.3"/></g></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  /* ---------- State ---------- */

  const blank = () => ({
    names: ['Mommy', 'Daddy', 'Logan', 'Dylan'],
    apiKey: '',
    picks: [null, null, null, null], // { id, title, year, poster, rated }
    phase: 'pick', // pick | vote | results
    ballots: [null, null, null, null], // movie ids, favorite first
    voter: 0,
    ready: false,
    result: null,
    revealed: false,
    setupDone: false,
    namesV2: false,
    library: [], // the family's lists: see library.js
    recorded: null, // tonight's winner as added to Watched, so Vote again can take it back
  });

  function load() {
    const s = blank();
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (saved && typeof saved === 'object') {
        for (const k of Object.keys(s)) if (k in saved) s[k] = saved[k];
      }
    } catch (e) { /* storage blocked or corrupt: start fresh */ }
    for (const k of ['names', 'picks', 'ballots']) {
      if (!Array.isArray(s[k]) || s[k].length !== PEOPLE) s[k] = blank()[k];
    }
    if (!['pick', 'vote', 'results'].includes(s.phase)) s.phase = 'pick';
    if (s.phase !== 'pick' && s.picks.some(p => !p)) s.phase = 'pick';
    if (s.apiKey) s.setupDone = true;
    s.library = Array.isArray(s.library) ? s.library.map(LIB.clean).filter(Boolean) : [];
    if (!s.recorded || typeof s.recorded !== 'object') s.recorded = null;
    // One time: devices still showing the first names (blank and Bryan) switch to Mommy and Daddy.
    if (!s.namesV2) {
      if (!String(s.names[0] || '').trim()) s.names[0] = 'Mommy';
      if (s.names[1] === 'Bryan') s.names[1] = 'Daddy';
      s.namesV2 = true;
    }
    return s;
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* private mode: keep going */ }
  }

  let state = load();
  const ui = {
    search: null, // index of the person searching
    q: '',
    results: [],
    total: 0,
    page: 1,
    status: 'idle', // idle | loading | done | hint | error
    message: '',
    detail: null,
    settings: false,
    confirm: null,
    order: null, // the current voter's working order
    typedWarn: '',
    view: null, // null (movie night) | 'lists' | 'add'
    listTab: 'want',
    adder: null, // who is adding to Want to watch
    confettiShown: false,
  };

  /* ---------- Helpers ---------- */

  const $ = sel => document.querySelector(sel);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const name = i => (state.names[i] || '').trim() || 'Player ' + (i + 1);
  const ids = () => state.picks.map(p => p && p.id);
  const movie = id => state.picks.find(p => p && p.id === id);
  const pickerOf = id => state.picks.findIndex(p => p && p.id === id);
  const real = v => v && v !== 'N/A';
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const hasKey = () => !!(state.apiKey || '').trim();
  const entry = id => LIB.find(state.library, id);
  const onWant = id => { const e = entry(id); return !!(e && e.want); };
  const tcls = i => (i == null || i < 0 ? 'go' : 't' + i);
  const adding = () => ui.view === 'add';
  const typedId = t => 'typed:' + t.toLowerCase();
  // List movies are coloured for whoever picked them tonight, else whoever added them.
  // On the pick screen a saved movie takes tonight's picker's colour; in Lists it keeps the colour of whoever added it.
  const libPoster = (e, tonight) => Object.assign({}, e, { who: tonight && pickerOf(e.id) >= 0 ? pickerOf(e.id) : e.by == null ? -1 : e.by });
  const shortDate = d => {
    const [y, m, day] = String(d).split('-').map(Number);
    return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };
  const standalone = () => window.navigator.standalone === true || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  const cleanTitle = q => String(q || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  // A title card colour that stays the same for the same movie.
  const tint = title => {
    let h = 0;
    for (const ch of String(title || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return 'nc' + (h % 6);
  };

  function announce(text) {
    const live = $('#live');
    live.textContent = '';
    setTimeout(() => { live.textContent = text; }, 30);
  }

  function avatar(i, size) {
    return `<span class="av av${i} ${size || ''}" aria-hidden="true"><span class="emo">${AVATARS[i]}</span></span>`;
  }

  function sayBtn(text, label, size) {
    return `<button type="button" class="say ${size || ''}" data-say="${esc(text)}" aria-label="Hear ${esc(label || text)}" title="Hear it">${ICON.speaker}</button>`;
  }

  function poster(m, cls) {
    if (m && real(m.poster)) {
      return `<img class="poster ${cls || ''}" src="${esc(m.poster)}" alt="" loading="lazy" draggable="false" data-title="${esc(m.title)}">`;
    }
    // A title card takes the colour of whoever picked it.
    const who = !m ? -1 : m.who != null ? m.who : pickerOf(m.id);
    const color = who >= 0 ? PERSON_TINT[who] : tint(m && m.title);
    return `<div class="poster nopic ${color} ${cls || ''}"><span>${esc(m ? m.title : '')}</span></div>`;
  }

  function metaLine(m) {
    return [m.year, real(m.rated) ? 'rated ' + m.rated : '', real(m.runtime) ? m.runtime : ''].filter(Boolean).map(esc).join(', ');
  }

  /* ---------- Speech (the speaker buttons) ---------- */

  const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  let voice = null;
  function pickVoice() {
    const voices = speechSynthesis.getVoices();
    const english = voices.filter(v => /^en[-_]/i.test(v.lang));
    const nice = /samantha|ava|allison|google us english|aria|jenny|zira|karen|serena/i;
    voice = english.find(v => nice.test(v.name) && /US/i.test(v.lang)) || english.find(v => nice.test(v.name)) ||
      english.find(v => /US/i.test(v.lang)) || english[0] || null;
  }
  if (canSpeak) {
    pickVoice();
    if ('onvoiceschanged' in speechSynthesis) speechSynthesis.onvoiceschanged = pickVoice;
  } else {
    document.documentElement.classList.add('no-speech');
  }

  let talking = null;
  function say(text, btn) {
    if (!canSpeak || !text) return;
    try {
      if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
      if (talking) talking.classList.remove('talking');
      const u = new SpeechSynthesisUtterance(text);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else { u.lang = 'en-US'; }
      u.rate = 0.9;
      u.pitch = 1.05;
      talking = btn || null;
      if (talking) talking.classList.add('talking');
      const done = () => { if (btn) btn.classList.remove('talking'); if (talking === btn) talking = null; };
      u.onend = done;
      u.onerror = done;
      setTimeout(done, 8000); // some browsers never fire onend
      speechSynthesis.speak(u);
    } catch (e) { /* no voice available: the button just does nothing */ }
  }

  /* ---------- OMDb (IMDb's movie data and posters) ---------- */

  function fail(code, message) {
    const e = new Error(message);
    e.code = code;
    return e;
  }

  async function omdb(params, key) {
    key = (key || state.apiKey || '').trim();
    if (!key) throw fail('key', 'A grown-up needs to add the movie search key in Settings.');
    const url = 'https://www.omdbapi.com/?' + new URLSearchParams(Object.assign({ apikey: key }, params));
    let res;
    try { res = await fetch(url); } catch (e) {
      throw fail('network', "Can't reach the movie search. Check the internet and try again.");
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    if (!data) throw fail('network', 'The movie search sent back something odd. Try again.');
    if (data.Response === 'False') {
      const msg = String(data.Error || '');
      if (/not found/i.test(msg)) throw fail('notfound', 'No movies found. Try another word.');
      if (/too many/i.test(msg)) throw fail('toomany', 'Lots of movies match. Keep typing to narrow it down.');
      if (/api key|unauthori/i.test(msg)) throw fail('key', "The movie search key isn't working. A grown-up can fix it in Settings.");
      if (/limit/i.test(msg)) throw fail('limit', 'The movie search has hit its limit for today. Try again tomorrow.');
      throw fail('other', msg || 'Something went wrong with the movie search.');
    }
    return data;
  }

  const fromSearch = r => ({ id: r.imdbID, title: r.Title, year: r.Year, poster: r.Poster });

  let searchTimer = 0;
  let searchSeq = 0;

  function onQuery(q) {
    ui.q = q;
    ui.typedWarn = '';
    clearTimeout(searchTimer);
    if (!hasKey()) { paintResults(); return; }
    if (q.trim().length < 2) {
      searchSeq++;
      ui.status = 'idle';
      ui.results = [];
      paintResults();
      return;
    }
    searchTimer = setTimeout(() => runSearch(q, 1), 450);
  }

  async function runSearch(q, page) {
    const seq = ++searchSeq;
    q = q.trim();
    if (page === 1) { ui.status = 'loading'; paintResults(); } else { ui.loadingMore = true; paintResults(); }
    try {
      const data = await omdb({ s: q, type: 'movie', page: String(page) });
      if (seq !== searchSeq) return;
      const found = (data.Search || []).map(fromSearch);
      const merged = page === 1 ? found : ui.results.concat(found);
      const seen = new Set();
      ui.results = merged.filter(r => !seen.has(r.id) && seen.add(r.id));
      ui.total = Number(data.totalResults) || ui.results.length;
      ui.page = page;
      ui.status = 'done';
    } catch (err) {
      if (seq !== searchSeq) return;
      if (page > 1) { ui.status = 'done'; } else {
        ui.results = [];
        ui.status = err.code === 'notfound' || err.code === 'toomany' ? 'hint' : 'error';
        ui.message = err.message;
      }
    }
    ui.loadingMore = false;
    paintResults();
  }

  /* ---------- Views ---------- */

  function render() {
    const app = $('#app');
    if (ui.view === 'lists') app.innerHTML = listsView();
    else if (ui.view === 'add') app.innerHTML = searchView();
    else if (state.phase === 'pick') app.innerHTML = ui.search === null ? homeView() : searchView();
    else if (state.phase === 'vote') app.innerHTML = state.ready ? rankView() : passView();
    else app.innerHTML = state.revealed && state.result ? resultsView() : allVotedView();

    document.querySelectorAll('#steps li').forEach(li => li.classList.toggle('on', !ui.view && li.dataset.step === state.phase));
    $('#lists-btn').classList.toggle('on', !!ui.view);
    if (adding() || (!ui.view && state.phase === 'pick' && ui.search !== null)) bindSearch();
    if (!ui.view && state.phase === 'vote' && state.ready) bindRank();
    renderLayer();
  }

  function homeView() {
    const picked = state.picks.filter(Boolean).length;
    const setup = state.setupDone ? '' : `
      <section class="setup">
        <div>
          <h2>One-time setup for grown-ups</h2>
          <p>Add everyone's names. Movie posters and search are optional, and you can turn them on later.</p>
        </div>
        <button type="button" class="big" data-act="open-settings">Set up</button>
      </section>`;
    return `${setup}
      <section class="intro">
        <h1>Everybody picks a movie</h1>
        <p>Tap your color to find your movie. When all four are in, everyone ranks them and the top score wins.</p>
      </section>
      <div class="who-grid">${[0, 1, 2, 3].map(whoTile).join('')}</div>
      <div class="next">${picked === PEOPLE
        ? '<button type="button" class="big go" data-act="start-vote">Let\'s vote!</button>'
        : `<p class="left">${plural(PEOPLE - picked, 'more pick')} to go</p>`}</div>`;
  }

  function whoTile(i) {
    const m = state.picks[i];
    const n = name(i);
    const body = m ? `
      <div class="who-pick">
        ${poster(m)}
        <div class="who-meta">
          <p class="mt">${esc(m.title)}</p>
          <p class="my">${metaLine(m)}</p>
          <div class="row">${sayBtn(m.title, m.title, 'lg')}<button type="button" class="ghost" data-act="pick" data-i="${i}">Change</button></div>
        </div>
      </div>`
      : `<button type="button" class="pick-btn" data-act="pick" data-i="${i}" aria-label="Pick a movie for ${esc(n)}">${ICON.plus}<span>Pick a movie</span></button>`;
    return `<article class="who t${i}">
      <div class="who-head">${avatar(i)}<h2>${esc(n)}</h2>${sayBtn(n, n)}</div>
      ${body}
    </article>`;
  }

  function searchView() {
    const add = adding();
    const i = add ? ui.adder : ui.search;
    const help = add ? 'Type the name of a movie you want to watch someday.'
      : hasKey() ? 'Type the name of a movie, then tap the speaker on a poster to hear it.' : 'Type the name of a movie, then tap Pick this movie.';
    const adders = add ? `<div class="adder" role="group" aria-label="Who wants to watch it?">
        <span>Who wants it?</span>
        ${[0, 1, 2, 3].map(k => `<button type="button" class="vchip ${ui.adder === k ? 'cur' : ''}" data-act="set-adder" data-i="${k}" aria-pressed="${ui.adder === k}">${avatar(k, 'sm')}<span>${esc(name(k))}</span></button>`).join('')}
      </div>` : '';
    return `<section class="search">
      <div class="search-bar">
        <button type="button" class="icon-btn" data-act="${add ? 'close-add' : 'close-search'}" aria-label="Back">${ICON.back}</button>
        ${add ? '<span class="emo big-emo" aria-hidden="true">🍿</span>' : avatar(i, 'sm')}
        <h1>${add ? 'Add to Want to watch' : `${esc(name(i))}'s pick`}</h1>
        ${sayBtn(help, 'how to pick')}
      </div>
      ${adders}
      <form class="sbox" id="sform" role="search">
        ${hasKey() ? ICON.search : ''}
        <input id="q" type="search" placeholder="Type a movie name" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="${hasKey() ? 'search' : 'done'}" aria-label="Movie name" value="${esc(ui.q)}">
        ${hasKey() ? `<button type="submit" class="big go-btn ${tcls(i)}">Find</button>` : ''}
      </form>
      <div id="results">${resultsHtml()}</div>
    </section>`;
  }

  function resultsHtml() {
    const ideas = `<div class="ideas"><span>Ideas:</span>${IDEAS.map(t => `<button type="button" class="chip" data-act="idea" data-q="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
    const shelves = adding() ? '' : shelvesHtml();
    if (!hasKey()) return typedHtml(ideas, shelves);
    if (ui.status === 'idle') return shelves + ideas + '<p class="msg">Search for any movie. Tap the yellow speaker to hear a title.</p>';
    if (ui.status === 'loading') return `<div class="grid" aria-label="Looking for movies">${'<div class="skel"></div>'.repeat(8)}</div>`;
    if (ui.status === 'hint') return `<p class="msg" role="status">${esc(ui.message)}</p>${useTyped()}${ideas}`;
    if (ui.status === 'error') return `<p class="msg" role="alert">${esc(ui.message)}</p>${useTyped()}`;
    const more = ui.results.length < ui.total
      ? `<div class="more"><button type="button" class="ghost" data-act="more"${ui.loadingMore ? ' disabled' : ''}>${ui.loadingMore ? 'Loading…' : 'Show more movies'}</button></div>` : '';
    return `<div class="grid">${ui.results.map(resultTile).join('')}</div>${more}${useTyped()}`;
  }

  // No search key: the typed name becomes the movie, shown on a title card.
  function typedHtml(ideas, shelves) {
    const t = cleanTitle(ui.q);
    if (!t) return shelves + ideas + '<p class="msg">Type the name of a movie. Tap the yellow speaker to hear it.</p>';
    const id = typedId(t);
    const buttons = adding()
      ? onWant(id) ? `<p class="warn">${esc(t)} is already on Want to watch.</p>`
        : `<button type="button" class="big ${tcls(ui.adder)}" data-act="save-typed">Add to Want to watch</button>`
      : `<button type="button" class="big t${ui.search}" data-act="use-typed">Pick this movie</button>${saveLater(id, 'typed')}`;
    return `<div class="typed">
      ${poster({ title: t, poster: 'N/A', who: adding() ? (ui.adder == null ? -1 : ui.adder) : ui.search })}
      <div class="typed-body">
        <p class="mt">${esc(t)}</p>
        <div class="hear">${sayBtn(t, t, 'xl')}<span>Hear it</span></div>
        ${ui.typedWarn ? `<p class="warn" role="alert">${esc(ui.typedWarn)}</p>` : ''}
        <div class="row">${buttons}</div>
      </div>
    </div>`;
  }

  // While picking: keep a movie for another night.
  function saveLater(id, kind) {
    return onWant(id)
      ? '<p class="saved">🍿 On Want to watch</p>'
      : `<button type="button" class="ghost" data-act="save-${kind}">🍿 Save for later</button>`;
  }

  // While picking: the family's lists, ready to tap.
  function shelvesHtml() {
    const v = LIB.lists(state.library);
    const shelf = (label, emo, list) => !list.length ? '' : `<section class="shelf">
        <h2><span class="emo" aria-hidden="true">${emo}</span> ${label}</h2>
        <div class="shelf-row">${list.map(shelfCard).join('')}</div>
      </section>`;
    return shelf('Want to watch', '🍿', v.want) + shelf('Favorites', '❤️', v.fav.filter(e => !e.want));
  }

  function shelfCard(e) {
    const by = pickerOf(e.id);
    return `<div class="tile">
      <button type="button" class="tile-main" data-act="lib-detail" data-id="${esc(e.id)}">
        ${poster(libPoster(e, true))}
        <span class="tt">${esc(e.title)}</span>
        ${e.year ? `<span class="ty">${esc(e.year)}</span>` : ''}
      </button>
      ${sayBtn(e.title, e.title)}
      ${by >= 0 ? `<span class="taken">${avatar(by, 'xs')}${esc(name(by))}</span>` : ''}
    </div>`;
  }

  // With a search key: a way out when search can't find the movie.
  function useTyped() {
    const t = cleanTitle(ui.q);
    if (!t) return '';
    return `<div class="use-typed">
      ${ui.typedWarn ? `<p class="warn" role="alert">${esc(ui.typedWarn)}</p>` : ''}
      ${adding()
        ? onWant(typedId(t)) ? '' : `<button type="button" class="ghost" data-act="save-typed">Can't find it? Just add “${esc(t)}”</button>`
        : `<button type="button" class="ghost" data-act="use-typed">Can't find it? Just use “${esc(t)}”</button>`}
    </div>`;
  }

  function resultTile(r) {
    const by = pickerOf(r.id);
    const taken = adding()
      ? onWant(r.id) ? '<span class="taken">🍿 On the list</span>' : ''
      : by >= 0 ? `<span class="taken">${avatar(by, 'xs')}${esc(name(by))}</span>` : '';
    return `<div class="tile">
      <button type="button" class="tile-main" data-act="detail" data-id="${esc(r.id)}">
        ${poster(r)}
        <span class="tt">${esc(r.title)}</span>
        <span class="ty">${esc(r.year)}</span>
      </button>
      ${sayBtn(r.title, r.title)}
      ${taken}
    </div>`;
  }

  function listsView() {
    const v = LIB.lists(state.library);
    const tabs = [['want', '🍿', 'Want to watch'], ['fav', '❤️', 'Favorites'], ['watched', '✅', 'Watched']];
    const tab = ui.listTab;
    const items = v[tab];
    const empty = {
      want: 'Nothing here yet. Add movies you want to see someday, or tap Save for later while picking.',
      fav: 'Tap the white heart on any movie to make it a favorite.',
      watched: 'Each movie night winner shows up here with the date you watched it.',
    }[tab];
    const tip = standalone() ? '' : '<p class="tip">Tip: add Movie Night to the Home Screen (tap Share, then Add to Home Screen) so Safari keeps your lists safe. You can also copy a backup in Settings.</p>';
    return `<section class="lists">
      <div class="search-bar">
        <button type="button" class="icon-btn" data-act="close-lists" aria-label="Back">${ICON.back}</button>
        <h1>Our movie lists</h1>
        <button type="button" class="big go add-btn" data-act="open-add">${ICON.plus}<span>Add a movie</span></button>
      </div>
      <div class="tabs" role="tablist">${tabs.map(([k, emo, label]) => `<button type="button" role="tab" class="tab ${k === tab ? 'on' : ''}" aria-selected="${k === tab}" data-act="list-tab" data-tab="${k}" data-label="${label}">
          <span class="emo" aria-hidden="true">${emo}</span><span>${label}</span><b>${v[k].length}</b></button>`).join('')}</div>
      ${items.length ? `<div class="grid">${items.map(e => libTile(e, tab)).join('')}</div>` : `<p class="msg">${empty}</p>`}
      ${tip}
    </section>`;
  }

  function libTile(e, tab) {
    const sub = tab === 'watched' ? 'Watched ' + shortDate(e.watchedOn) : e.year;
    const heart = `<button type="button" class="heart ${e.fav ? 'on' : ''}" data-act="fav" data-id="${esc(e.id)}" aria-pressed="${e.fav}" aria-label="${e.fav ? 'Take off favorites' : 'Make a favorite'}: ${esc(e.title)}">${e.fav ? '❤️' : '🤍'}</button>`;
    let extra = '';
    if (tab === 'want') extra = `<button type="button" class="lib-btn" data-act="remove-want" data-id="${esc(e.id)}">Remove</button>`;
    if (tab === 'watched') extra = e.want ? '<span class="saved">🍿 On the list</span>' : `<button type="button" class="lib-btn" data-act="watch-again" data-id="${esc(e.id)}">Watch again</button>`;
    return `<div class="tile">
      <button type="button" class="tile-main" data-say="${esc(e.title)}" aria-label="Hear ${esc(e.title)}">
        ${poster(libPoster(e))}
        <span class="tt">${esc(e.title)}</span>
        ${sub ? `<span class="ty">${esc(sub)}</span>` : ''}
      </button>
      ${sayBtn(e.title, e.title)}
      ${e.by != null ? `<span class="taken">${avatar(e.by, 'xs')}${esc(name(e.by))}</span>` : ''}
      <div class="lib-actions">${heart}${extra}</div>
    </div>`;
  }

  function passView() {
    const v = state.voter;
    return `<section class="pass t${v}">
      ${avatar(v, 'xl')}
      <div class="pass-title"><h1>Pass to ${esc(name(v))}</h1>${sayBtn('Pass to ' + name(v), 'whose turn it is', 'lg')}</div>
      <p class="hint">Everyone else, no peeking!</p>
      <button type="button" class="big t${v}" data-act="ready">I'm ${esc(name(v))}. Let's go!</button>
      ${voterChips()}
      <button type="button" class="link" data-act="back-to-picks">Change the movies</button>
    </section>`;
  }

  function voterChips() {
    return `<div class="voters" aria-label="Who has voted">${[0, 1, 2, 3].map(i => {
      const voted = !!state.ballots[i];
      const cur = state.phase === 'vote' && i === state.voter;
      const label = voted ? `${name(i)} has voted` : cur ? `${name(i)} is up` : `Switch to ${name(i)}`;
      return `<button type="button" class="vchip ${cur ? 'cur' : ''}" data-act="switch-voter" data-i="${i}" aria-label="${esc(label)}"${voted || cur ? ' disabled' : ''}>
        ${avatar(i, 'sm')}${voted ? `<span class="chk">${ICON.check}</span>` : ''}<span>${esc(name(i))}</span>
      </button>`;
    }).join('')}</div>`;
  }

  function rankView() {
    const v = state.voter;
    if (!ui.order) ui.order = S.shuffle(ids());
    return `<section class="rank-wrap">
      <div class="rank-head">
        ${avatar(v, 'sm')}
        <div>
          <h1>${esc(name(v))}, put your favorite on top</h1>
          <p>Drag the movies. Favorite at the top, least favorite at the bottom.</p>
        </div>
        ${sayBtn('Drag your favorite movie to the top. Put the one you like least at the bottom. Then tap Done.', 'the instructions', 'lg')}
      </div>
      <div class="rank">
        <ol class="places" aria-hidden="true">${[0, 1, 2, 3].map(p => `<li class="place p${p}">${p + 1}<span>${S.ordinal(p).slice(-2)}</span></li>`).join('')}</ol>
        <ul class="rlist" id="rlist" aria-label="Your ranking. Focus a movie and use the up and down arrow keys to move it.">${rankCards()}</ul>
      </div>
      <div class="rank-done"><button type="button" class="big go t${v}" data-act="done-rank">Done!</button></div>
    </section>`;
  }

  function rankCards() {
    return ui.order.map((id, idx) => {
      const m = movie(id);
      const by = pickerOf(id);
      return `<li class="rcard" tabindex="0" data-id="${esc(id)}" aria-label="${esc(S.ordinal(idx))}: ${esc(m.title)}">
        ${poster(m, 'thumb')}
        <div class="rc-text">
          <span class="rc-title">${esc(m.title)}</span>
          <span class="rc-by">${avatar(by, 'xs')}${esc(name(by))}'s pick</span>
        </div>
        ${sayBtn(m.title, m.title)}
        <span class="grip" aria-hidden="true">${ICON.grip}</span>
      </li>`;
    }).join('');
  }

  function allVotedView() {
    return `<section class="pass">
      <h1>Everybody voted!</h1>
      ${voterChips()}
      <p class="hint">Get everyone together for the big reveal.</p>
      <button type="button" class="big go" data-act="reveal">Show the winner!</button>
    </section>`;
  }

  function resultsView() {
    const r = state.result;
    const w = movie(r.winner);
    const by = pickerOf(r.winner);
    const voters = state.ballots.filter(Boolean).length;
    const maxPoints = PEOPLE * voters;
    const colors = ['var(--red)', 'var(--butter)', 'var(--p0)', 'var(--p1)', 'var(--p3)', '#fff'];
    let seed = 7;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const confetti = Array.from({ length: 28 }, (_, k) =>
      `<i style="--x:${(rand() * 100).toFixed(1)}%;--d:${(rand() * 0.9).toFixed(2)}s;--c:${colors[k % colors.length]};--r:${Math.round(rand() * 720 - 360)}deg"></i>`).join('');

    let tie = '';
    const titles = list => list.map(id => movie(id).title).join(' and ');
    if (r.tieBreak.type === 'place') {
      tie = `It was a tie on points with ${esc(titles(r.tieBreak.tiedWith))}. ${esc(w.title)} wins because it got more ${S.ordinal(r.tieBreak.place)}-place votes.`;
    } else if (r.tieBreak.type === 'draw') {
      tie = `It was a perfect tie with ${esc(titles(r.tieBreak.tiedWith))}, so the app picked one at random.`;
    }

    const rows = r.results.map((row, k) => {
      const m = movie(row.id);
      const pct = maxPoints ? Math.round(row.points / maxPoints * 100) : 0;
      return `<li class="srow ${k === 0 ? 'first' : ''}">
        <span class="sp">${k + 1}</span>
        ${poster(m, 'mini')}
        <div><span class="st">${esc(m.title)}</span><span class="sbar"><i style="width:${pct}%"></i></span></div>
        <span class="spts">${plural(row.points, 'point')}</span>
      </li>`;
    }).join('');

    const ballots = state.ballots.map((b, i) => !b ? '' : `<div class="brow">
        <div>${avatar(i, 'xs')}${esc(name(i))}</div>
        <ol>${b.map(id => `<li>${esc(movie(id).title)}</li>`).join('')}</ol>
      </div>`).join('');

    const we = entry(w.id);
    const isFav = !!(we && we.fav);
    const favBtn = `<button type="button" class="ghost tk-fav" data-act="fav" data-id="${esc(w.id)}" aria-pressed="${isFav}">${isFav ? '❤️ A family favorite!' : '🤍 Make it a favorite'}</button>`;
    const others = r.results.slice(1).map(x => x.id);
    const saveOthers = others.every(onWant)
      ? '<p class="saved">🍿 The other movies are saved for next time</p>'
      : '<button type="button" class="ghost" data-act="save-others">🍿 Save the other movies for next time</button>';
    const party = !ui.confettiShown;
    ui.confettiShown = true;

    return `<section class="win">
        ${party ? `<div class="confetti" aria-hidden="true">${confetti}</div>` : ''}
        <div class="ticket ${party ? '' : 'calm'}">
          ${poster(w, 'hero')}
          <div class="tk-body">
            <p class="tk-label">Tonight's movie is</p>
            <h1>${esc(w.title)}</h1>
            <p class="tk-meta">${metaLine(w)}</p>
            <p class="tk-by">${avatar(by, 'xs')}Picked by ${esc(name(by))}</p>
            <div class="row">${sayBtn("Tonight's movie is " + w.title + '!', 'the winner', 'xl')}${favBtn}</div>
          </div>
        </div>
        ${tie ? `<p class="tie">${tie}</p>` : ''}
      </section>
      <section class="board">
        <h2>The scores</h2>
        <ol class="scores">${rows}</ol>
        <p class="how">Each vote gives 4 points for 1st place, 3 for 2nd, 2 for 3rd and 1 for 4th.</p>
        <div class="save-row">${saveOthers}</div>
        <details>
          <summary>How everyone voted</summary>
          <div class="ballots">${ballots}</div>
        </details>
        <div class="row end after">
          <button type="button" class="ghost" data-act="vote-again">Vote again</button>
          <button type="button" class="big" data-act="new-night">New movie night</button>
        </div>
      </section>`;
  }

  /* ---------- Sheets: movie details, settings, confirm ---------- */

  let layerHtml = '';
  function renderLayer() {
    const layer = $('#layer');
    let html = '';
    if (ui.confirm) html = confirmSheet();
    else if (ui.settings) html = settingsSheet();
    else if (ui.detail) html = detailSheet();
    if (html === layerHtml) return;
    layerHtml = html;
    layer.innerHTML = html;
    const first = layer.querySelector('[data-autofocus]') || layer.querySelector('.sheet button, .sheet input');
    if (first) first.focus({ preventScroll: true });
  }

  function detailSheet() {
    const d = ui.detail;
    const me = ui.search;
    const by = pickerOf(d.id);
    const plot = real(d.plot) ? `<p class="plot">${esc(d.plot)}</p>` : d.loading ? '<p class="plot muted">Getting the details…</p>' : '';
    let action;
    if (adding()) {
      action = onWant(d.id)
        ? '<p class="warn">This one is already on Want to watch.</p>'
        : `<button type="button" class="big ${tcls(ui.adder)}" data-act="save-detail" data-autofocus>Add to Want to watch</button>`;
    } else {
      action = by >= 0 && by !== me
        ? `<p class="warn">${esc(name(by))} already picked this one. Choose a different movie.</p>`
        : by === me
          ? `<p class="warn">This is already ${esc(name(me))}'s pick.</p>`
          : `<button type="button" class="big t${me}" data-act="choose" data-autofocus>Pick this movie</button>${saveLater(d.id, 'detail')}`;
    }
    return `<div class="scrim" data-act="close-detail"></div>
      <div class="sheet detail" role="dialog" aria-modal="true" aria-labelledby="dt">
        ${poster(d, 'big')}
        <div class="dbody">
          <h2 id="dt">${esc(d.title)}</h2>
          <p class="dmeta">${metaLine(d)}</p>
          ${plot}
          <div class="hear">${sayBtn(d.title, d.title, 'xl')}<span>Hear the title</span></div>
          <div class="dactions">
            ${action}
            <button type="button" class="ghost" data-act="close-detail">Keep looking</button>
          </div>
        </div>
      </div>`;
  }

  function settingsSheet() {
    return `<div class="scrim" data-act="close-settings"></div>
      <div class="sheet settings" role="dialog" aria-modal="true" aria-labelledby="stt">
        <h2 id="stt">Settings</h2>
        <form id="setform">
          <fieldset>
            <legend>Who's watching</legend>
            ${[0, 1, 2, 3].map(i => `<label class="nrow" for="name${i}">${avatar(i, 'sm')}<span class="sr">Name ${i + 1}</span>
              <input class="field" id="name${i}" value="${esc(state.names[i])}" placeholder="Name" maxlength="20" autocomplete="off"></label>`).join('')}
          </fieldset>
          <fieldset>
            <legend>Movie posters and search (optional)</legend>
            <p class="help">Leave this empty to just type movie names. For posters, search and ratings, get a free OMDb key (it uses IMDb's movie info) at
              <a href="${KEY_URL}" target="_blank" rel="noopener">omdbapi.com</a>: choose the free plan, then click the link in the email they send to turn the key on. Paste it here.</p>
            <div class="keyrow">
              <label class="sr" for="apikey">OMDb key</label>
              <input class="field" id="apikey" value="${esc(state.apiKey)}" placeholder="Paste your key, like 1a2b3c4d" autocomplete="off" autocapitalize="off" spellcheck="false">
              <button type="button" class="ghost" data-act="test-key">Test</button>
            </div>
            <p id="keystatus" class="keystatus" role="status"></p>
          </fieldset>
          <fieldset>
            <legend>Backup</legend>
            <p class="help">Your lists are saved on this device only. Now and then, tap Copy backup and paste it into Notes. To bring lists back, paste a backup below and tap Restore.</p>
            <div class="keyrow"><button type="button" class="ghost" data-act="copy-backup">Copy backup</button></div>
            <label class="sr" for="restore">Paste a backup</label>
            <textarea class="field" id="restore" rows="3" placeholder="Paste a backup here" spellcheck="false" autocapitalize="off"></textarea>
            <div class="keyrow"><button type="button" class="ghost" data-act="restore-backup">Restore</button></div>
            <p id="backupstatus" class="keystatus" role="status"></p>
          </fieldset>
          <div class="row end">
            <button type="button" class="link danger" data-act="new-night">Start over</button>
            <button type="submit" class="big">Save</button>
          </div>
        </form>
      </div>`;
  }

  function confirmSheet() {
    const c = ui.confirm;
    return `<div class="scrim" data-act="confirm-no"></div>
      <div class="sheet confirm" role="alertdialog" aria-modal="true" aria-labelledby="ct">
        <h2 id="ct">${esc(c.title)}</h2>
        <p>${esc(c.text)}</p>
        <div class="row end">
          <button type="button" class="ghost" data-act="confirm-no" data-autofocus>Cancel</button>
          <button type="button" class="big" data-act="confirm-yes">${esc(c.yes)}</button>
        </div>
      </div>`;
  }

  function ask(title, text, yes, onYes) {
    ui.confirm = { title, text, yes, onYes };
    renderLayer();
  }

  /* ---------- Search wiring ---------- */

  function bindSearch() {
    const q = $('#q');
    q.addEventListener('input', () => onQuery(q.value));
    $('#sform').addEventListener('submit', e => {
      e.preventDefault();
      clearTimeout(searchTimer);
      ui.q = q.value;
      if (hasKey() && q.value.trim()) runSearch(q.value, 1);
      q.blur(); // closes the keyboard so the posters or title card show
    });
  }

  function paintResults() {
    const el = $('#results');
    if (el) el.innerHTML = resultsHtml();
  }

  async function openDetail(id) {
    const r = ui.results.find(x => x.id === id);
    if (!r) return;
    ui.detail = Object.assign({}, r, { loading: true });
    renderLayer();
    try {
      const d = await omdb({ i: id, plot: 'short' });
      if (!ui.detail || ui.detail.id !== id) return;
      ui.detail = Object.assign({}, ui.detail, {
        loading: false,
        rated: d.Rated,
        runtime: d.Runtime,
        plot: d.Plot,
        poster: real(d.Poster) ? d.Poster : ui.detail.poster,
      });
    } catch (e) {
      if (ui.detail && ui.detail.id === id) ui.detail = Object.assign({}, ui.detail, { loading: false });
    }
    renderLayer();
  }

  /* ---------- Drag to rank (mouse, finger or pen) ---------- */

  function bindRank() {
    const list = $('#rlist');
    let drag = null;

    list.addEventListener('pointerdown', e => {
      const card = e.target.closest('.rcard');
      if (!card || e.target.closest('button') || drag) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const cards = [...list.children];
      const step = cards[1].getBoundingClientRect().top - cards[0].getBoundingClientRect().top;
      drag = { card, cards, from: cards.indexOf(card), to: cards.indexOf(card), y0: e.clientY, step, on: false, id: e.pointerId };
      try { card.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
    });

    list.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = e.clientY - drag.y0;
      if (!drag.on) {
        if (Math.abs(dy) < 6) return;
        drag.on = true;
        drag.card.classList.add('lifted');
      }
      e.preventDefault();
      const n = drag.cards.length;
      const lo = -drag.from * drag.step - 24;
      const hi = (n - 1 - drag.from) * drag.step + 24;
      drag.card.style.transform = `translateY(${Math.max(lo, Math.min(hi, dy))}px) scale(1.03)`;
      const to = Math.max(0, Math.min(n - 1, Math.round(drag.from + dy / drag.step)));
      if (to === drag.to) return;
      drag.to = to;
      drag.cards.forEach((c, i) => {
        if (c === drag.card) return;
        let shift = 0;
        if (drag.from < to && i > drag.from && i <= to) shift = -drag.step;
        if (drag.from > to && i >= to && i < drag.from) shift = drag.step;
        c.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    });

    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const { from, to, on } = drag;
      drag = null;
      if (on && from !== to && e.type !== 'pointercancel') {
        moveCard(from, to);
      } else {
        paintRank();
      }
    };
    list.addEventListener('pointerup', end);
    list.addEventListener('pointercancel', end);
    list.addEventListener('lostpointercapture', end);

    // Keyboard: arrow keys move the focused movie.
    list.addEventListener('keydown', e => {
      const card = e.target.closest('.rcard');
      if (!card || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const from = ui.order.indexOf(card.dataset.id);
      const to = from + (e.key === 'ArrowUp' ? -1 : 1);
      if (to < 0 || to >= ui.order.length) return;
      moveCard(from, to, true);
    });
  }

  function moveCard(from, to, keepFocus) {
    const id = ui.order[from];
    ui.order = S.move(ui.order, from, to);
    paintRank();
    const card = [...$('#rlist').children].find(c => c.dataset.id === id);
    if (card) {
      card.classList.add('settle');
      if (keepFocus) card.focus();
    }
    announce(`${movie(id).title} is now ${S.ordinal(to)}`);
  }

  function paintRank() {
    const list = $('#rlist');
    if (list) list.innerHTML = rankCards();
  }

  /* ---------- Actions ---------- */

  function resetVotes() {
    state.ballots = [null, null, null, null];
    state.voter = 0;
    state.ready = false;
    state.result = null;
    state.revealed = false;
    ui.order = null;
  }

  function goTop() { window.scrollTo(0, 0); }

  function addToWant(m, by) {
    const e = LIB.add(state.library, m, by == null || by < 0 ? null : by, Date.now());
    save();
    return e;
  }

  // Back to the lists after adding a movie.
  function finishAdd(title) {
    ui.detail = null;
    ui.view = 'lists';
    ui.listTab = 'want';
    searchSeq++;
    render();
    goTop();
    say(`Added ${title} to Want to watch!`);
  }

  // Vote again: tonight's winner hasn't really been watched yet.
  function undoTonight() {
    if (state.recorded) LIB.undoWatched(state.library, state.recorded);
    state.recorded = null;
  }

  function freshSearch() {
    ui.typedWarn = '';
    ui.q = '';
    ui.results = [];
    ui.status = 'idle';
  }

  function pickMovie(m) {
    const i = ui.search;
    state.picks[i] = { id: m.id, title: m.title, year: m.year || '', poster: m.poster || 'N/A', rated: m.rated || '', runtime: m.runtime || '' };
    save();
    say(`${name(i)} picked ${m.title}!`);
    ui.detail = null;
    ui.search = null;
    ui.typedWarn = '';
    render();
    goTop();
  }

  const actions = {
    'open-settings'() { ui.settings = true; renderLayer(); },
    'close-settings'() { ui.settings = false; renderLayer(); },

    pick(el) {
      ui.search = Number(el.dataset.i);
      freshSearch();
      render();
      goTop();
      $('#q').focus();
    },
    'close-search'() { ui.search = null; ui.detail = null; searchSeq++; render(); goTop(); },
    idea(el) {
      const q = $('#q');
      q.value = el.dataset.q;
      ui.q = q.value;
      ui.typedWarn = '';
      clearTimeout(searchTimer);
      if (hasKey()) runSearch(q.value, 1); else paintResults();
    },
    more() { runSearch(ui.q, ui.page + 1); },
    detail(el) { openDetail(el.dataset.id); },
    'close-detail'() { ui.detail = null; renderLayer(); },
    choose() { pickMovie(ui.detail); },
    'use-typed'() {
      const t = cleanTitle(ui.q);
      if (!t) return;
      const id = 'typed:' + t.toLowerCase();
      const by = pickerOf(id);
      if (by >= 0 && by !== ui.search) {
        ui.typedWarn = `${name(by)} already picked ${t}. Choose a different movie.`;
        paintResults();
        return;
      }
      pickMovie({ id, title: t, year: '', poster: 'N/A' });
    },

    'lib-detail'(el) {
      const e = entry(el.dataset.id);
      if (!e) return;
      ui.detail = Object.assign({}, e, { loading: false, who: libPoster(e, true).who });
      renderLayer();
    },
    'save-detail'() {
      const d = ui.detail;
      if (adding()) { addToWant(d, ui.adder); finishAdd(d.title); return; }
      addToWant(d, ui.search);
      renderLayer();
      paintResults();
      say(`Saved ${d.title} for later!`);
    },
    'save-typed'() {
      const t = cleanTitle(ui.q);
      if (!t) return;
      const m = { id: typedId(t), title: t, year: '', poster: 'N/A' };
      if (adding()) { addToWant(m, ui.adder); finishAdd(t); return; }
      addToWant(m, ui.search);
      paintResults();
      say(`Saved ${t} for later!`);
    },

    'open-lists'() { ui.view = 'lists'; ui.listTab = 'want'; ui.detail = null; render(); goTop(); },
    'close-lists'() { ui.view = null; render(); goTop(); },
    'list-tab'(el) {
      ui.listTab = el.dataset.tab;
      render();
      say(el.dataset.label);
    },
    'open-add'() {
      ui.view = 'add';
      freshSearch();
      render();
      goTop();
      $('#q').focus();
    },
    'close-add'() { ui.view = 'lists'; ui.detail = null; searchSeq++; render(); goTop(); },
    'set-adder'(el) {
      const i = Number(el.dataset.i);
      ui.adder = ui.adder === i ? null : i;
      render();
      if (ui.adder === i) say(name(i));
    },
    fav(el) {
      const id = el.dataset.id;
      let e = entry(id);
      if (!e) {
        const m = movie(id);
        if (!m) return;
        e = LIB.add(state.library, m, pickerOf(id), Date.now());
        e.want = false;
      }
      e.fav = !e.fav;
      LIB.prune(state.library, e);
      save();
      render();
      say(e.fav ? `${e.title} is a favorite!` : `${e.title} is off the favorites.`);
    },
    'remove-want'(el) {
      const e = entry(el.dataset.id);
      if (!e) return;
      ask(`Remove ${e.title}?`, 'It comes off Want to watch. You can add it again anytime.', 'Remove', () => {
        e.want = false;
        LIB.prune(state.library, e);
      });
    },
    'watch-again'(el) {
      const e = entry(el.dataset.id);
      if (!e) return;
      e.want = true;
      e.addedAt = Date.now();
      save();
      render();
      say(`${e.title} is back on Want to watch!`);
    },
    'save-others'() {
      state.result.results.slice(1).forEach(row => {
        const m = movie(row.id);
        if (m) LIB.add(state.library, m, pickerOf(row.id), Date.now());
      });
      save();
      render();
      say('Saved for next time!');
    },

    'start-vote'() {
      resetVotes();
      state.phase = 'vote';
      save();
      render();
      goTop();
      say(`Time to vote! Pass to ${name(0)}.`);
    },
    'switch-voter'(el) {
      const i = Number(el.dataset.i);
      if (state.ballots[i]) return;
      state.voter = i;
      save();
      render();
      say(`Pass to ${name(i)}.`);
    },
    ready() {
      state.ready = true;
      ui.order = S.shuffle(ids());
      save();
      render();
      goTop();
    },
    'done-rank'() {
      state.ballots[state.voter] = ui.order.slice();
      const thanks = name(state.voter);
      state.ready = false;
      ui.order = null;
      const next = state.ballots.findIndex(b => !b);
      if (next < 0) {
        state.phase = 'results';
        state.revealed = false;
        say(`Thanks ${thanks}! Everybody voted!`);
      } else {
        state.voter = next;
        say(`Thanks ${thanks}! Now pass to ${name(next)}.`);
      }
      save();
      render();
      goTop();
    },
    'back-to-picks'() {
      ask('Change the movies?', 'Any votes so far will be cleared.', 'Change movies', () => {
        undoTonight();
        resetVotes();
        state.phase = 'pick';
      });
    },
    reveal() {
      state.result = S.tally(ids(), state.ballots);
      state.revealed = true;
      // The winner goes on Watched (and off Want to watch) with today's date.
      undoTonight();
      const w = movie(state.result.winner);
      state.recorded = LIB.markWatched(state.library, w, pickerOf(w.id), LIB.today(new Date()));
      ui.confettiShown = false;
      save();
      render();
      goTop();
      say(`Tonight's movie is ${movie(state.result.winner).title}!`);
    },
    'vote-again'() {
      ask('Vote again?', 'Same four movies, everybody ranks them again.', 'Vote again', () => {
        undoTonight();
        resetVotes();
        state.phase = 'vote';
      });
    },
    'new-night'() {
      ask('Start a new movie night?', 'This clears all four picks and the votes. Names, the search key and your lists stay.', 'Start over', () => {
        resetVotes();
        state.recorded = null; // tonight's winner stays on Watched
        state.picks = [null, null, null, null];
        state.phase = 'pick';
        ui.settings = false;
        ui.search = null;
        ui.view = null;
      });
    },
    'confirm-no'() { ui.confirm = null; renderLayer(); },
    'confirm-yes'() {
      const c = ui.confirm;
      ui.confirm = null;
      c.onYes();
      save();
      render();
      goTop();
    },

    async 'copy-backup'() {
      const status = $('#backupstatus');
      status.className = 'keystatus';
      const text = LIB.backup(state.names, state.library);
      try {
        await navigator.clipboard.writeText(text);
        status.textContent = `Copied a backup of ${plural(state.library.length, 'movie')}. Paste it into Notes to keep it safe.`;
        status.classList.add('ok');
      } catch (e) {
        const box = $('#restore');
        box.value = text;
        box.select();
        status.textContent = 'Copying was blocked, so the backup is in the box above. Select all of it and copy it.';
        status.classList.add('bad');
      }
    },
    'restore-backup'() {
      const status = $('#backupstatus');
      status.className = 'keystatus';
      try {
        const b = LIB.parseBackup($('#restore').value);
        const added = LIB.merge(state.library, b.library);
        if (b.names) {
          state.names = b.names;
          b.names.forEach((n, i) => { $('#name' + i).value = n; });
        }
        save();
        $('#restore').value = '';
        status.textContent = `Restored! ${plural(added, 'movie')} added to your lists.`;
        status.classList.add('ok');
      } catch (e) {
        status.textContent = e.message;
        status.classList.add('bad');
      }
    },

    async 'test-key'() {
      const status = $('#keystatus');
      const key = $('#apikey').value.trim();
      status.className = 'keystatus';
      if (!key) { status.textContent = 'Paste a key first.'; status.classList.add('bad'); return; }
      status.textContent = 'Checking…';
      try {
        await omdb({ s: 'toy story', type: 'movie' }, key);
        status.textContent = 'It works! Tap Save.';
        status.classList.add('ok');
      } catch (e) {
        status.textContent = e.code === 'key'
          ? "That key didn't work. Check it, and make sure you clicked the link in OMDb's email."
          : e.message;
        status.classList.add('bad');
      }
    },
  };

  /* ---------- Global events ---------- */

  document.addEventListener('click', e => {
    const speaker = e.target.closest('[data-say]');
    if (speaker) { say(speaker.dataset.say, speaker); return; }
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = actions[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el); }
  });

  document.addEventListener('submit', e => {
    if (e.target.id !== 'setform') return;
    e.preventDefault();
    for (let i = 0; i < PEOPLE; i++) state.names[i] = $('#name' + i).value.trim();
    state.apiKey = $('#apikey').value.trim();
    state.setupDone = true;
    ui.settings = false;
    save();
    render();
  });

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (ui.confirm) actions['confirm-no']();
    else if (ui.settings) actions['close-settings']();
    else if (ui.detail) actions['close-detail']();
  });

  // A poster that fails to load becomes a colored card with the title on it.
  document.addEventListener('error', e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('poster')) return;
    const div = document.createElement('div');
    div.className = img.className + ' nopic ' + tint(img.dataset.title);
    const span = document.createElement('span');
    span.textContent = img.dataset.title || '';
    div.appendChild(span);
    img.replaceWith(div);
  }, true);

  const friday = S.nextFriday(new Date());
  $('#date').textContent = friday.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  render();
}
