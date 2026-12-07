import assert from "node:assert/strict";
import test from "node:test";
import { chanceSentence, frameChart, stackBook, stampsFrom, withLivePrice } from "./odds";

test("a one-point drop is down from the earlier percent to the later one", () => {
  const stamps = withLivePrice(
    stampsFrom([
      { ts: "2026-12-01T10:00:00.000Z", priceTenths: 400 },
      { ts: "2026-12-01T16:00:00.000Z", priceTenths: 392 },
    ]),
    390,
    Date.parse("2026-12-01T18:00:00.000Z"),
  );
  assert.equal(chanceSentence("Coventry City", stamps), "Coventry City: down from 40% to 39%");
  assert.equal(stamps.at(-1)?.priceTenths, 390);
});

test("later prints sit to the right and a higher price sits higher", () => {
  const stamps = stampsFrom([
    { ts: "2026-12-01T10:00:00.000Z", priceTenths: 300 },
    { ts: "2026-12-01T16:00:00.000Z", priceTenths: 700 },
  ]);
  const frame = frameChart(stamps, 640, 220, 28, 18, 36);
  assert.ok(frame.dots[1].x > frame.dots[0].x);
  assert.ok(frame.dots[1].y < frame.dots[0].y);
  assert.equal(frame.ticks[0].label, `${Math.round(frame.max / 10)}%`);
});

test("book totals accumulate away from the touch", () => {
  const asks = stackBook(
    [
      { price: 393, qty: 574_000_000 },
      { price: 394, qty: 88_000_000 },
    ],
    "ask",
  );
  assert.equal(asks[0].price, 393);
  assert.equal(asks[0].total, Math.round((574_000_000 * 393) / 1000));
  assert.equal(asks[1].total, asks[0].total + Math.round((88_000_000 * 394) / 1000));
});
