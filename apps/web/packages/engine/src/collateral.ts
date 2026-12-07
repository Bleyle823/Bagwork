/** A maker's loss if this combo wins: payout minus the stake they collected. */
export type BookItem = {
  id: string;
  loss: number;
  legs: { questionId: string; outcomeId: string }[];
};

export function legsConflict(
  a: { questionId: string; outcomeId: string }[],
  b: { questionId: string; outcomeId: string }[],
): boolean {
  for (const x of a) {
    for (const y of b) {
      if (x.questionId === y.questionId && x.outcomeId !== y.outcomeId) return true;
    }
  }
  return false;
}

/**
 * Worst case the book can lose at once.
 * Two combos that pick different outcomes of one question cannot both win,
 * so the requirement is the heaviest compatible set, not the sum.
 * Exact for 12 positions or fewer (2^12). Larger books return the sum,
 * which is a safe upper bound, and exact: false.
 */
export function worstCaseLoss(book: BookItem[]): { loss: number; exact: boolean } {
  const n = book.length;
  if (n === 0) return { loss: 0, exact: true };
  if (n > 12) {
    return { loss: book.reduce((sum, item) => sum + item.loss, 0), exact: false };
  }

  const conflict: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (legsConflict(book[i].legs, book[j].legs)) {
        conflict[i][j] = true;
        conflict[j][i] = true;
      }
    }
  }

  let best = 0;
  const total = 1 << n;
  for (let mask = 0; mask < total; mask++) {
    let loss = 0;
    let ok = true;
    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) === 0) continue;
      loss += book[i].loss;
      for (let j = i + 1; j < n; j++) {
        if ((mask & (1 << j)) !== 0 && conflict[i][j]) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
    }
    if (ok && loss > best) best = loss;
  }
  return { loss: best, exact: true };
}

export function grossLock(book: BookItem[]): number {
  return book.reduce((sum, item) => sum + item.loss, 0);
}
