/**
 * Build / one-shot: ensure the four preset worldlines exist with fixed numbers and their libraries.
 * Skips quietly when it cannot run. Failures are logged but do not fail the build,
 * so a number conflict can never take the site down.
 */
import { ensurePresetWorldlines } from "../src/lib/aresriaPresetWorldlines";

async function main() {
  const force = process.argv.includes("--force");
  if (!process.env.R2_ACCOUNT_ID && !force && process.env.VERCEL !== "1") {
    console.log("[ensure-preset-worldlines] skip: no R2 and not on Vercel (pass --force for local data/)");
    return;
  }
  try {
    const result = await ensurePresetWorldlines();
    for (const r of result.results) {
      console.log("[ensure-preset-worldlines]", JSON.stringify(r));
    }
    console.log("[ensure-preset-worldlines] catalog", JSON.stringify(result.catalog));
  } catch (e) {
    console.error("[ensure-preset-worldlines] error", e);
  }
}

main().catch((e) => {
  console.error("[ensure-preset-worldlines] error", e);
});
