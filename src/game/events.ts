// Daily challenges and weekly tournaments. Pure rules, mirrored by the Supabase functions
// (capyfish_daily, capyfish_tournament): same picks, same progress, same weeks.
import { DAILY, TOURNAMENT, type DailyChallenge, type PondId, type SpeciesId, type SpotId } from './balance';

const DAY = 86_400_000;
/** Days since 1 Jan 1970, UTC. */
export const dayNumber = (ms: number) => Math.floor(ms / DAY);
/** Weeks run Monday to Sunday, UTC. */
export const weekNumber = (day: number) => Math.floor((day + 3) / 7);
export const weekStart = (week: number) => (week * 7 - 3) * DAY;
export const weekEnd = (week: number) => weekStart(week + 1);

/** Today's three challenges (indexes into DAILY): the same for everybody. */
export function dailyPicks(day: number): number[] {
  const n = DAILY.length;
  const out: number[] = [];
  for (const seed of [day * 7 + 1, day * 13 + 5, day * 17 + 11]) {
    let i = ((seed % n) + n) % n;
    while (out.includes(i)) i = (i + 1) % n;
    out.push(i);
  }
  return out;
}

export interface CatchLog { species: SpeciesId; weight: number; spot: SpotId; pond: PondId; at: number }

/** Progress toward a challenge from today's catches (and net assists, online only). */
export function dailyProgress(ch: DailyChallenge, catches: CatchLog[], assists = 0): number {
  switch (ch.kind) {
    case 'count': return catches.length;
    case 'spot': return catches.filter((c) => c.spot === ch.spot && c.pond === (ch.pond ?? 'tropical')).length;
    case 'species': return catches.filter((c) => c.species === ch.species).length;
    case 'weight': return catches.filter((c) => c.weight >= (ch.lb ?? 0)).length;
    case 'distinct': return new Set(catches.map((c) => c.species)).size;
    case 'pond': return catches.filter((c) => c.pond === ch.pond).length;
    case 'assist': return assists;
  }
}

export const tournamentSpecies = (week: number): SpeciesId => TOURNAMENT.species[((week % TOURNAMENT.species.length) + TOURNAMENT.species.length) % TOURNAMENT.species.length];

/** Coins for a final tournament place (1-based), or 0. */
export function tournamentPrize(rank: number | null | undefined): number {
  if (!rank || rank < 1) return 0;
  const [a, b, c, rest] = TOURNAMENT.prizes;
  return rank === 1 ? a : rank === 2 ? b : rank === 3 ? c : rank <= 10 ? rest : 0;
}
