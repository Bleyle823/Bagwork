const base = process.env.BAGWORK_URL ?? "http://127.0.0.1:3847";

async function page(path) {
  const response = await fetch(`${base}${path}`, { redirect: "follow" });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return text;
}

function assertIncludes(text, needle, label) {
  if (!text.includes(needle)) throw new Error(`${label} is missing “${needle}”`);
}

const sports = await page("/sports");
assertIncludes(sports, "Sports", "sports board");
assertIncludes(sports, "All", "league strip");
const slug = sports.match(/href="\/markets\/([^"]+)"/)?.[1];
if (!slug) throw new Error("sports board has no market link");

const market = await page(`/markets/${slug}`);
assertIncludes(market, "Order book", "market book");
assertIncludes(market, "PRICE", "book columns");
assertIncludes(market, "SHARES", "book columns");
assertIncludes(market, "TOTAL", "book columns");
assertIncludes(market, "Spread", "book spread");
if (!/aria-label="[^"]*(up from|down from|unchanged at)/.test(market)) {
  throw new Error("odds chart does not describe the move from the first price to the last");
}

const social = await page("/social");
assertIncludes(social, "Feed", "social feed");
assertIncludes(social, "Leaderboard", "social nav");
assertIncludes(social, "Everyone", "feed scope");

const board = await page("/social/leaderboard");
assertIncludes(board, "Leaderboard", "leaderboard");
assertIncludes(board, "This week", "leaderboard range");

const following = await page("/social/following");
assertIncludes(following, "Sign in to see traders you follow", "following gate");

const combo = await page("/combo");
assertIncludes(combo, "Your Combo", "combo slip");
assertIncludes(combo, "Today", "combo day");
assertIncludes(combo, "Yes", "combo yes");
assertIncludes(combo, "/markets/", "combo event link");

console.log(`e2e ok ${base} market ${slug}`);
