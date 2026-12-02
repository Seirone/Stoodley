export const levelOf = (xp: number) => ({ level: Math.floor(xp / 500) + 1, progress: (xp % 500) / 500, toNext: 500 - (xp % 500) });
