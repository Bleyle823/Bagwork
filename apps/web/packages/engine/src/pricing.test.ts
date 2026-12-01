import assert from "node:assert/strict";
import test from "node:test";
import { quoteCombo, type QuoteLeg } from "./pricing";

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
  assert.equal(quoted.quotes[0]?.payoutMicro, Math.floor(2_500_000 * 0.968));
});

test("two legs from one question are rejected", () => {
  const same = { ...leg("a", 400), questionId: "shared" };
  const other = { ...leg("b", 400), questionId: "shared" };
  assert.throws(() => quoteCombo([same, other], 1_000_000), /one outcome from each market/);
});
