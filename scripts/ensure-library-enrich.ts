/**
 * Build / one-shot: append enriched seed entries into live libraries once per worldline.
 * Marker library-enrich-v1.json prevents re-running; never overwrites existing entries.
 */
import { ensureLibraryEnrichment } from "../src/lib/aresriaLibraryEnrich";

async function main() {
  const force = process.argv.includes("--force");
  if (!process.env.R2_ACCOUNT_ID && !force && process.env.VERCEL !== "1") {
    console.log("[ensure-library-enrich] skip: no R2 and not on Vercel (pass --force for local data/)");
    return;
  }
  try {
    const result = await ensureLibraryEnrichment();
    console.log("[ensure-library-enrich]", JSON.stringify({ ok: result.ok, version: result.version }));
    for (const r of result.results) {
      console.log("[ensure-library-enrich]", JSON.stringify(r));
    }
  } catch (e) {
    console.error("[ensure-library-enrich] error", e);
    // Do not fail the production build on enrich errors.
  }
}

main().catch((e) => {
  console.error("[ensure-library-enrich] error", e);
});
