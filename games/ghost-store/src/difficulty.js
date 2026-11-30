export function difficultyForRound(round) {
  if (round <= 3) return { deadline: 28, visible: [4, 6], hidden: [3, 5], penalty: 1 };
  if (round <= 7) return { deadline: 23, visible: [2.8, 4.5], hidden: [4, 6.5], penalty: 2 };
  return { deadline: 19, visible: [1.8, 3.2], hidden: [4.5, 7], penalty: 3 };
}

export function ghostScore(elapsed, deadline) {
  return Math.max(100, Math.round(1000 * (1 - .7 * Math.min(elapsed / deadline, 1)) / 100) * 100);
}

export function gradeDecision(isGhost, action, round, elapsed) {
  const difficulty = difficultyForRound(round);
  if (action === 'timeout') return { correct: false, money: 0, points: 0, mental: difficulty.penalty, scare: false };
  if (action === 'ban' && isGhost) return { correct: true, money: 0, points: ghostScore(elapsed, difficulty.deadline), mental: 0, scare: false };
  if (action === 'pay' && !isGhost) return { correct: true, money: 5500, points: 0, mental: 0, scare: false };
  if (action === 'pay') return { correct: false, money: 0, points: 0, mental: Math.max(2, difficulty.penalty), scare: true };
  if (action === 'ban') return { correct: false, money: -3000 * difficulty.penalty, points: 0, mental: difficulty.penalty, scare: false };
  throw new Error(`Unknown decision: ${action}`);
}

export function randomBetween([min, max], random = Math.random) {
  return min + random() * (max - min);
}

export function shuffled(items, random = Math.random) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
