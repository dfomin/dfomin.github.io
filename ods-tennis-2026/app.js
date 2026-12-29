import { GAMES, TIE_BREAK, playerStats, playersOf, playersTable, readGames, roundsOf, standings, tournamentsOf, winRate } from './stats.js';

const CLUB = 'ODS Tennis 2026';
const bar = document.getElementById('bar');
const page = document.getElementById('page');

let allGames = [];
let allTournaments = [];
let allPlayers = [];

// MARK: Elements

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined));
  return node;
}

function icon(name, paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon ${name}`);
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

const chevron = () => icon('chevron', ['M9 5l7 7-7 7']);
const back = () => icon('back', ['M15 4l-8 8 8 8']);
const info = () => icon('info', ['M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z', 'M12 11v6', 'M12 7.5v.01']);
const ball = () => icon('ball', ['M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 1 0 0-19z', 'M5.6 5.2c3.4 3.8 3.4 9.8 0 13.6', 'M18.4 5.2c-3.4 3.8-3.4 9.8 0 13.6']);
const shirt = () => icon('shirt', ['M9 4L4 6.2 2.2 11l3.6 1.3V20h12.4v-7.7l3.6-1.3L20 6.2 15 4c-.6 2-5.4 2-6 0z']);

// MARK: Selection

const KINDS = [['All', undefined], ['Tie-breaks', TIE_BREAK], ['Games', GAMES]];
const kindTitle = (kind) => KINDS.find(([, value]) => value && value === kind)?.[0];

const selection = { tournaments: new Set(), players: new Set(), onlyBetween: false, kind: undefined };

function loadSelection() {
  try {
    const stored = JSON.parse(localStorage.getItem('selection')) ?? {};
    selection.tournaments = new Set(stored.uncheckedTournaments);
    selection.players = new Set(stored.uncheckedPlayers);
    selection.kind = kindTitle(stored.kind) && stored.kind;
    selection.onlyBetween = stored.onlyBetween === true;
  } catch { /* The page works without storage. */ }
}

function saveSelection() {
  try {
    localStorage.setItem('selection', JSON.stringify({
      uncheckedTournaments: [...selection.tournaments],
      uncheckedPlayers: [...selection.players],
      kind: selection.kind,
      onlyBetween: selection.onlyBetween,
    }));
  } catch { /* The page works without storage. */ }
}

const checkedPlayers = () => allPlayers.filter((name) => !selection.players.has(name));
const checkedTournaments = () => allTournaments.filter(({ id }) => !selection.tournaments.has(id));
const countsOnlyBetween = () => selection.onlyBetween && checkedPlayers().length < allPlayers.length;

function countedGames() {
  const games = allGames.filter((game) =>
    !selection.tournaments.has(game.tournamentId) && (!selection.kind || game.kind === selection.kind));
  if (!countsOnlyBetween()) return games;
  return games.filter((game) => !selection.players.has(game.home) && !selection.players.has(game.away));
}

// MARK: Links and dates

const link = (...parts) => `#/${parts.map(encodeURIComponent).join('/')}`;
const longDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const dateText = (date) => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? longDate.format(new Date(`${date}T00:00Z`)) : date);
const caption = ({ date, kind }) => [dateText(date), kindTitle(kind)].filter(Boolean).join(' · ');

// MARK: Parts

const footer = (text) => el('p', { class: 'footer' }, text);
const note = (text) => el('p', { class: 'note' }, text);

function gameRow(game) {
  return el('li', { class: 'game' },
    el('span', {}, game.home),
    el('span', { class: 'score' }, `${game.homeScore}:${game.awayScore}`),
    el('span', {}, game.away));
}

function gamesSection(title, games) {
  return el('section', {}, el('h2', { class: 'section' }, title), el('ul', { class: 'rows' }, games.map(gameRow)));
}

const COLUMNS = [
  ['G', 'played', 'Games'], ['W', 'won', 'Won'], ['D', 'drawn', 'Drawn'], ['L', 'lost', 'Lost'],
  ['+', 'scored', 'Scored'], ['-', 'conceded', 'Conceded'],
];

/** A tie-break has a winner, so its tables have no draws. */
const columnsOf = (kind) => COLUMNS.filter(([, key]) => kind !== TIE_BREAK || key !== 'drawn');

function headerCell([short, key, name]) {
  return el('th', { scope: 'col', class: `number ${key}` }, el('abbr', { title: name }, short));
}

function recordTable(title, rows, href, withTournaments = false) {
  const columns = [...(withTournaments ? [['T', 'tournaments', 'Tournaments']] : []), ...columnsOf(selection.kind)];
  columns.splice(-2, 0, ['%', 'rate', 'Win rate']);
  return el('table', { class: 'records' },
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col', class: 'name' }, title),
      columns.map(headerCell),
      el('td', { class: 'arrow' }))),
    el('tbody', {}, rows.map((row) => el('tr', { onclick: (event) => { if (!event.target.closest('a')) follow(href(row)); } },
      el('th', { scope: 'row', class: 'name' }, el('a', { href: href(row) }, row.name)),
      columns.map(([, key]) => el('td', { class: `number ${key}` }, String(key === 'rate' ? winRate(row) : row[key]))),
      el('td', { class: 'arrow' }, chevron())))));
}

function selectionRow(title, checked, total, href) {
  return el('a', { class: 'row', href }, el('span', {}, title), el('span', { class: 'value' }, `${checked} of ${total}`), chevron());
}

const tournamentsRow = () =>
  selectionRow('Tournaments', checkedTournaments().length, allTournaments.length, link('select', 'tournaments'));

const whatCounts = () => (countsOnlyBetween() ? ' Only games between the selected players count.' : '');

function totals(total, tournaments) {
  const numbers = (values) => el('dl', {}, values.map(([title, value]) =>
    el('div', {}, el('dt', {}, title), el('dd', {}, String(value)))));
  return el('div', { class: 'totals' },
    numbers([
      ['Tournaments', tournaments], ['Games', total.played], ['Won', total.won],
      ...(selection.kind === TIE_BREAK ? [] : [['Drawn', total.drawn]]),
      ['Lost', total.lost],
    ]),
    numbers([['Win rate', `${winRate(total)}%`], ['Scored', total.scored], ['Conceded', total.conceded]]));
}

function kindSwitch() {
  const buttons = KINDS.map(([title, kind], index) => el('button', {
    type: 'button',
    'aria-pressed': String(kind === selection.kind),
    onclick: () => {
      selection.kind = kind;
      saveSelection();
      render();
      page.querySelectorAll('.kinds button')[index].focus({ preventScroll: true });
    },
  }, title));
  return el('div', { class: 'kinds', role: 'group', 'aria-label': 'Type of game' }, buttons);
}

function tabs(current) {
  const tab = (title, href) => el('a', { href, 'aria-current': title === current ? 'page' : undefined }, title);
  return el('nav', { class: 'tabs' }, tab('Stats', '#/'), tab('Tournaments', link('tournaments')));
}

// MARK: Pages

function statsPage() {
  const isFiltered = checkedPlayers().length < allPlayers.length;
  const rows = playersTable(countedGames()).filter(({ name }) => !selection.players.has(name));
  const toggle = el('label', { class: 'row' }, el('span', {}, 'Only games between these players'),
    el('input', {
      type: 'checkbox', role: 'switch', class: 'switch', checked: selection.onlyBetween,
      onchange: (event) => {
        selection.onlyBetween = event.target.checked;
        saveSelection();
        render();
        page.querySelector('.switch').focus();
      },
    }));
  return {
    title: CLUB,
    isHome: true,
    content: [
      tabs('Stats'),
      kindSwitch(),
      tournamentsRow(),
      selectionRow('Players', checkedPlayers().length, allPlayers.length, link('select', 'players')),
      isFiltered ? toggle : null,
      rows.length
        ? [recordTable('Player', rows, ({ name }) => link('player', name), true), footer(`Best win rate first.${whatCounts()}`)]
        : note('No games to count in the selection.'),
    ],
  };
}

function tournamentsPage() {
  return {
    title: CLUB,
    isHome: true,
    content: [
      tabs('Tournaments'),
      el('ul', { class: 'cards' }, allTournaments.map(({ id, name, date, kind, players }) =>
        el('li', {}, el('a', { class: 'card', href: link('tournament', id) },
          ball(),
          el('span', { class: 'title' }, name, el('small', {}, caption({ date, kind }))),
          el('span', { class: 'count', role: 'img', 'aria-label': `${players.length} players` }, shirt(), `x${players.length}`))))),
    ],
  };
}

function tournamentPage(id) {
  const tournament = allTournaments.find((t) => t.id === id);
  if (!tournament) return missingPage();
  const isGames = tournament.kind === GAMES;
  const rows = standings(tournament.games, tournament.kind)
    .map((row) => ({ ...row, difference: row.scored - row.conceded }));
  const columns = [
    ...columnsOf(tournament.kind),
    ...(isGames ? [] : [['±', 'difference', 'Difference']]),
    ['P', 'points', 'Points'],
  ];
  return {
    title: tournament.name,
    parent: ['Tournaments', link('tournaments')],
    content: [
      el('div', { class: 'heading' }, el('h1', {}, tournament.name), el('p', {}, caption(tournament))),
      el('table', { class: 'grid' },
        el('thead', {}, el('tr', {},
          el('th', { scope: 'col', class: 'number' }, '#'),
          el('th', { scope: 'col', class: 'name' }, 'Player'),
          columns.map(headerCell))),
        el('tbody', {}, rows.map((row, index) => el('tr', {},
          el('td', { class: 'number' }, String(index + 1)),
          el('th', { scope: 'row', class: 'name' }, el('a', { href: link('player', row.name) }, row.name)),
          columns.map(([, key]) => el('td', { class: `number ${key}` }, String(row[key]))))))),
      footer(`${isGames ? 'A game gives its score difference as points. ' : ''}Ordered by points, then head to head, score difference, scored and wins.`),
      roundsOf(tournament.games).map(({ round, games }) => gamesSection(round ? `Round ${round}` : 'Games', games)),
    ],
  };
}

function playerPage(player, opponent) {
  if (![player, opponent ?? player].every((name) => allPlayers.includes(name))) return missingPage();
  const stats = playerStats(countedGames(), player, opponent);
  const heading = opponent
    ? el('h1', {}, player, el('small', {}, 'against'), opponent)
    : el('h1', {}, player);
  const sections = [
    recordTable('Tournament', stats.tournaments, ({ id }) => link('tournament', id)),
    opponent ? null : recordTable('Against', stats.opponents, ({ name }) => link('player', player, name)),
    countsOnlyBetween() ? footer(whatCounts().trim()) : null,
    stats.tournaments.map(({ name, games }) => gamesSection(`Games in ${name}`, games)),
  ];
  return {
    title: opponent ? `${player} against ${opponent}` : player,
    parent: opponent ? [player, link('player', player)] : ['Stats', '#/'],
    content: [
      el('div', { class: 'heading' }, heading, totals(stats.total, stats.tournaments.length)),
      kindSwitch(),
      tournamentsRow(),
      stats.total.played ? sections : note('No games to count in the selection.'),
    ],
  };
}

function selectPage(kind) {
  const isPlayers = kind === 'players';
  if (!isPlayers && kind !== 'tournaments') return missingPage();
  const items = isPlayers ? allPlayers.map((name) => ({ id: name, name })) : allTournaments;
  const off = selection[kind];
  const boxes = items.map(({ id }) => el('input', {
    type: 'checkbox',
    checked: !off.has(id),
    onchange: (event) => {
      if (event.target.checked) off.delete(id);
      else off.add(id);
      update();
    },
  }));
  const all = el('button', {
    type: 'button',
    onclick: () => {
      const check = off.size > 0;
      for (const [index, { id }] of items.entries()) {
        boxes[index].checked = check;
        if (check) off.delete(id);
        else off.add(id);
      }
      update();
    },
  });
  const label = () => { all.textContent = off.size ? 'Select All' : 'Deselect All'; };
  const update = () => { saveSelection(); label(); };
  label();
  return {
    title: isPlayers ? 'Players' : 'Tournaments',
    parent: ['Stats', '#/'],
    action: all,
    content: [
      footer('Your selection applies to all players in Stats.'),
      el('ul', { class: 'rows checks' }, items.map(({ id, name }, index) => el('li', {},
        el('label', {}, boxes[index], el('span', {}, name)),
        isPlayers ? null : el('a', { href: link('tournament', id), 'aria-label': `Open ${name}` }, info())))),
    ],
  };
}

const missingPage = () => ({ title: 'Not found', parent: ['Stats', '#/'], content: [note('There is nothing at this address.')] });

// MARK: Navigation

function currentPage() {
  let parts;
  try {
    parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return missingPage();
  }
  const [name, first, second] = parts;
  switch (name) {
    case undefined: return statsPage();
    case 'tournaments': return tournamentsPage();
    case 'tournament': return tournamentPage(first);
    case 'player': return playerPage(first, second);
    case 'select': return selectPage(first);
    default: return missingPage();
  }
}

function render() {
  const { title, parent, action, content, isHome } = currentPage();
  document.title = title === CLUB ? CLUB : `${title} - ${CLUB}`;
  const heading = isHome || action || title === 'Not found';
  bar.replaceChildren(
    el('div', { class: 'side' }, parent ? el('a', { href: parent[1] }, back(), el('span', {}, parent[0])) : null),
    heading ? el('h1', {}, title) : el('span', {}),
    el('div', { class: 'side end' }, action ?? null),
  );
  page.replaceChildren(...content.flat(2).filter(Boolean));
}

// The browser cannot restore the scroll of a page that is drawn after it goes back.
history.scrollRestoration = 'manual';
const scrolls = new Map();
let shownHash = location.hash;
let followed = false;

function follow(href) {
  followed = true;
  if (location.hash === href) followed = false;
  else location.hash = href;
}

document.addEventListener('click', (event) => {
  const anchor = event.target.closest?.('a[href^="#"]');
  if (!anchor || event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
  event.preventDefault();
  event.stopPropagation();
  follow(anchor.getAttribute('href'));
}, true);

window.addEventListener('scroll', () => scrolls.set(shownHash, scrollY), { passive: true });

window.addEventListener('hashchange', () => {
  shownHash = location.hash;
  const top = followed ? 0 : scrolls.get(shownHash) ?? 0;
  followed = false;
  render();
  page.focus({ preventScroll: true });
  scrollTo(0, top);
});

try {
  const response = await fetch('data/games.csv', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`The results did not load (${response.status})`);
  allGames = readGames(await response.text());
  allTournaments = tournamentsOf(allGames);
  allPlayers = playersOf(allGames);
  loadSelection();
  render();
} catch (error) {
  page.replaceChildren(note(`${error.message}. Try to reload the page.`));
}
