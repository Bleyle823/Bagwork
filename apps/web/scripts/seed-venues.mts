import { seedVenues } from "../src/lib/db.ts";

async function main() {
  await seedVenues();
  console.log("seed-venues done");
}

await main();
