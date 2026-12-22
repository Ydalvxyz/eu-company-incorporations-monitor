import type { CompanyIncorporationRecord } from "../types.js";
import {
  cleanString,
  computeContentHash,
  computeRecordId,
  fetchJsonWithRetry,
  normalizeDateToIso,
} from "../utils.js";

export interface FranceDirigeant {
  nom?: string | null;
  prenoms?: string | null;
  denomination?: string | null;
  qualite?: string | null;
}

export interface FranceSiege {
  siret?: string | null;
  adresse?: string | null;
  code_postal?: string | null;
  libelle_commune?: string | null;
  departement?: string | null;
  region?: string | null;
  date_creation?: string | null;
}

export interface FranceEntrepriseItem {
  siren: string;
  nom_complet?: string | null;
  nom_raison_sociale?: string | null;
  date_creation?: string | null;
  nature_juridique?: string | null;
  activite_principale?: string | null;
  section_activite_principale?: string | null;
  tranche_effectif_salarie?: string | null;
  categorie_entreprise?: string | null;
  etat_administratif?: string | null;
  siege?: FranceSiege | null;
  dirigeants?: FranceDirigeant[] | null;
}

interface FranceSearchResponse {
  results?: FranceEntrepriseItem[];
  total_results?: number;
}

export function normalizeFranceSireneItem(
  item: FranceEntrepriseItem,
  scrapedAt: string
): CompanyIncorporationRecord {
  const siren = String(item.siren).trim();
  const companyName =
    cleanString(item.nom_complet) ??
    cleanString(item.nom_raison_sociale) ??
    `SIREN ${siren}`;
  const incorporationDate = normalizeDateToIso(item.date_creation);
  const registrationDate =
    normalizeDateToIso(item.siege?.date_creation) ?? incorporationDate;
  const sourceUrl = `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`;

  const directors = (item.dirigeants ?? [])
    .slice(0, 10)
    .map((d) => {
      const person = [cleanString(d.prenoms), cleanString(d.nom)]
        .filter(Boolean)
        .join(" ");
      const name = person || cleanString(d.denomination);
      if (!name) return null;
      const role = cleanString(d.qualite);
      return role ? `${name} (${role})` : name;
    })
    .filter((v): v is string => Boolean(v));

  const status =
    item.etat_administratif === "A"
      ? "ACTIVE"
      : item.etat_administratif === "C"
        ? "CLOSED"
        : cleanString(item.etat_administratif) ?? "UNKNOWN";

  return {
    recordId: computeRecordId("france-sirene-incorporations", siren),
    source: "france-sirene-incorporations",
    country: "FR",
    registryId: siren,
    secondaryId: cleanString(item.siege?.siret),
    companyName,
    legalForm: cleanString(item.nature_juridique),
    status,
    incorporationDate,
    registrationDate,
    industryCode: cleanString(item.activite_principale),
    industryDescription: cleanString(item.section_activite_principale)
      ? `NAF Section ${item.section_activite_principale}`
      : null,
    address: cleanString(item.siege?.adresse),
    city: cleanString(item.siege?.libelle_commune),
    postalCode: cleanString(item.siege?.code_postal),
    region: cleanString(item.siege?.departement),
    employeeBand: cleanString(item.tranche_effectif_salarie),
    directors,
    website: null,
    sourceUrl,
    contentHash: computeContentHash({
      source: "france-sirene-incorporations",
      registryId: siren,
      companyName,
      registrationDate,
      sourceUrl,
    }),
    scrapedAt,
  };
}

export async function fetchFranceSireneIncorporations(
  opts: {
    maxItems: number;
    query?: string;
    department?: string;
    nafCode?: string;
  },
  scrapedAt: string
): Promise<CompanyIncorporationRecord[]> {
  const results: CompanyIncorporationRecord[] = [];
  const perPage = Math.min(25, Math.max(1, opts.maxItems));
  const maxPages = Math.min(10, Math.ceil(opts.maxItems / perPage));

  for (let page = 1; page <= maxPages && results.length < opts.maxItems; page++) {
    const params = new URLSearchParams({
      etat_administratif: "A",
      per_page: String(perPage),
      page: String(page),
    });
    if (opts.query?.trim()) params.set("q", opts.query.trim());
    if (opts.department?.trim()) params.set("departement", opts.department.trim());
    if (opts.nafCode?.trim()) params.set("activite_principale", opts.nafCode.trim());

    const url = `https://recherche-entreprises.api.gouv.fr/search?${params.toString()}`;
    const data = await fetchJsonWithRetry<FranceSearchResponse>(url);
    const items = data.results ?? [];
    if (items.length === 0) break;

    for (const item of items) {
      if (!item.siren) continue;
      results.push(normalizeFranceSireneItem(item, scrapedAt));
      if (results.length >= opts.maxItems) break;
    }
  }

  return results;
}
