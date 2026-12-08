import assert from "node:assert/strict";
import test from "node:test";
import { comboWindowOpen, exclusionOverlap, profitFee, quoteCombo, settleCredits, takerFee, twoSided, type QuoteLeg } from "./pricing";

function leg(id: string, priceTenths: number, side: "yes" | "no" = "yes"): QuoteLeg {
  return {
    questionId: id,
    outcomeId: id,
    priceTenths,
    title: id,
    name: id,
    color: "#fff",
    badge: "T",
    side,
  };
}

test("a no leg is priced at the complement", () => {
  const quoted = quoteCombo([leg("a", 200, "no"), leg("b", 500)], 1_000_000);
  assert.equal(quoted.probability, 0.4);
  assert.equal(quoted.userCostMicro, 990_000);
  assert.equal(quoted.quotes[0]?.payoutMicro, Math.floor((990_000 / 0.4) * 0.968));
});

test("exclusion keys overlap by set intersection, not by venue", () => {
  assert.equal(exclusionOverlap(["fam:kalshi:a"], ["fam:polymarket:b"]), false);
  assert.equal(
    exclusionOverlap(["game:nba:2026-12-02:lakers|nuggets", "fam:kalshi:kx"], ["game:nba:2026-12-02:lakers|nuggets", "fam:polymarket:pm"]),
    true,
  );
  assert.equal(exclusionOverlap(["kp:kalshi:event:moneyline|spread"], ["kp:kalshi:event:moneyline"]), false);
  assert.equal(exclusionOverlap(["kp:kalshi:event:moneyline|spread"], ["kp:kalshi:event:moneyline|spread"]), true);
});

test("two legs from one question are rejected", () => {
  const same = { ...leg("a", 400), questionId: "shared" };
  const other = { ...leg("b", 400), questionId: "shared" };
  assert.throws(() => quoteCombo([same, other], 1_000_000), /one outcome from each market/);
});

test("taker fee is 1% of gross, floored, and odds apply to net stake", () => {
  const bet = 25_000_000;
  const fee = takerFee(bet);
  const userCost = bet - fee;
  const payout = userCost * 4;
  const profit = payout - userCost;
  assert.equal(fee, 250_000);
  assert.equal(userCost, 24_750_000);
  assert.equal(payout, 99_000_000);
  assert.equal(profitFee(profit), 742_500);
  assert.equal(payout - profitFee(profit), 98_257_500);
});

test("stake outside $1–$1000 is rejected", () => {
  assert.throws(() => quoteCombo([leg("a", 400)], 999_999), /between \$1 and \$1,000/);
  assert.throws(() => quoteCombo([leg("a", 400)], 1_000_000_001), /between \$1 and \$1,000/);
});

test("a one-sided book gets no quotes", () => {
  const quoted = quoteCombo([leg("a", 5), leg("b", 500)], 1_000_000);
  assert.equal(quoted.quotes.length, 0);
  assert.equal(twoSided(5), false);
  assert.equal(twoSided(500), true);
});

test("combo window is 7 days and rejects unknown close times", () => {
  const now = Date.parse("2026-12-02T00:00:00Z");
  assert.equal(comboWindowOpen(null, now), false);
  assert.equal(comboWindowOpen("2026-12-08T00:00:00Z", now), true);
  assert.equal(comboWindowOpen("2026-12-10T00:00:00Z", now), false);
});

test("settlement credits match the 25 USDC / 4.0 docs example", () => {
  const bet = 25_000_000;
  const payout = 99_000_000;
  assert.deepEqual(settleCredits(0, bet, payout), { user: 98_257_500, house: 0, fee: 742_500 });
  assert.deepEqual(settleCredits(2, bet, payout), { user: bet, house: 74_250_000, fee: 0 });
});
