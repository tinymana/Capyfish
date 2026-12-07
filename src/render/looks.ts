// Turns a Capy Fish look (tube, shirt, hat, friend) into the CAPY KART model's look.
import { STARTER, cosmeticById } from '../game/balance';
import type { CapyLook } from '../capy3d/look';

export interface FishLook { tube: string; shirt: string; hat: string; friend?: string }

export function capyLookOf(look: FishLook): Partial<CapyLook> {
  const out: Record<string, string> = {};
  for (const id of [look.friend ?? STARTER.friend, look.shirt, look.hat]) Object.assign(out, cosmeticById(id)?.capy ?? {});
  return out as Partial<CapyLook>;
}

export function tubeStyleOf(tubeId: string): { colors: [string, string, string]; pattern?: string } {
  const c = cosmeticById(tubeId) ?? cosmeticById(STARTER.tube)!;
  return { colors: c.colors, pattern: c.pattern };
}
