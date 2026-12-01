import assert from "node:assert/strict";
import test from "node:test";
import { execute, renormalize, touchLadder, type Book } from "./engine";

function book(): Book {
  return {
    houseCash: 50_000_000_000_000,
    userCash: 1_000_000_000,
    orders: [],
    outcomes: [
      { id: "yes", price: 570, houseShares: 5_000_000_000, userShares: 0 },
      { id: "no", price: 430, houseShares: 5_000_000_000, userShares: 0 },
    ],
  };
}

test("the touch shows resting size ahead of the house", () => {
  const ladder = touchLadder(570, [{ side: "sell", price: 560, remaining: 5_000_000 }]);
  assert.equal(ladder.asks[0]?.price, 560);
  assert.equal(ladder.asks[0]?.house, false);
  assert.equal(ladder.asks[1]?.house, true);
  assert.ok(ladder.bids[0] && ladder.bids[0].price < 570);
});

test("prices in a question stay a complete set", () => {
  const outcomes = book().outcomes;
  renormalize(outcomes, "yes", 620);
  assert.equal(
    outcomes.reduce((sum, outcome) => sum + outcome.price, 0),
    1000,
  );
  assert.ok(outcomes[0].price > 570);
  assert.ok(outcomes[1].price < 430);
});

test("a buy spends cash, mints no user short, and lifts the price", () => {
  const start = book();
  const result = execute(start, {
    outcomeId: "yes",
    side: "buy",
    mode: "market",
    spendMicro: 25_000_000,
    orderId: "o1",
  });
  assert.ok(result.shares > 0);
  assert.equal(result.book.userCash, start.userCash - result.cash);
  assert.equal(result.book.outcomes[0].userShares, result.shares);
  assert.ok(result.book.outcomes[0].price > 570);
  assert.equal(
    result.book.outcomes.reduce((sum, outcome) => sum + outcome.price, 0),
    1000,
  );
  const cash =
    result.book.userCash + result.book.houseCash + result.fills.filter((fill) => !fill.house).reduce((s, f) => s + f.cost, 0);
  assert.ok(cash <= start.userCash + start.houseCash);
});

test("lifting a resting sell pays that maker instead of the house", () => {
  const start = book();
  start.orders.push({
    id: "ask-1",
    accountId: "maker-1",
    outcomeId: "yes",
    side: "sell",
    price: 500,
    remaining: 20_000_000,
    reserved: 0,
  });
  const result = execute(start, {
    outcomeId: "yes",
    side: "buy",
    mode: "market",
    spendMicro: 10_000_000,
    orderId: "take-1",
  });
  const fromMaker = result.fills.filter((fill) => fill.makerAccountId === "maker-1");
  assert.ok(fromMaker.length > 0);
  assert.equal(
    fromMaker.reduce((sum, fill) => sum + fill.cost, 0) > 0,
    true,
  );
  assert.equal(result.book.houseCash, start.houseCash);
});

test("a sell returns cash and cannot sell shares the user does not hold", () => {
  const start = book();
  assert.throws(
    () =>
      execute(start, {
        outcomeId: "yes",
        side: "sell",
        mode: "market",
        sharesMicro: 1_000_000,
        orderId: "o0",
      }),
    /No shares/,
  );
  const bought = execute(start, {
    outcomeId: "yes",
    side: "buy",
    mode: "market",
    spendMicro: 40_000_000,
    orderId: "o1",
  });
  const sold = execute(bought.book, {
    outcomeId: "yes",
    side: "sell",
    mode: "market",
    sharesMicro: bought.shares * 4,
    orderId: "o2",
  });
  assert.equal(sold.shares, bought.shares);
  assert.equal(sold.book.outcomes[0].userShares, 0);
  assert.ok(sold.book.userCash > bought.book.userCash);
});
