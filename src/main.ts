import { Actor, log } from "apify";
import { fetchFranceSireneIncorporations } from "./sources/franceSirene.js";
import { fetchNorwayBrregIncorporations } from "./sources/norwayBrreg.js";
import type {
  ActorInput,
  CompanyIncorporationRecord,
  SourceName,
} from "./types.js";
import { matchesFilters, normalizeDateToIso, safeCharge } from "./utils.js";

const DEFAULT_SOURCES: SourceName[] = [
  "france-sirene-incorporations",
  "norway-brreg-incorporations",
];
const PUSH_BATCH_SIZE = 25;

await Actor.init();

try {
  const input = (await Actor.getInput<ActorInput>()) ?? {};
  const requestedSources =
    input.sources && input.sources.length > 0 ? input.sources : DEFAULT_SOURCES;
  const keywords = (input.keywords ?? []).map((k) => k.trim()).filter(Boolean);
  const sinceDate = normalizeDateToIso(input.sinceDate);
  const maxItems = Math.max(1, Math.min(500, input.maxItems ?? 50));
  const maxItemsPerSource = Math.max(
    1,
    Math.min(250, input.maxItemsPerSource ?? 25)
  );
  const scrapedAt = new Date().toISOString();

  await safeCharge("run-start", 1);

  const collected: CompanyIncorporationRecord[] = [];
  const seenIds = new Set<string>();
  const sourceStats: Record<
    string,
    { fetched: number; emitted: number; error?: string }
  > = {};

  for (const source of requestedSources) {
    if (collected.length >= maxItems) break;
    try {
      let rawRecords: CompanyIncorporationRecord[] = [];
      if (source === "france-sirene-incorporations") {
        rawRecords = await fetchFranceSireneIncorporations(
          {
            maxItems: maxItemsPerSource,
            query: input.query,
            department: input.franceDepartment,
            nafCode: input.franceNafCode,
          },
          scrapedAt
        );
      } else if (source === "norway-brreg-incorporations") {
        rawRecords = await fetchNorwayBrregIncorporations(
          maxItemsPerSource,
          scrapedAt
        );
      }

      let emittedForSource = 0;
      for (const rec of rawRecords) {
        if (collected.length >= maxItems || emittedForSource >= maxItemsPerSource) {
          break;
        }
        if (seenIds.has(rec.recordId)) continue;
        if (!matchesFilters(rec, { keywords, sinceDate })) continue;

        seenIds.add(rec.recordId);
        collected.push(rec);
        emittedForSource++;
      }

      sourceStats[source] = {
        fetched: rawRecords.length,
        emitted: emittedForSource,
      };
      log.info(`Source "${source}" completed`, sourceStats[source]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sourceStats[source] = { fetched: 0, emitted: 0, error: message };
      log.error(`Source "${source}" failed: ${message}`);
    }
  }

  collected.sort((a, b) =>
    String(b.registrationDate ?? "").localeCompare(String(a.registrationDate ?? ""))
  );

  if (collected.length > 0) {
    for (let i = 0; i < collected.length; i += PUSH_BATCH_SIZE) {
      const batch = collected.slice(i, i + PUSH_BATCH_SIZE);
      await Actor.pushData(batch);
    }
    const charge = await safeCharge(
      "company-incorporation-extracted",
      collected.length
    );
    log.info("Pushed company incorporation records to dataset", {
      totalEmitted: collected.length,
      chargedCount: charge.chargedCount,
    });
  } else {
    log.warning("No company incorporation records matched the configured filters.");
  }

  await Actor.setValue("RUN_SUMMARY", {
    actor: "eu-company-incorporations-monitor",
    scrapedAt,
    totalEmitted: collected.length,
    sourcesRequested: requestedSources,
    sourceStats,
    filters: {
      keywords,
      query: input.query ?? "",
      franceDepartment: input.franceDepartment ?? "",
      franceNafCode: input.franceNafCode ?? "",
      sinceDate: sinceDate ?? null,
      maxItems,
      maxItemsPerSource,
    },
  });

  await Actor.exit();
} catch (err) {
  log.exception(err as Error, "Actor failed");
  await Actor.fail((err as Error).message);
}
