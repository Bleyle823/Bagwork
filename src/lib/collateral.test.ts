import assert from "node:assert/strict";
import test from "node:test";
import { grossLock, worstCaseLoss } from "./collateral";
import { quoteCombo } from "./pricing";

const usd = (n: number) => n * 1_000_000;

test("opposite outcomes of one question share one lock", () => {
  const book = [
    {
      id: "above",
      loss: usd(180),
      legs: [{ questionId: "btc", outcomeId: "above" }],
    },
    {
      id: "below",
      loss: usd(180),
      legs: [{ questionId: "btc", outcomeId: "below" }],
    },
  ];
  const worst = worstCaseLoss(book);
  assert.equal(worst.exact, true);
  assert.equal(worst.loss, usd(180));
  assert.equal(grossLock(book) - worst.loss, usd(180));
});

test("independent combos add", () => {
  const book = [
    {
      id: "btc",
      loss: usd(180),
      legs: [{ questionId: "btc", outcomeId: "above" }],
    },
    {
      id: "lakers",
      loss: usd(180),
      legs: [{ questionId: "lakers", outcomeId: "yes" }],
    },
  ];
  assert.equal(worstCaseLoss(book).loss, usd(360));
});

test("three-way worst case keeps the heavier partner", () => {
  const book = [
    { id: "a", loss: usd(100), legs: [{ questionId: "q", outcomeId: "a" }] },
    { id: "b", loss: usd(40), legs: [{ questionId: "q", outcomeId: "b" }] },
    { id: "c", loss: usd(25), legs: [{ questionId: "other", outcomeId: "c" }] },
  ];
  assert.equal(worstCaseLoss(book).loss, usd(125));
});

test("makers compete and the taker keeps the best payout", () => {
  const { quotes, feeMicro } = quoteCombo(
    [
      {
        questionId: "spx",
        outcomeId: "above",
        priceTenths: 560,
        title: "S&P",
        name: "Above",
        color: "#fff",
        badge: "SPX",
      },
      {
        questionId: "oil",
        outcomeId: "above",
        priceTenths: 770,
        title: "Oil",
        name: "Above",
        color: "#fff",
        badge: "OIL",
      },
    ],
    usd(4),
  );
  assert.equal(quotes[0].maker, "Keel");
  assert.ok(quotes[0].payoutMicro > quotes[1].payoutMicro);
  assert.ok(Math.abs(quotes[0].multiplier - 2.25) < 0.03);
  assert.equal(feeMicro, 40_000);
});
