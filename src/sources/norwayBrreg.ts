import type { CompanyIncorporationRecord } from "../types.js";
import {
  cleanString,
  computeContentHash,
  computeRecordId,
  fetchJsonWithRetry,
  normalizeDateToIso,
} from "../utils.js";

export interface NorwayBrregEnhet {
  organisasjonsnummer: string;
  navn?: string | null;
  organisasjonsform?: {
    kode?: string | null;
    beskrivelse?: string | null;
  } | null;
  registreringsdatoEnhetsregisteret?: string | null;
  stiftelsesdato?: string | null;
  naeringskode1?: {
    kode?: string | null;
    beskrivelse?: string | null;
  } | null;
  antallAnsatte?: number | null;
  aktivitet?: string[] | null;
  forretningsadresse?: {
    adresse?: string[] | null;
    postnummer?: string | null;
    poststed?: string | null;
    kommune?: string | null;
    land?: string | null;
  } | null;
  hjemmeside?: string | null;
  konkurs?: boolean | null;
  underAvvikling?: boolean | null;
}

interface NorwayBrregResponse {
  _embedded?: {
    enheter?: NorwayBrregEnhet[];
  };
}

export function normalizeNorwayBrregItem(
  item: NorwayBrregEnhet,
  scrapedAt: string
): CompanyIncorporationRecord {
  const orgnr = String(item.organisasjonsnummer).trim();
  const companyName = cleanString(item.navn) ?? `ORG ${orgnr}`;
  const registrationDate = normalizeDateToIso(
    item.registreringsdatoEnhetsregisteret
  );
  const incorporationDate =
    normalizeDateToIso(item.stiftelsesdato) ?? registrationDate;
  const sourceUrl = `https://virksomhet.brreg.no/nb/oppslag/enheter/${orgnr}`;

  const legalForm = cleanString(
    [item.organisasjonsform?.kode, item.organisasjonsform?.beskrivelse]
      .filter(Boolean)
      .join(" - ")
  );

  const addr = item.forretningsadresse;
  const street = (addr?.adresse ?? []).filter(Boolean).join(", ");
  const fullAddress = cleanString(
    [street, addr?.postnummer, addr?.poststed, addr?.land]
      .filter(Boolean)
      .join(" ")
  );

  const industryDescription =
    cleanString(item.naeringskode1?.beskrivelse) ??
    cleanString((item.aktivitet ?? []).join(" "));

  const status = item.konkurs
    ? "BANKRUPT"
    : item.underAvvikling
      ? "LIQUIDATION"
      : "ACTIVE";

  const websiteRaw = cleanString(item.hjemmeside);
  const website = websiteRaw
    ? websiteRaw.startsWith("http")
      ? websiteRaw
      : `https://${websiteRaw}`
    : null;

  return {
    recordId: computeRecordId("norway-brreg-incorporations", orgnr),
    source: "norway-brreg-incorporations",
    country: "NO",
    registryId: orgnr,
    secondaryId: null,
    companyName,
    legalForm,
    status,
    incorporationDate,
    registrationDate,
    industryCode: cleanString(item.naeringskode1?.kode),
    industryDescription,
    address: fullAddress,
    city: cleanString(addr?.poststed) ?? cleanString(addr?.kommune),
    postalCode: cleanString(addr?.postnummer),
    region: cleanString(addr?.kommune),
    employeeBand:
      typeof item.antallAnsatte === "number" ? String(item.antallAnsatte) : null,
    directors: [],
    website,
    sourceUrl,
    contentHash: computeContentHash({
      source: "norway-brreg-incorporations",
      registryId: orgnr,
      companyName,
      registrationDate,
      sourceUrl,
    }),
    scrapedAt,
  };
}

export async function fetchNorwayBrregIncorporations(
  maxItems: number,
  scrapedAt: string
): Promise<CompanyIncorporationRecord[]> {
  const results: CompanyIncorporationRecord[] = [];
  const pageSize = Math.min(50, Math.max(1, maxItems));
  const maxPages = Math.min(6, Math.ceil(maxItems / pageSize));

  for (let page = 0; page < maxPages && results.length < maxItems; page++) {
    const params = new URLSearchParams({
      size: String(pageSize),
      page: String(page),
      sort: "registreringsdatoEnhetsregisteret,desc",
    });
    const url = `https://data.brreg.no/enhetsregisteret/api/enheter?${params.toString()}`;
    const data = await fetchJsonWithRetry<NorwayBrregResponse>(url);
    const items = data._embedded?.enheter ?? [];
    if (items.length === 0) break;

    for (const item of items) {
      if (!item.organisasjonsnummer) continue;
      results.push(normalizeNorwayBrregItem(item, scrapedAt));
      if (results.length >= maxItems) break;
    }
  }

  return results;
}
