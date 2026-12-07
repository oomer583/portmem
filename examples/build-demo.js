'use strict';
// Builds examples/demo-pack.json: a FICTIONAL person for demos and screenshots.
// "Denise" does not exist. Every name, project and event here is invented.
//   node examples/build-demo.js

const fs = require('fs');
const path = require('path');
const { validate, VERSION } = require('../src/pack');

const n = (id, type, title, summary, date, tags) => ({ id, type, title, summary, ...(date ? { date } : {}), ...(tags ? { tags } : {}) });

const nodes = [
  // The main project and its story
  n('d1', 'project', 'Tidewatch', 'A free web app that tells small-boat sailors whether the next three hours are safe to go out, from public tide and wind data. Live on GitHub Pages; about 400 weekly users.', '2026-06-02', ['web', 'sailing']),
  n('d2', 'event', 'Stuck at sea when the wind turned', 'Spent two hours rowing back after a forecast app showed "light wind" for the whole day. The app showed a daily average, not the gust at 3 pm.', '2026-05-18', ['origin']),
  n('d3', 'decision', 'Show the next three hours, not the day', 'Tidewatch shows a three-hour window with the worst gust, because daily averages hide exactly the moment that is dangerous.', '2026-05-25', ['ux']),
  n('d4', 'decision', 'Moved from OpenWeather to Open-Meteo', 'OpenWeather free tier hit its call limit during a storm weekend and the app went blank. Open-Meteo needs no key and has hourly gusts.', '2026-07-14', ['api']),
  n('d5', 'event', 'App went blank on the stormiest weekend', 'Traffic tripled on 12-13 July; the weather API returned 429 errors for nine hours. Users posted screenshots of an empty page.', '2026-07-13', ['outage']),
  n('d6', 'decision', 'Cache forecasts for 20 minutes in the browser', 'Every visitor called the API on each page load. A 20-minute cache cut calls by about 90% and keeps the last forecast visible offline.', '2026-07-15', ['performance']),
  n('d7', 'idea', 'Offline mode for the harbour', 'Phone signal is weak at the harbour. Idea: save the last forecast and tide table so the app still opens with no signal.', '2026-08-03', ['offline']),
  n('d8', 'decision', 'Turned Tidewatch into an installable PWA', 'Added a service worker and manifest so the app installs on phones and opens offline with the cached forecast.', '2026-08-20', ['pwa']),
  n('d9', 'person', 'Arda, harbour master', 'Runs the small harbour where Denise sails. Gave the most useful feedback: sailors need gusts in knots, not km/h.', null, ['feedback']),
  n('d10', 'decision', 'Knots by default, with a units switch', 'After Arda\'s feedback, wind is shown in knots by default; km/h and m/s are one tap away.', '2026-06-20', ['ux']),
  n('d11', 'idea', 'Red / amber / green safety badge', 'A single coloured badge at the top: green safe, amber careful, red stay in. Thresholds set per boat size.', '2026-09-01', ['ux']),
  n('d12', 'decision', 'Boat size changes the thresholds', 'A dinghy and a 7 m keelboat have different safe limits, so the badge asks for boat size once and remembers it.', '2026-09-10', ['ux']),
  n('d13', 'note', 'Wind thresholds used in the badge', 'Dinghy: amber from 12 kn gusts, red from 18. Small keelboat: amber from 18, red from 25. Values are a starting point, not advice.', '2026-09-10', ['data']),
  n('d14', 'person', 'Selin, beta tester', 'Kayaker who tested the PWA. Found that the badge ignored wave height, which matters more for kayaks than wind.', null, ['feedback']),
  n('d15', 'idea', 'Add wave height for paddlers', 'Open-Meteo has a marine endpoint with wave height. Paddlers would get their own thresholds.', '2026-10-05', ['marine']),
  // Tools and preferences
  n('d16', 'fact', 'Stack: plain HTML, CSS and vanilla JS', 'No framework, no build step. Hosted on GitHub Pages. Chosen so the app stays fast on old phones and free to host.', '2026-06-02', ['stack']),
  n('d17', 'preference', 'Free and keyless services first', 'Prefers APIs that need no key and no card, so users can fork the project and run it without signing up for anything.', null, ['principle']),
  n('d18', 'preference', 'Short answers with the reason first', 'Wants the decision and the reason in one or two lines, then details only if asked.', null, ['style']),
  n('d19', 'preference', 'Test on a real phone before shipping', 'Every release is opened on an old Android phone at the harbour before it goes live.', null, ['process']),
  // A second, smaller project
  n('d20', 'project', 'Knot Cards', 'A printable deck of 24 sailing knot cards with QR codes to short animations. Made for the harbour\'s youth sailing club.', '2026-10-20', ['print']),
  n('d21', 'event', 'Youth club asked for something they can hold', 'The club\'s coach said kids forget knots between sessions and phones are not allowed on the boats.', '2026-10-12', ['origin']),
  n('d22', 'decision', 'Print, not an app', 'Knot Cards is a PDF to print and laminate, because phones stay ashore during lessons.', '2026-10-14', ['format']),
  n('d23', 'person', 'Coach Ece', 'Runs the youth sailing club. Asked for Knot Cards and tests every card with the kids.', null, ['feedback']),
  // Things that were tried and dropped
  n('d24', 'idea', 'Push alerts when conditions turn red', 'Considered sending phone alerts. Dropped for now: alerts without an action make people anxious, and the app is checked before going out anyway.', '2026-09-15', ['dropped']),
  n('d25', 'decision', 'No user accounts', 'Boat size and units are stored on the phone. No sign-up, no server, nothing to leak.', '2026-09-10', ['privacy']),
  n('d26', 'event', 'Featured in a local sailing newsletter', 'The regional sailing association linked Tidewatch in its October newsletter; weekly users went from about 150 to about 400.', '2026-10-08', ['growth']),
  n('d27', 'idea', 'Translate Tidewatch to Greek and Turkish', 'Many visitors after the newsletter came from Greek and Turkish coasts. Strings are already in one file, so translation is cheap.', '2026-10-30', ['i18n']),
  n('d28', 'note', 'Next steps for Tidewatch', '1) Wave height for paddlers. 2) Greek and Turkish translations. 3) Ask Arda whether the harbour wants a printed QR sign.', '2026-11-20', ['todo']),
];

const e = (from, relation, to, date) => ({ from, to, relation, ...(date ? { date } : {}) });
const edges = [
  e('d2', 'led to', 'd1'), e('d2', 'led to', 'd3'), e('d3', 'part of', 'd1'),
  e('d5', 'led to', 'd4'), e('d5', 'led to', 'd6'), e('d4', 'part of', 'd1'), e('d6', 'part of', 'd1'),
  e('d6', 'led to', 'd7'), e('d7', 'led to', 'd8'), e('d8', 'part of', 'd1'),
  e('d9', 'gave feedback on', 'd1'), e('d9', 'led to', 'd10'), e('d10', 'part of', 'd1'),
  e('d11', 'led to', 'd12'), e('d12', 'part of', 'd1'), e('d13', 'part of', 'd12'),
  e('d14', 'gave feedback on', 'd8'), e('d14', 'led to', 'd15'), e('d15', 'part of', 'd1'),
  e('d16', 'used by', 'd1'), e('d17', 'led to', 'd4'), e('d17', 'led to', 'd16'), e('d17', 'led to', 'd25'),
  e('d19', 'used by', 'd8'),
  e('d21', 'led to', 'd20'), e('d21', 'led to', 'd22'), e('d22', 'part of', 'd20'), e('d23', 'gave feedback on', 'd20'),
  e('d9', 'introduced', 'd23'),
  e('d24', 'replaced by', 'd11'), e('d25', 'part of', 'd1'),
  e('d26', 'led to', 'd27'), e('d26', 'about', 'd1'), e('d27', 'part of', 'd1'),
  e('d28', 'part of', 'd1'), e('d28', 'mentions', 'd15'), e('d28', 'mentions', 'd27'), e('d28', 'mentions', 'd9'),
];

const pack = {
  portmem: VERSION,
  created: '2026-12-07',
  source: { kind: 'manual', name: 'Fictional demo person (Denise)', exported: '2026-12-07' },
  profile: {
    summary: 'Denise is a fictional student developer and weekend sailor who builds small, free tools for the local harbour. Not a real person; made for PortMem demos.',
    preferences: ['Short answers with the reason first', 'Free and keyless services first', 'Plain HTML/CSS/JS, no build step'],
    rules: ['Never suggest paid APIs without saying so', 'Test on a real phone before calling something done'],
  },
  nodes,
  edges,
};

const v = validate(pack);
if (!v.ok) { console.error(v.errors.join('\n')); process.exit(1); }
const out = path.join(__dirname, 'demo-pack.json');
fs.writeFileSync(out, JSON.stringify(pack, null, 2) + '\n');
console.log('Wrote ' + out + ': ' + nodes.length + ' items, ' + edges.length + ' links.');
