import { captureHistoricalVersionStateSnapshot } from "../src/index.js";

const game = process.argv[2] ?? "stumble-guys";
try {
  const result = await captureHistoricalVersionStateSnapshot({ game });
  // Deliberately safe operational output: no configuration values or records.
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(JSON.stringify({ game, availability: "UNAVAILABLE", reason: error?.message ?? "Historical snapshot capture failed." }));
  process.exitCode = 1;
}
