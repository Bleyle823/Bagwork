import { createServer } from "node:http";
import { exclusionOverlap, quoteCombo, type QuoteLeg } from "@bagwork/engine";

const port = Number(process.env.RFQ_PORT ?? 3850);

const server = createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/quote") {
    res.writeHead(404);
    res.end();
    return;
  }
  const chunks: Buffer[] = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
        legs: (QuoteLeg & { exclusionKeys?: string[] })[];
        stakeMicro: number;
      };
      for (let i = 0; i < body.legs.length; i++) {
        for (let j = i + 1; j < body.legs.length; j++) {
          if (exclusionOverlap(body.legs[i].exclusionKeys ?? [], body.legs[j].exclusionKeys ?? [])) {
            throw new Error("Those legs cannot share a parlay.");
          }
        }
      }
      const quoted = quoteCombo(body.legs, body.stakeMicro);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(quoted));
    } catch (error) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : "Bad quote" }));
    }
  });
});

server.listen(port, () => {
  console.log(`bagwork rfq listening on ${port}`);
});
