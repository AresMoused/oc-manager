/**
 * Build / one-shot: ensure 赛博朋克世界线 exists with cyberpunk library in R2 (or local data/).
 * Skips quietly when it cannot run; never modifies fantasy Aresria (0153).
 */
import { ensureCyberpunkWorldlineIfConfigured } from "../src/lib/aresriaCyberpunkWorldline";

async function main() {
  const force = process.argv.includes("--force");
  if (!process.env.R2_ACCOUNT_ID && !force && process.env.VERCEL !== "1") {
    console.log("[ensure-cyberpunk-worldline] skip: no R2 and not on Vercel (pass --force for local data/)");
    return;
  }
  const result = await ensureCyberpunkWorldlineIfConfigured();
  if (!result.ok) {
    console.error("[ensure-cyberpunk-worldline] failed:", result.error);
    // Do not fail the production build if the name is retired; only fail hard on unexpected errors.
    if (String(result.error).includes("退役")) {
      console.warn("[ensure-cyberpunk-worldline] continuing build");
      return;
    }
    process.exitCode = 1;
    return;
  }
  console.log(
    "[ensure-cyberpunk-worldline]",
    JSON.stringify({
      created: !!result.created,
      libraryUpdated: !!result.libraryUpdated,
      worldline: result.worldline,
      counts: result.counts,
      skipped: result.skipped,
    })
  );
}

main().catch((e) => {
  console.error("[ensure-cyberpunk-worldline] error", e);
  process.exitCode = 1;
});
