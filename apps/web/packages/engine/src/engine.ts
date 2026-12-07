/**
 * Complete-set book.
 * Outcome prices in a question sum to 1000 tenths of a cent ($1.00).
 * Buying one outcome lifts its price and gives the difference back to the others.
 * The house shows size around the touch. Resting user orders keep price-time priority.
 */

export type Snap = {
  id: string;
  price: number;
  houseShares: number;
  userShares: number;
};

export type Resting = {
  id: string;
  accountId: string;
  outcomeId: string;
  side: "buy" | "sell";
  price: number;
  remaining: number;
  reserved: number;
};

export type Book = {
  outcomes: Snap[];
  orders: Resting[];
  houseCash: number;
  userCash: number;
};

export type Fill = {
  outcomeId: string;
  price: number;
  shares: number;
  cost: number;
  orderId?: string;
  makerAccountId?: string;
  house: boolean;
};

export type ExecResult = {
  book: Book;
  fills: Fill[];
  shares: number;
  cash: number;
  avgPrice: number;
  orderUpdates: { id: string; remaining: number; reserved: number; status: string }[];
  newOrder?: Resting;
};

function clone(book: Book): Book {
  return {
    houseCash: book.houseCash,
    userCash: book.userCash,
    outcomes: book.outcomes.map((outcome) => ({ ...outcome })),
    orders: book.orders.map((order) => ({ ...order })),
  };
}

function touch(outcomes: Snap[]): number {
  return outcomes.reduce((sum, outcome) => sum + outcome.price, 0);
}

export function renormalize(outcomes: Snap[], outcomeId: string, nextPrice: number) {
  const target = outcomes.find((outcome) => outcome.id === outcomeId);
  if (!target) throw new Error("Unknown outcome.");
  const clamped = Math.max(1, Math.min(999, Math.round(nextPrice)));
  const others = outcomes.filter((outcome) => outcome.id !== outcomeId);
  const previous = target.price;
  target.price = clamped;
  const delta = clamped - previous;
  if (delta === 0 || others.length === 0) return;

  const pool = others.reduce((sum, outcome) => sum + outcome.price, 0);
  if (pool <= 0) {
    target.price = previous;
    return;
  }

  let allocated = 0;
  others.forEach((outcome, index) => {
    const share =
      index === others.length - 1
        ? delta - allocated
        : Math.round((delta * outcome.price) / pool);
    allocated += share;
    outcome.price -= share;
  });

  for (const outcome of outcomes) {
    if (outcome.price < 1) outcome.price = 1;
    if (outcome.price > 999) outcome.price = 999;
  }
  const drift = 1000 - touch(outcomes);
  const fixer = others.sort((a, b) => b.price - a.price)[0] ?? target;
  fixer.price = Math.max(1, Math.min(999, fixer.price + drift));
}

export type Level = { price: number; qty: number; house: boolean };

/** Touch the ticket shows: resting orders first, then house size. */
export function touchLadder(
  price: number,
  orders: { side: "buy" | "sell"; price: number; remaining: number }[],
  depth = 5,
): { bids: Level[]; asks: Level[] } {
  const asks = [
    ...orders.filter((order) => order.side === "sell").map((order) => ({ price: order.price, qty: order.remaining, house: false })),
    ...houseLevels(price, "sell", depth).map((level) => ({ ...level, house: true })),
  ]
    .sort((a, b) => a.price - b.price)
    .slice(0, depth);
  const bids = [
    ...orders.filter((order) => order.side === "buy").map((order) => ({ price: order.price, qty: order.remaining, house: false })),
    ...houseLevels(price, "buy", depth).map((level) => ({ ...level, house: true })),
  ]
    .sort((a, b) => b.price - a.price)
    .slice(0, depth);
  return { bids, asks };
}

function houseLevels(price: number, side: "buy" | "sell", count = 4) {
  const levels = [];
  for (let i = 0; i < count; i++) {
    const px =
      side === "sell"
        ? Math.min(999, price + i * 10)
        : Math.max(1, price - 10 - i * 10);
    levels.push({ price: px, qty: 800_000_000 + i * 200_000_000 });
  }
  return levels;
}

function mint(book: Book, needShares: number) {
  const short = book.outcomes.some((outcome) => outcome.houseShares < needShares)
    ? Math.max(0, ...book.outcomes.map((outcome) => needShares - outcome.houseShares))
    : 0;
  if (short <= 0) return;
  if (book.houseCash < short) throw new Error("The book is out of size.");
  book.houseCash -= short;
  for (const outcome of book.outcomes) outcome.houseShares += short;
}

export function execute(
  inputBook: Book,
  input: {
    outcomeId: string;
    side: "buy" | "sell";
    mode: "market" | "limit";
    spendMicro?: number;
    sharesMicro?: number;
    limitPrice?: number;
    orderId: string;
  },
): ExecResult {
  const book = clone(inputBook);
  const outcome = book.outcomes.find((item) => item.id === input.outcomeId);
  if (!outcome) throw new Error("Unknown outcome.");

  const fills: Fill[] = [];
  const touched = new Map<string, Resting>();

  const takeResting = (order: Resting, shares: number, cost: number) => {
    order.remaining -= shares;
    order.reserved = Math.max(0, order.reserved - cost);
    touched.set(order.id, order);
  };

  if (input.side === "buy") {
    const budget0 = input.spendMicro ?? 0;
    if (budget0 < 1_000_000) throw new Error("Minimum size is $1.");
    if (book.userCash < budget0 && input.mode === "market") {
      throw new Error("Not enough cash.");
    }
    let budget = input.mode === "market" ? budget0 : Math.min(budget0, book.userCash);
    const limit = input.mode === "limit" ? input.limitPrice ?? outcome.price : 999;

    const resting = book.orders
      .filter((order) => order.outcomeId === outcome.id && order.side === "sell" && order.remaining > 0 && order.price <= limit)
      .sort((a, b) => a.price - b.price);
    const house = houseLevels(outcome.price, "sell").filter((level) => level.price <= limit);
    const levels: { price: number; qty: number; order?: Resting }[] = [
      ...resting.map((order) => ({ price: order.price, qty: order.remaining, order })),
      ...house.map((level) => ({ price: level.price, qty: level.qty })),
    ];
    const ladder = levels.sort((a, b) => a.price - b.price || Number(!a.order) - Number(!b.order));

    for (const level of ladder) {
      if (budget < 1_000) break;
      const affordable = Math.floor((budget * 1000) / level.price);
      let qty = Math.min(level.qty, affordable);
      if (qty <= 0) continue;
      if (!level.order) {
        const need = outcome.houseShares < qty ? qty : outcome.houseShares;
        mint(book, Math.max(need, qty));
        qty = Math.min(qty, outcome.houseShares);
      }
      if (qty <= 0) continue;
      const cost = Math.floor((qty * level.price) / 1000);
      if (cost <= 0 || cost > budget) continue;
      budget -= cost;
      if (level.order) {
        takeResting(level.order, qty, cost);
      } else {
        outcome.houseShares -= qty;
        book.houseCash += cost;
      }
      fills.push({
        outcomeId: outcome.id,
        price: level.price,
        shares: qty,
        cost,
        orderId: level.order?.id,
        makerAccountId: level.order?.accountId,
        house: !level.order,
      });
    }

    const spent = fills.reduce((sum, fill) => sum + fill.cost, 0);
    const shares = fills.reduce((sum, fill) => sum + fill.shares, 0);
    if (shares <= 0) {
      if (input.mode === "limit" && input.limitPrice && budget0 >= 1_000_000) {
        const px = Math.max(1, Math.min(999, input.limitPrice));
        const qty = Math.floor((budget0 * 1000) / px);
        const reserved = Math.floor((qty * px) / 1000);
        if (qty <= 0 || reserved > book.userCash) throw new Error("Not enough cash.");
        book.userCash -= reserved;
        return finish(book, [], 0, 0, px, touched, {
          id: input.orderId,
          accountId: "",
          outcomeId: outcome.id,
          side: "buy",
          price: px,
          remaining: qty,
          reserved,
        });
      }
      throw new Error("Nothing on the book at that price.");
    }
    book.userCash -= spent;
    outcome.userShares += shares;

    const avg = Math.round((spent * 1000) / shares);
    const impact = Math.max(1, Math.round(spent / 2_000_000));
    renormalize(book.outcomes, outcome.id, outcome.price + impact);

    let newOrder: Resting | undefined;
    if (input.mode === "limit" && budget >= 1_000_000 && (input.limitPrice ?? 0) < (book.outcomes.find((item) => item.id === outcome.id)?.price ?? limit)) {
      const px = input.limitPrice ?? outcome.price;
      const qty = Math.floor((budget * 1000) / px);
      const reserved = Math.floor((qty * px) / 1000);
      if (qty > 0 && reserved <= book.userCash) {
        book.userCash -= reserved;
        newOrder = {
          id: input.orderId,
          accountId: "",
          outcomeId: outcome.id,
          side: "buy",
          price: px,
          remaining: qty,
          reserved,
        };
      }
    }

    return finish(book, fills, shares, spent, avg, touched, newOrder);
  }

  const bid = Math.max(1, outcome.price - 10);
  const wanted =
    input.sharesMicro ??
    (input.spendMicro ? Math.floor((input.spendMicro * 1000) / bid) : 0);
  let left = Math.min(wanted, outcome.userShares);
  if (left <= 0) throw new Error("No shares to sell.");
  const limit = input.mode === "limit" ? input.limitPrice ?? bid : 1;

  const resting = book.orders
    .filter((order) => order.outcomeId === outcome.id && order.side === "buy" && order.remaining > 0 && order.price >= limit)
    .sort((a, b) => b.price - a.price);
  const house = houseLevels(outcome.price, "buy").filter((level) => level.price >= limit);
  const levels: { price: number; qty: number; order?: Resting }[] = [
    ...resting.map((order) => ({ price: order.price, qty: order.remaining, order })),
    ...house.map((level) => ({ price: level.price, qty: level.qty })),
  ];
  const ladder = levels.sort((a, b) => b.price - a.price || Number(!a.order) - Number(!b.order));

  for (const level of ladder) {
    if (left <= 0) break;
    let qty = Math.min(level.qty, left);
    const cost = Math.floor((qty * level.price) / 1000);
    if (qty <= 0 || cost <= 0) continue;
    if (level.order) {
      if (level.order.reserved < cost) {
        qty = Math.floor((level.order.reserved * 1000) / level.price);
      }
      if (qty <= 0) continue;
      const paid = Math.floor((qty * level.price) / 1000);
      takeResting(level.order, qty, paid);
      fills.push({
        outcomeId: outcome.id,
        price: level.price,
        shares: qty,
        cost: paid,
        orderId: level.order.id,
        makerAccountId: level.order.accountId,
        house: false,
      });
      left -= qty;
    } else {
      if (book.houseCash < cost) qty = Math.floor((book.houseCash * 1000) / level.price);
      if (qty <= 0) continue;
      const paid = Math.floor((qty * level.price) / 1000);
      book.houseCash -= paid;
      outcome.houseShares += qty;
      fills.push({ outcomeId: outcome.id, price: level.price, shares: qty, cost: paid, house: true });
      left -= qty;
    }
  }

  const shares = fills.reduce((sum, fill) => sum + fill.shares, 0);
  const cash = fills.reduce((sum, fill) => sum + fill.cost, 0);
  if (shares <= 0) {
    if (input.mode === "limit" && input.limitPrice) {
      const qty = Math.min(wanted, outcome.userShares);
      if (qty <= 0) throw new Error("No shares to sell.");
      outcome.userShares -= qty;
      return finish(book, [], qty, 0, input.limitPrice, touched, {
        id: input.orderId,
        accountId: "",
        outcomeId: outcome.id,
        side: "sell",
        price: input.limitPrice,
        remaining: qty,
        reserved: 0,
      });
    }
    throw new Error("Nothing on the book at that price.");
  }
  outcome.userShares -= shares;
  book.userCash += cash;
  const avg = Math.round((cash * 1000) / shares);
  const impact = Math.max(1, Math.round(cash / 2_000_000));
  renormalize(book.outcomes, outcome.id, outcome.price - impact);

  return finish(book, fills, shares, cash, avg, touched);
}

function finish(
  book: Book,
  fills: Fill[],
  shares: number,
  cash: number,
  avgPrice: number,
  touched: Map<string, Resting>,
  newOrder?: Resting,
): ExecResult {
  return {
    book,
    fills,
    shares,
    cash,
    avgPrice,
    newOrder,
    orderUpdates: [...touched.values()].map((order) => ({
      id: order.id,
      remaining: order.remaining,
      reserved: order.reserved,
      status: order.remaining <= 0 ? "filled" : "open",
    })),
  };
}

export function restLimit(book: Book, order: Resting): Book {
  const next = clone(book);
  if (order.side === "buy") {
    if (next.userCash < order.reserved) throw new Error("Not enough cash.");
    next.userCash -= order.reserved;
  } else {
    const outcome = next.outcomes.find((item) => item.id === order.outcomeId);
    if (!outcome || outcome.userShares < order.remaining) throw new Error("No shares to sell.");
    outcome.userShares -= order.remaining;
  }
  next.orders.push(order);
  return next;
}
