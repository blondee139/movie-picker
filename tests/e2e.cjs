/*
 * End-to-end check of the whole movie night in a real browser, with OMDb replaced by a fake.
 * Run: node tests/e2e.cjs            (set SHOTS=/some/dir to save screenshots)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = process.env.SHOTS || '';
const KEY = 'testkey';

const CATALOG = [
  ['tt3521164', 'Moana', '2016', 'PG', '107 min', '#1d8fb8'],
  ['tt13622970', 'Moana 2', '2024', 'PG', '100 min', '#147a9c'],
  ['tt0317219', 'Cars', '2006', 'G', '117 min', '#d23a2a'],
  ['tt1216475', 'Cars 2', '2011', 'G', '106 min', '#b0301f'],
  ['tt1109624', 'Paddington', '2014', 'PG', '95 min', '#2b4f9c'],
  ['tt4468740', 'Paddington 2', '2017', 'PG', '103 min', '#334f8a'],
  ['tt2294629', 'Frozen', '2013', 'PG', '102 min', '#5aa3d6'],
  ['tt4520988', 'Frozen II', '2019', 'PG', '103 min', '#6b6fc9'],
  ['tt0114709', 'Toy Story', '1995', 'G', '81 min', null], // no poster: tests the fallback card
].map(([id, title, year, rated, runtime, color]) => ({ id, title, year, rated, runtime, color }));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

function serve() {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(buf);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function fakeServices(ctx) {
  await ctx.route('https://www.omdbapi.com/**', route => {
    const u = new URL(route.request().url());
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (u.searchParams.get('apikey') !== KEY) return json(401, { Response: 'False', Error: 'Invalid API key!' });
    const s = u.searchParams.get('s');
    const i = u.searchParams.get('i');
    const posterOf = m => (m.color ? `https://posters.test/${m.id}.svg` : 'N/A');
    if (s != null) {
      if (s.trim().length < 3) return json(200, { Response: 'False', Error: 'Too many results.' });
      const hits = CATALOG.filter(m => m.title.toLowerCase().includes(s.toLowerCase()));
      if (!hits.length) return json(200, { Response: 'False', Error: 'Movie not found!' });
      return json(200, { Response: 'True', totalResults: String(hits.length), Search: hits.map(m => ({ Title: m.title, Year: m.year, imdbID: m.id, Type: 'movie', Poster: posterOf(m) })) });
    }
    const m = CATALOG.find(x => x.id === i);
    if (!m) return json(200, { Response: 'False', Error: 'Incorrect IMDb ID.' });
    return json(200, { Response: 'True', Title: m.title, Year: m.year, Rated: m.rated, Runtime: m.runtime, Plot: `A short plot for ${m.title}.`, Poster: posterOf(m), imdbID: m.id });
  });
  await ctx.route('https://posters.test/**', route => {
    const id = path.basename(new URL(route.request().url()).pathname, '.svg');
    const m = CATALOG.find(x => x.id === id);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><rect width="200" height="300" fill="${m.color}"/><circle cx="100" cy="120" r="50" fill="rgba(255,255,255,.35)"/><text x="100" y="250" font-size="26" font-family="sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${m.title}</text></svg>`;
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
  });
}

let failures = 0;
function check(cond, label) {
  if (cond) console.log('  ok   ' + label);
  else { failures++; console.log('  FAIL ' + label); }
}

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });
}

async function noSideScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
}

function watchErrors(page, bucket) {
  page.on('pageerror', e => bucket.push('pageerror: ' + e.message));
  page.on('console', m => {
    // The 401 is the deliberate bad-key test; fonts may be unreachable offline.
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|status of 401/.test(m.text())) bucket.push('console: ' + m.text());
  });
}

async function order(page) {
  return page.$$eval('#rlist .rcard .rc-title', els => els.map(e => e.textContent));
}

async function mouseDrag(page, from, to) {
  const cards = page.locator('#rlist .rcard');
  const a = await cards.nth(from).boundingBox();
  const b = await cards.nth(to).boundingBox();
  const x = a.x + a.width * 0.4;
  const y0 = a.y + a.height / 2;
  const y1 = b.y + b.height / 2;
  await page.mouse.move(x, y0);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(x, y0 + (y1 - y0) * k / 12);
  await page.mouse.up();
}

async function touchDrag(page, cdp, from, to) {
  const cards = page.locator('#rlist .rcard');
  const a = await cards.nth(from).boundingBox();
  const b = await cards.nth(to).boundingBox();
  const x = a.x + a.width * 0.4;
  const y0 = a.y + a.height / 2;
  const y1 = b.y + b.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  for (let k = 1; k <= 12; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * k / 12 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Reorder the list into `target` by dragging one card at a time. */
async function rankBy(page, target, dragFn) {
  for (let p = 0; p < target.length; p++) {
    const now = await order(page);
    const j = now.indexOf(target[p]);
    if (j !== p) await dragFn(page, j, p);
  }
}

async function main() {
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const errors = [];

  /* ---- Tablet: the full evening ---- */
  console.log('Tablet, full evening');
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  await fakeServices(ctx);
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(url);

  check(await page.locator('.setup').isVisible(), 'first visit shows the grown-up setup card');
  check((await page.locator('.who h2').allTextContents()).join(',') === 'Mommy,Daddy,Logan,Dylan', 'names start as Mommy, Daddy, Logan, Dylan');
  await shot(page, '01-first-visit');

  /* No search key: type the movie names */
  await page.click('[data-act="pick"][data-i="0"]');
  check(await page.locator('#q').isVisible() && !(await page.locator('.settings').count()), 'without a key, picking opens a type-the-name screen');
  await page.fill('#q', '  The   Wild Robot ');
  check((await page.textContent('.typed .mt')) === 'The Wild Robot', 'the typed name shows on a title card, tidied up');
  check(await page.locator('.typed .say').isVisible(), 'the typed name has a speaker button');
  await page.press('#q', 'Enter');
  check(await page.locator('.typed').isVisible(), 'pressing Enter keeps the title card on screen');
  await shot(page, '02a-typed');
  await page.click('[data-act="use-typed"]');
  check((await page.textContent('.who.t0 .mt')) === 'The Wild Robot', 'the typed movie becomes the pick');
  await page.click('[data-act="pick"][data-i="1"]');
  await page.fill('#q', 'the wild robot');
  await page.click('[data-act="use-typed"]');
  check(/already picked/.test(await page.textContent('.typed .warn')), 'typing a name someone already picked is blocked');
  await page.fill('#q', 'Inside Out');
  check(!(await page.locator('.typed .warn').count()), 'the warning clears when the name changes');
  await page.click('[data-act="use-typed"]');
  await page.click('[data-act="pick"][data-i="2"]');
  await page.click('[data-act="idea"][data-q="Moana"]');
  await page.click('[data-act="use-typed"]');
  check((await page.textContent('.who.t2 .mt')) === 'Moana', 'an idea button fills in the name');
  await page.click('[data-act="pick"][data-i="3"]');
  await page.fill('#q', 'Elio');
  await page.click('[data-act="use-typed"]');
  check(await page.locator('[data-act="start-vote"]').isVisible(), "Let's vote appears with four typed movies");
  await shot(page, '02b-typed-home');
  await page.click('[data-act="start-vote"]');
  for (let v = 0; v < 4; v++) {
    await page.click('[data-act="ready"]');
    await page.locator('#rlist .rcard').first().waitFor();
    await page.click('[data-act="done-rank"]');
  }
  await page.click('[data-act="reveal"]');
  const typedTitles = ['The Wild Robot', 'Inside Out', 'Moana', 'Elio'];
  check(typedTitles.includes(await page.textContent('.ticket h1')), 'a typed movie can win');
  const total = (await page.$$eval('.spts', els => els.map(e => parseInt(e.textContent, 10)))).reduce((a, b) => a + b, 0);
  check(total === 40, 'all 40 points are counted');
  await page.click('[data-act="new-night"]');
  await page.click('[data-act="confirm-yes"]');
  check(await page.locator('.setup').isVisible(), 'setup card stays until settings are saved');

  /* Add names and a search key */
  await page.click('.top [data-act="open-settings"]');
  await page.fill('#name0', 'Sam');
  await page.fill('#apikey', 'wrong');
  await page.click('[data-act="test-key"]');
  await page.locator('#keystatus.bad').waitFor();
  check(/didn't work/.test(await page.textContent('#keystatus')), 'a bad key is reported');
  await page.fill('#apikey', KEY);
  await page.click('[data-act="test-key"]');
  await page.locator('#keystatus.ok').waitFor();
  check(true, 'a good key passes the test');
  await shot(page, '02-settings');
  await page.click('#setform button[type="submit"]');
  check(!(await page.locator('.setup').count()), 'setup card is gone after saving');
  check((await page.locator('.who h2').first().textContent()) === 'Sam', 'saved name shows on the home screen');

  const picks = ['Moana', 'Cars', 'Paddington', 'Frozen'];
  for (let i = 0; i < 4; i++) {
    await page.click(`[data-act="pick"][data-i="${i}"]`);
    if (i === 0) {
      await page.fill('#q', 'zzzz');
      await page.locator('#results .msg', { hasText: 'No movies found' }).waitFor({ timeout: 5000 }).catch(() => {});
      check(/No movies found/.test(await page.textContent('#results')), 'search with no matches says so');
      check(/Just use/.test(await page.textContent('#results .use-typed')), "search offers to use the typed name when it can't find a movie");
      await page.fill('#q', 'mo');
      await page.locator('#results .msg', { hasText: 'Keep typing' }).waitFor();
      check(true, 'too-short search asks for more letters');
    }
    if (i === 2) {
      // Logan tries Daddy's movie first
      await page.fill('#q', 'Cars');
      await page.locator('.tile').first().waitFor();
      check(await page.locator('.tile:has(.tt:text-is("Cars")) .taken').isVisible(), 'search results mark movies already picked');
      await page.click('.tile:has(.tt:text-is("Cars")) .tile-main');
      await page.locator('.warn').waitFor();
      check(/already picked/.test(await page.textContent('.warn')), 'cannot pick a movie someone else picked');
      await page.click('.sheet [data-act="close-detail"]');
    }
    await page.fill('#q', picks[i]);
    await page.locator(`.tile:has(.tt:text-is("${picks[i]}"))`).waitFor();
    if (i === 0) {
      await page.locator('.tile img.poster').first().evaluate(img => img.complete || new Promise(r => { img.onload = r; img.onerror = r; }));
      await shot(page, '03-search');
    }
    await page.click(`.tile:has(.tt:text-is("${picks[i]}")) .tile-main`);
    await page.locator('.detail .plot:not(.muted)').waitFor();
    check(/rated/.test(await page.textContent('.dmeta')), `${picks[i]} detail shows the rating`);
    if (i === 0) await shot(page, '04-detail');
    await page.click('[data-act="choose"]');
    await page.locator(`.who.t${i} .mt`, { hasText: picks[i] }).waitFor();
  }
  check(await page.locator('[data-act="start-vote"]').isVisible(), "Let's vote appears once all four have picked");
  await shot(page, '05-all-picked');

  // Toy Story has no poster: check the fallback card in search
  await page.click('[data-act="pick"][data-i="3"]');
  await page.click('[data-act="idea"][data-q="Toy Story"]');
  await page.locator('.tile .nopic').waitFor();
  check(true, 'a movie without a poster gets a title card instead');
  await page.click('[data-act="close-search"]');

  await page.click('[data-act="start-vote"]');
  const ballots = [
    ['Moana', 'Cars', 'Paddington', 'Frozen'],
    ['Cars', 'Moana', 'Frozen', 'Paddington'],
    ['Paddington', 'Moana', 'Cars', 'Frozen'],
    ['Moana', 'Frozen', 'Cars', 'Paddington'],
  ];
  const voterNames = ['Sam', 'Daddy', 'Logan', 'Dylan'];
  for (let v = 0; v < 4; v++) {
    check((await page.textContent('.pass h1')) === `Pass to ${voterNames[v]}`, `pass screen hands the device to ${voterNames[v]}`);
    if (v === 1) await shot(page, '06-pass');
    await page.click('[data-act="ready"]');
    await page.locator('#rlist .rcard').first().waitFor();
    if (v < 3) {
      await rankBy(page, ballots[v], mouseDrag);
    } else {
      // Dylan uses the keyboard (also how screen reader users rank)
      for (let p = 0; p < 4; p++) {
        let now = await order(page);
        let j = now.indexOf(ballots[v][p]);
        while (j > p) {
          await page.locator('#rlist .rcard').nth(j).focus();
          await page.keyboard.press('ArrowUp');
          now = await order(page);
          j = now.indexOf(ballots[v][p]);
        }
      }
    }
    check(JSON.stringify(await order(page)) === JSON.stringify(ballots[v]), `${voterNames[v]}'s ranking lands in the intended order`);
    if (v === 0) await shot(page, '07-rank');
    await page.click('[data-act="done-rank"]');
  }

  check((await page.textContent('.pass h1')) === 'Everybody voted!', 'after four votes, the reveal screen appears');
  await page.click('[data-act="reveal"]');
  await page.locator('.ticket h1').waitFor();
  check((await page.textContent('.ticket h1')) === 'Moana', 'Moana wins');
  const scores = await page.$$eval('.srow', rows => rows.map(r => r.querySelector('.st').textContent + ' ' + r.querySelector('.spts').textContent));
  check(JSON.stringify(scores) === JSON.stringify(['Moana 14 points', 'Cars 11 points', 'Paddington 8 points', 'Frozen 7 points']), 'scores are 14, 11, 8, 7');
  await page.waitForTimeout(3200); // let the confetti finish
  await shot(page, '08-results');

  await page.reload();
  check((await page.textContent('.ticket h1')) === 'Moana', 'results survive a page reload');

  await page.click('[data-act="new-night"]');
  await page.click('[data-act="confirm-yes"]');
  check((await page.locator('.pick-btn').count()) === 4, 'New movie night clears all four picks');
  check(!(await page.locator('.setup').count()), 'names and key are kept for next week');

  /* ---- Lists: Want to watch, Favorites, Watched ---- */
  console.log('Lists');
  const lc = await browser.newContext({ viewport: { width: 1024, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await fakeServices(lc);
  const lp = await lc.newPage();
  watchErrors(lp, errors);
  const tiles = () => lp.$$eval('.lists .tile .tt', els => els.map(e => e.textContent));
  const addTyped = async (title, who) => {
    await lp.click('[data-act="open-add"]');
    if (who != null) await lp.click(`[data-act="set-adder"][data-i="${who}"]`);
    await lp.fill('#q', title);
    await lp.click('[data-act="save-typed"]');
  };
  await lp.goto(url);
  await lp.click('#lists-btn');
  check(/Nothing here yet/.test(await lp.textContent('.lists .msg')), 'lists start empty');
  await addTyped('Bluey', 3);
  check((await tiles()).includes('Bluey'), 'a typed movie lands on Want to watch');
  check((await lp.locator('.lists .tile:has(.tt:text-is("Bluey")) .nopic.pc3').count()) === 1, "it shows in Dylan's yellow");
  await addTyped('Zootopia', 2);
  await addTyped('Cats', null);
  await lp.click('[data-act="open-add"]');
  await lp.fill('#q', 'bluey');
  check(/already on Want to watch/.test(await lp.textContent('#results')), 'adding the same movie twice is caught');
  await lp.click('[data-act="close-add"]');
  await lp.click('.lists .tile:has(.tt:text-is("Cats")) [data-act="remove-want"]');
  await lp.click('[data-act="confirm-yes"]');
  check(!(await tiles()).includes('Cats'), 'Remove takes a movie off the list');
  await lp.click('.lists .tile:has(.tt:text-is("Zootopia")) [data-act="fav"]');
  await shot(lp, '12-lists');
  await lp.click('[data-act="list-tab"][data-tab="fav"]');
  check((await tiles()).join() === 'Zootopia', 'the heart puts a movie on Favorites');
  await lp.click('[data-act="close-lists"]');

  await lp.click('[data-act="pick"][data-i="0"]');
  check(await lp.locator('.shelf .tt', { hasText: 'Bluey' }).isVisible(), 'the pick screen shows Want to watch movies');
  await shot(lp, '13-shelf');
  await lp.click('.shelf .tile:has(.tt:text-is("Bluey")) .tile-main');
  await lp.click('[data-act="choose"]');
  check((await lp.textContent('.who.t0 .mt')) === 'Bluey', 'tapping a list movie picks it');
  await lp.click('[data-act="pick"][data-i="1"]');
  check(await lp.locator('.shelf .tile:has(.tt:text-is("Bluey")) .taken').isVisible(), 'list movies picked by someone else are marked');
  await lp.fill('#q', 'Up');
  await lp.click('[data-act="save-typed"]');
  check(/On Want to watch/.test(await lp.textContent('.typed')), 'Save for later works while picking');
  await lp.fill('#q', 'Elf');
  await lp.click('[data-act="use-typed"]');
  await lp.click('[data-act="pick"][data-i="2"]');
  await lp.click('.shelf .tile:has(.tt:text-is("Zootopia")) .tile-main');
  await lp.click('[data-act="choose"]');
  await lp.click('[data-act="pick"][data-i="3"]');
  await lp.fill('#q', 'Cars');
  await lp.click('[data-act="use-typed"]');

  await lp.click('[data-act="start-vote"]');
  for (let v = 0; v < 4; v++) {
    await lp.click('[data-act="ready"]');
    await lp.locator('#rlist .rcard').first().waitFor();
    let j = (await order(lp)).indexOf('Bluey');
    while (j > 0) {
      await lp.locator('#rlist .rcard').nth(j).focus();
      await lp.keyboard.press('ArrowUp');
      j--;
    }
    await lp.click('[data-act="done-rank"]');
  }
  await lp.click('[data-act="reveal"]');
  check((await lp.textContent('.ticket h1')) === 'Bluey', 'Bluey wins');
  await lp.click('.ticket [data-act="fav"]');
  check(/favorite!/.test(await lp.textContent('.ticket [data-act="fav"]')), 'the winner can be made a favorite');
  check(!(await lp.locator('.confetti').count()), 'tapping the heart does not replay the confetti');
  await lp.click('[data-act="save-others"]');
  check(await lp.locator('.save-row .saved').isVisible(), 'the other movies can be saved for next time');
  await shot(lp, '14-results-lists');

  await lp.click('#lists-btn');
  const want = await tiles();
  check(!want.includes('Bluey'), 'the winner leaves Want to watch');
  check(['Zootopia', 'Up', 'Elf', 'Cars'].every(t => want.includes(t)), 'Want to watch has the other movies and Up');
  await lp.click('[data-act="list-tab"][data-tab="watched"]');
  check((await tiles()).join() === 'Bluey' && /^Watched /.test(await lp.textContent('.lists .tile .ty')), 'Watched shows the winner with the date');
  check((await lp.locator('.lists .tile .nopic.pc3').count()) === 1, "in Lists, Bluey keeps the yellow of Dylan, who added it");
  await shot(lp, '15-watched');
  await lp.click('[data-act="list-tab"][data-tab="fav"]');
  check((await tiles()).sort().join() === 'Bluey,Zootopia', 'Favorites has Bluey and Zootopia');

  await lp.click('[data-act="close-lists"]');
  await lp.click('[data-act="vote-again"]');
  await lp.click('[data-act="confirm-yes"]');
  await lp.click('#lists-btn');
  await lp.click('[data-act="list-tab"][data-tab="watched"]');
  check(/Each movie night winner/.test(await lp.textContent('.lists')), 'Vote again takes the winner back off Watched');
  await lp.click('[data-act="list-tab"][data-tab="want"]');
  check((await tiles()).includes('Bluey'), 'and puts it back on Want to watch');

  await lp.click('.top [data-act="open-settings"]');
  await lp.click('[data-act="copy-backup"]');
  await lp.locator('#backupstatus.ok').waitFor();
  const backupText = await lp.evaluate(() => navigator.clipboard.readText());
  check(/friday-movie-night/.test(backupText), 'Copy backup puts the lists on the clipboard');
  await lp.evaluate(() => localStorage.clear());
  await lp.reload();
  await lp.click('#lists-btn');
  check(/Nothing here yet/.test(await lp.textContent('.lists .msg')), 'lists are empty after the device is wiped');
  await lp.click('.top [data-act="open-settings"]');
  await lp.fill('#restore', 'not a backup');
  await lp.click('[data-act="restore-backup"]');
  check(/doesn't look like/.test(await lp.textContent('#backupstatus')), 'a bad paste is explained');
  await lp.fill('#restore', backupText);
  await lp.click('[data-act="restore-backup"]');
  await lp.locator('#backupstatus.ok').waitFor();
  await lp.click('#setform button[type="submit"]');
  const restored = await tiles();
  check(['Bluey', 'Zootopia', 'Up'].every(t => restored.includes(t)), 'Restore brings the lists back');
  await lp.setViewportSize({ width: 375, height: 800 });
  check(await noSideScroll(lp), 'phone: lists have no sideways scroll');
  await shot(lp, '16-phone-lists');
  await lp.click('[data-act="close-lists"]');
  await lp.click('[data-act="pick"][data-i="1"]');
  check(await noSideScroll(lp), 'phone: pick screen with shelves has no sideways scroll');

  /* ---- Phone: finger dragging and narrow layout ---- */
  console.log('Phone, finger drag and layout');
  const phone = await browser.newContext({ ...devices['Pixel 7'] });
  await fakeServices(phone);
  const seeded = {
    names: ['Sam', 'Daddy', 'Logan', 'Dylan'], apiKey: KEY, phase: 'vote', voter: 0, ready: false,
    picks: ['tt3521164', 'tt0317219', 'tt1109624', 'tt0114709'].map(id => {
      const m = CATALOG.find(x => x.id === id);
      return { id, title: m.title, year: m.year, rated: m.rated, poster: m.color ? `https://posters.test/${id}.svg` : 'N/A' };
    }),
    ballots: [null, null, null, null], result: null, revealed: false,
  };
  await phone.addInitScript(s => {
    if (!localStorage.getItem('friday-movie-night-v1')) localStorage.setItem('friday-movie-night-v1', s);
  }, JSON.stringify(seeded));
  const pp = await phone.newPage();
  watchErrors(pp, errors);
  await pp.goto(url);
  check(await noSideScroll(pp), 'phone: pass screen has no sideways scroll');
  await pp.click('[data-act="ready"]');
  await pp.locator('#rlist .rcard').first().waitFor();
  const cdp = await phone.newCDPSession(pp);
  const before = await order(pp);
  const wanted = [before[3], before[0], before[1], before[2]];
  await touchDrag(pp, cdp, 3, 0);
  check(JSON.stringify(await order(pp)) === JSON.stringify(wanted), 'phone: dragging with a finger moves the bottom movie to the top');
  check(await noSideScroll(pp), 'phone: ranking screen has no sideways scroll');
  await shot(pp, '09-phone-rank');

  await pp.evaluate(() => localStorage.clear());
  await pp.evaluate(s => localStorage.setItem('friday-movie-night-v1', s), JSON.stringify({ ...seeded, phase: 'pick' }));
  await pp.reload();
  check(await noSideScroll(pp), 'phone: home screen has no sideways scroll');
  await shot(pp, '10-phone-home');
  await pp.click('[data-act="pick"][data-i="3"]');
  await pp.fill('#q', 'Frozen');
  await pp.locator('.tile').first().waitFor();
  check(await noSideScroll(pp), 'phone: search screen has no sideways scroll');

  /* ---- A device that saved the first names gets Mommy and Daddy ---- */
  const old = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  await old.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('friday-movie-night-v1', JSON.stringify({ names: ['', 'Bryan', 'Logan', 'Dylan'], picks: [null, null, null, null], phase: 'pick' }));
    }
  });
  const op = await old.newPage();
  watchErrors(op, errors);
  await op.goto(url);
  check((await op.locator('.who h2').allTextContents()).join(',') === 'Mommy,Daddy,Logan,Dylan', 'saved old names switch to Mommy and Daddy');
  await op.click('.top [data-act="open-settings"]');
  await op.fill('#name1', 'Bryan');
  await op.click('#setform button[type="submit"]');
  await op.reload();
  check((await op.locator('.who h2').nth(1).textContent()) === 'Bryan', 'the switch happens only once, so names can still be changed');

  /* ---- Narrowest phone and dark mode ---- */
  const tiny = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'dark' });
  await fakeServices(tiny);
  await tiny.addInitScript(s => localStorage.setItem('friday-movie-night-v1', s),
    JSON.stringify({ ...seeded, phase: 'results', ballots: [[ 'tt3521164', 'tt0317219', 'tt1109624', 'tt0114709' ], null, null, null] }));
  const tp = await tiny.newPage();
  watchErrors(tp, errors);
  await tp.goto(url);
  await tp.click('[data-act="reveal"]');
  await tp.locator('.ticket h1').waitFor();
  check(await noSideScroll(tp), '360px dark: results have no sideways scroll');
  await tp.waitForTimeout(3200);
  await shot(tp, '11-tiny-dark-results');

  check(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join(' | ') : ''));

  await browser.close();
  server.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch(err => { console.error(err); process.exit(1); });
