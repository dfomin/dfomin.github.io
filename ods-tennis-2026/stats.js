// Counts as `team_stats.rs` in tournaments-engine does, and orders a tournament as its
// "PH2H" preset does. The engine is to replace it.

export const TIE_BREAK = 'tie-break';
export const GAMES = 'games';

/** A set of 2 or 4 games, or a tie-break to 7 or 10 won by two points. Undefined when it is neither. */
export function kindOf(homeScore, awayScore) {
  const winner = Math.max(homeScore, awayScore);
  const lead = Math.abs(homeScore - awayScore);
  if (Math.min(homeScore, awayScore) < 0) return undefined;
  if ([2, 4].includes(homeScore + awayScore)) return GAMES;
  const isTieBreak = [7, 10].includes(winner) ? lead >= 2 : winner > 7 && lead === 2;
  return isTieBreak ? TIE_BREAK : undefined;
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (input[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((value) => value !== ''));
}

export function readGames(text) {
  const [header, ...rows] = parseCsv(text);
  const column = (name) => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`The file has no "${name}" column`);
    return index;
  };
  const [tournament, date, round, home, away, homeScore, awayScore] =
    ['tournament', 'date', 'round', 'player_1', 'player_2', 'score_1', 'score_2'].map(column);
  const score = (row, index, line) => {
    if (!/^-?\d+$/.test(row[index] ?? '')) throw new Error(`Line ${line + 2} has no score`);
    return Number(row[index]);
  };
  return rows.map((row, line) => ({
    tournamentId: `${row[date]} ${row[tournament]}`.trim(),
    tournament: row[tournament],
    date: row[date],
    round: row[round],
    home: row[home],
    away: row[away],
    homeScore: score(row, homeScore, line),
    awayScore: score(row, awayScore, line),
  })).map((game) => ({ ...game, kind: kindOf(game.homeScore, game.awayScore) }));
}

function groupBy(items, key) {
  const groups = new Map();
  for (const item of items) {
    const k = key(item);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(item);
  }
  return groups;
}

export function record(games, player) {
  const total = { played: 0, won: 0, drawn: 0, lost: 0, scored: 0, conceded: 0 };
  for (const game of games) {
    if (game.home !== player && game.away !== player) continue;
    const [scored, conceded] = game.home === player
      ? [game.homeScore, game.awayScore]
      : [game.awayScore, game.homeScore];
    total.played++;
    total.scored += scored;
    total.conceded += conceded;
    if (scored > conceded) total.won++;
    else if (scored < conceded) total.lost++;
    else total.drawn++;
  }
  return total;
}

/** The share of games won, in percent with one digit after the point. A draw is not a win. */
export function winRate({ won, played }) {
  return (played ? (100 * won) / played : 0).toFixed(1);
}

export function playersOf(games) {
  return [...new Set(games.flatMap((game) => [game.home, game.away]))].sort((a, b) => a.localeCompare(b));
}

const byWinRate = (a, b) => b.won * a.played - a.won * b.played;
const byName = (a, b) => a.name.localeCompare(b.name);

/** The file lists tournaments from the oldest, and every page shows the newest first. */
export function tournamentsOf(games) {
  return [...groupBy(games, (game) => game.tournamentId)]
    .map(([id, own]) => ({
      id,
      name: own[0].tournament,
      date: own[0].date,
      kind: own.every((game) => game.kind === own[0].kind) ? own[0].kind : undefined,
      games: own,
      players: playersOf(own),
    }))
    .reverse();
}

export function playersTable(games) {
  return playersOf(games)
    .map((name) => {
      const own = games.filter((game) => game.home === name || game.away === name);
      return { name, tournaments: new Set(own.map((game) => game.tournamentId)).size, ...record(own, name) };
    })
    .sort((a, b) => byWinRate(a, b) || b.played - a.played || byName(a, b));
}

export function playerStats(games, player, opponent) {
  const own = games.filter((game) => {
    if (game.home !== player && game.away !== player) return false;
    return !opponent || game.home === opponent || game.away === opponent;
  });
  const against = groupBy(own, (game) => (game.home === player ? game.away : game.home));
  return {
    total: record(own, player),
    tournaments: tournamentsOf(own).map((tournament) => ({ ...tournament, ...record(tournament.games, player) })),
    opponents: [...against]
      .map(([name, played]) => ({ name, ...record(played, player) }))
      .sort((a, b) => byWinRate(a, b) || b.played - a.played || byName(a, b)),
  };
}

const difference = (row) => row.scored - row.conceded;

function points(row, kind) {
  return kind === GAMES ? difference(row) : 3 * row.won + row.drawn;
}

function splitBy(rows, value) {
  return [...groupBy(rows, value)].sort(([a], [b]) => b - a).map(([, group]) => group);
}

function splitByHeadToHead(rows, all, games, kind) {
  if (rows.length === all.length) return [rows];
  const names = new Set(rows.map(({ name }) => name));
  const own = games.filter((game) => names.has(game.home) && names.has(game.away));
  if (!own.length) return [rows];
  return order([...names], own, kind).map((group) => group.map(({ name }) => rows.find((row) => row.name === name)));
}

/** Points, head to head, score difference, scored, wins, over again until nothing more splits. */
function order(names, games, kind) {
  const all = names.map((name) => {
    const row = { name, ...record(games, name) };
    return { ...row, points: points(row, kind) };
  });
  const rankers = [
    (rows) => splitBy(rows, (row) => row.points),
    (rows) => splitByHeadToHead(rows, all, games, kind),
    (rows) => splitBy(rows, difference),
    (rows) => splitBy(rows, (row) => row.scored),
    (rows) => splitBy(rows, (row) => row.won),
  ];
  let groups = [all];
  let count;
  do {
    count = groups.length;
    for (const ranker of rankers) groups = groups.flatMap((rows) => (rows.length > 1 ? ranker(rows) : [rows]));
  } while (groups.length > count);
  return groups;
}

export function standings(games, kind) {
  return order(playersOf(games), games, kind).flat();
}

export function roundsOf(games) {
  return [...groupBy(games, (game) => game.round)].map(([round, own]) => ({ round, games: own }));
}
