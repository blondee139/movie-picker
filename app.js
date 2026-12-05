/* Friday Movie Night: pick, rank, watch. Plain JavaScript, no build step. */
{
  'use strict';

  const S = window.Scoring;
  const STORE = 'friday-movie-night-v1';
  const PEOPLE = 4;
  const PERSON_TINT = ['nc4', 'nc1', 'nc2', 'nc3']; // orange, blue, green, purple
  const IDEAS = ['Toy Story', 'Moana', 'Paddington', 'Kung Fu Panda', 'Frozen', 'Spider-Man', 'Cars', 'The Lego Movie'];
  const KEY_URL = 'https://www.omdbapi.com/apikey.aspx';

  /* ---------- Icons ---------- */

  const SHAPES = [
    'M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.2 1.2-6.5-4.8-4.6 6.6-.9z', // star
    'M13.6 2L4.5 13.4h6.3L9.6 22l9.9-11.6h-6.4z', // bolt
    'M12 20.8s-7.6-4.6-9.5-9.1C1.1 8.4 3.1 4.8 6.7 4.8c2.1 0 3.6 1.2 4.3 2.6.7-1.4 2.2-2.6 4.3-2.6 3.6 0 5.6 3.6 4.2 6.9-1.9 4.5-9.5 9.1-9.5 9.1z', // heart
    'M19.8 14.6A8.4 8.4 0 0 1 9.4 4.2 8.4 8.4 0 1 0 19.8 14.6z', // moon
  ];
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
    return `<span class="av av${i} ${size || ''}" aria-hidden="true"><svg viewBox="0 0 24 24"><path fill="currentColor" d="${SHAPES[i]}"/></svg></span>`;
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
    if (state.phase === 'pick') app.innerHTML = ui.search === null ? homeView() : searchView();
    else if (state.phase === 'vote') app.innerHTML = state.ready ? rankView() : passView();
    else app.innerHTML = state.revealed && state.result ? resultsView() : allVotedView();

    document.querySelectorAll('#steps li').forEach(li => li.classList.toggle('on', li.dataset.step === state.phase));
    if (state.phase === 'pick' && ui.search !== null) bindSearch();
    if (state.phase === 'vote' && state.ready) bindRank();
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
    const i = ui.search;
    return `<section class="search">
      <div class="search-bar">
        <button type="button" class="icon-btn" data-act="close-search" aria-label="Back">${ICON.back}</button>
        ${avatar(i, 'sm')}
        <h1>${esc(name(i))}'s pick</h1>
        ${sayBtn(hasKey() ? 'Type the name of a movie, then tap the speaker on a poster to hear it.' : 'Type the name of a movie, then tap Pick this movie.', 'how to pick')}
      </div>
      <form class="sbox" id="sform" role="search">
        ${hasKey() ? ICON.search : ''}
        <input id="q" type="search" placeholder="Type a movie name" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="${hasKey() ? 'search' : 'done'}" aria-label="Movie name" value="${esc(ui.q)}">
        ${hasKey() ? `<button type="submit" class="big go-btn t${i}">Find</button>` : ''}
      </form>
      <div id="results">${resultsHtml()}</div>
    </section>`;
  }

  function resultsHtml() {
    const ideas = `<div class="ideas"><span>Ideas:</span>${IDEAS.map(t => `<button type="button" class="chip" data-act="idea" data-q="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
    if (!hasKey()) return typedHtml(ideas);
    if (ui.status === 'idle') return ideas + '<p class="msg">Search for any movie. Tap the yellow speaker to hear a title.</p>';
    if (ui.status === 'loading') return `<div class="grid" aria-label="Looking for movies">${'<div class="skel"></div>'.repeat(8)}</div>`;
    if (ui.status === 'hint') return `<p class="msg" role="status">${esc(ui.message)}</p>${useTyped()}${ideas}`;
    if (ui.status === 'error') return `<p class="msg" role="alert">${esc(ui.message)}</p>${useTyped()}`;
    const more = ui.results.length < ui.total
      ? `<div class="more"><button type="button" class="ghost" data-act="more"${ui.loadingMore ? ' disabled' : ''}>${ui.loadingMore ? 'Loading…' : 'Show more movies'}</button></div>` : '';
    return `<div class="grid">${ui.results.map(resultTile).join('')}</div>${more}${useTyped()}`;
  }

  // No search key: the typed name becomes the movie, shown on a title card.
  function typedHtml(ideas) {
    const t = cleanTitle(ui.q);
    if (!t) return ideas + '<p class="msg">Type the name of a movie. Tap the yellow speaker to hear it.</p>';
    return `<div class="typed">
      ${poster({ title: t, poster: 'N/A', who: ui.search })}
      <div class="typed-body">
        <p class="mt">${esc(t)}</p>
        <div class="hear">${sayBtn(t, t, 'xl')}<span>Hear it</span></div>
        ${ui.typedWarn ? `<p class="warn" role="alert">${esc(ui.typedWarn)}</p>` : ''}
        <button type="button" class="big t${ui.search}" data-act="use-typed">Pick this movie</button>
      </div>
    </div>`;
  }

  // With a search key: a way out when search can't find the movie.
  function useTyped() {
    const t = cleanTitle(ui.q);
    if (!t) return '';
    return `<div class="use-typed">
      ${ui.typedWarn ? `<p class="warn" role="alert">${esc(ui.typedWarn)}</p>` : ''}
      <button type="button" class="ghost" data-act="use-typed">Can't find it? Just use “${esc(t)}”</button>
    </div>`;
  }

  function resultTile(r) {
    const by = pickerOf(r.id);
    const taken = by >= 0 ? `<span class="taken">${avatar(by, 'xs')}${esc(name(by))}</span>` : '';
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
      <div class="rank-done"><button type="button" class="big go" data-act="done-rank">Done!</button></div>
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
    const colors = ['var(--red)', 'var(--butter)', 'var(--p1)', 'var(--p2)', 'var(--p3)', 'var(--p0)'];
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

    return `<section class="win">
        <div class="confetti" aria-hidden="true">${confetti}</div>
        <div class="ticket">
          ${poster(w, 'hero')}
          <div class="tk-body">
            <p class="tk-label">Tonight's movie is</p>
            <h1>${esc(w.title)}</h1>
            <p class="tk-meta">${metaLine(w)}</p>
            <p class="tk-by">${avatar(by, 'xs')}Picked by ${esc(name(by))}</p>
            ${sayBtn("Tonight's movie is " + w.title + '!', 'the winner', 'xl')}
          </div>
        </div>
        ${tie ? `<p class="tie">${tie}</p>` : ''}
      </section>
      <section class="board">
        <h2>The scores</h2>
        <ol class="scores">${rows}</ol>
        <p class="how">Each vote gives 4 points for 1st place, 3 for 2nd, 2 for 3rd and 1 for 4th.</p>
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
    else if (ui.detail && ui.search !== null) html = detailSheet();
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
    const action = by >= 0 && by !== me
      ? `<p class="warn">${esc(name(by))} already picked this one. Choose a different movie.</p>`
      : by === me
        ? `<p class="warn">This is already ${esc(name(me))}'s pick.</p>`
        : `<button type="button" class="big t${me}" data-act="choose" data-autofocus>Pick this movie</button>`;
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
      ui.typedWarn = '';
      ui.q = '';
      ui.results = [];
      ui.status = 'idle';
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
        resetVotes();
        state.phase = 'pick';
      });
    },
    reveal() {
      state.result = S.tally(ids(), state.ballots);
      state.revealed = true;
      save();
      render();
      goTop();
      say(`Tonight's movie is ${movie(state.result.winner).title}!`);
    },
    'vote-again'() {
      ask('Vote again?', 'Same four movies, everybody ranks them again.', 'Vote again', () => {
        resetVotes();
        state.phase = 'vote';
      });
    },
    'new-night'() {
      ask('Start a new movie night?', 'This clears all four picks and the votes. Names and the search key stay.', 'Start over', () => {
        resetVotes();
        state.picks = [null, null, null, null];
        state.phase = 'pick';
        ui.settings = false;
        ui.search = null;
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
