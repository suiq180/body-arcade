export function cctvSeconds(round) {
  return Math.max(1, 5 - Math.floor(Math.max(0, round - 1) / 2));
}

export function cctvDeadline(startedAt, round) {
  return startedAt === null ? null : startedAt + cctvSeconds(round) * 1000;
}
