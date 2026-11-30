/**
 * The clock every avatar's motion reads, in milliseconds. It is the wall clock, so every
 * copy of a bot's avatar, on any screen, is at the same point in its motion.
 */
export function avatarSharedTimeMs(): number {
  return Date.now();
}

/**
 * How far one bot's motion is shifted on the shared clock, in milliseconds, so different
 * bots whose loops share their timing do not move in unison.
 */
export function avatarPhaseMs(seed: number): number {
  return seed % 10_000;
}
