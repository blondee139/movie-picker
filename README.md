# Friday Movie Night

A movie picker for four people sharing one tablet, phone or laptop.

1. **Pick.** Each person taps their color and types the name of their movie. With an optional OMDb key, they can search instead and get real posters, ratings and plots (OMDb uses IMDb's movie data).
2. **Rank.** The device is passed around. Each person drags the four movies into their own 1st to 4th order. The order starts shuffled, and each ranking is hidden once it's done.
3. **Watch.** The app adds up the points and reveals the winner.

Every name and movie title has a yellow speaker button that reads it out loud, so kids who can't read yet can join in. Each person also has their own color and picture (Mommy purple ❤️, Daddy blue 🚀, Logan red 🏈, Dylan yellow 🦕), so they can find their spot without reading.

## How the winner is picked

Each ranking gives 4 points for 1st place, 3 for 2nd, 2 for 3rd and 1 for 4th. The most points wins.

If two movies tie on points, the one with more 1st-place votes wins. If that's tied too, 2nd-place votes decide, and so on. If two movies match exactly, the app picks one at random and says so on the results screen.

## One-time setup

Open the app, tap **Set up** (or the gear button), type everyone's names, and tap **Save**. That's all you need: each person types their movie's name, and it shows on a title card in their color.

**Optional: posters and search.** Get a free OMDb key at <https://www.omdbapi.com/apikey.aspx>. Choose the free plan (1,000 searches a day), then click the link in the email OMDb sends you to turn the key on. Paste it in Settings, tap **Test**, then **Save**. If search can't find a movie, you can still use the name as typed.

The key and names are saved in that browser on that device only. They are never written into this repository.

## Running it

It's a plain web page with no build step. Any static web host works, or run it locally:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

On an iPad or iPhone, open the page in Safari, tap Share, then **Add to Home Screen** to get a Movie Night app icon.

Tip: Kids who can't type yet can tap the microphone on the iPad or iPhone keyboard and say the movie name.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The page |
| `styles.css` | The look, including dark mode and phone layouts |
| `app.js` | Screens, typed names or OMDb search, speaker buttons, drag to rank |
| `scoring.js` | Vote counting and tie-breaks |
| `tests/scoring.test.js` | Tests for the vote counting |
| `tests/e2e.cjs` | A full movie night in a real browser, with OMDb faked |

## Tests

```sh
npm test          # vote counting
npm run e2e       # full flow in Chromium (needs Playwright)
```
