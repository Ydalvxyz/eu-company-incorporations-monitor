import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Ajv } from "ajv";
import { normalizeFranceSireneItem } from "../src/sources/franceSirene.js";
import { normalizeNorwayBrregItem } from "../src/sources/norwayBrreg.js";
import { matchesFilters } from "../src/utils.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const datasetSchemaRaw = JSON.parse(
  readFileSync(resolve(__dirname, "../../.actor/dataset_schema.json"), "utf8")
);
const ajv = new Ajv({ strict: false });
const validateRecord = ajv.compile(datasetSchemaRaw.fields);

test("normalizeFranceSireneItem emits AJV-valid record including null optional fields", () => {
  const rec = normalizeFranceSireneItem(
    {
      siren: "912345678",
      nom_complet: "ORBITGUARD TECH SAS",
      date_creation: "2026-12-10",
      nature_juridique: "5710",
      activite_principale: "62.01Z",
      etat_administratif: "A",
      siege: {
        siret: "91234567800019",
        adresse: "10 RUE DE LA PAIX 75002 PARIS",
        code_postal: "75002",
        libelle_commune: "PARIS",
        departement: "75",
      },
      dirigeants: [{ nom: "MARTIN", prenoms: "ALICE", qualite: "Président" }],
    },
    "2026-12-22T20:00:00.000Z"
  );

  assert.equal(rec.country, "FR");
  assert.equal(rec.registryId, "912345678");
  assert.equal(rec.website, null);
  assert.deepEqual(rec.directors, ["ALICE MARTIN (Président)"]);
  assert.equal(validateRecord(rec), true, JSON.stringify(validateRecord.errors));
});

test("normalizeNorwayBrregItem emits AJV-valid record with null optional fields", () => {
  const rec = normalizeNorwayBrregItem(
    {
      organisasjonsnummer: "939154418",
      navn: "NORDIC DATA AS",
      organisasjonsform: { kode: "AS", beskrivelse: "Aksjeselskap" },
      registreringsdatoEnhetsregisteret: "2026-12-22",
      stiftelsesdato: "2026-12-01",
      naeringskode1: { kode: "62.010", beskrivelse: "Programmeringstjenester" },
      forretningsadresse: {
        adresse: ["Storgata 1"],
        postnummer: "0155",
        poststed: "OSLO",
        kommune: "OSLO",
        land: "Norge",
      },
    },
    "2026-12-22T20:00:00.000Z"
  );

  assert.equal(rec.country, "NO");
  assert.equal(rec.secondaryId, null);
  assert.equal(rec.employeeBand, null);
  assert.equal(validateRecord(rec), true, JSON.stringify(validateRecord.errors));
});

test("matchesFilters filters by keywords and sinceDate", () => {
  const rec = normalizeNorwayBrregItem(
    {
      organisasjonsnummer: "939154418",
      navn: "NORDIC CLOUD AS",
      registreringsdatoEnhetsregisteret: "2026-12-22",
    },
    "2026-12-22T20:00:00.000Z"
  );
  assert.equal(matchesFilters(rec, { keywords: ["cloud"], sinceDate: "2026-12-01T00:00:00.000Z" }), true);
  assert.equal(matchesFilters(rec, { keywords: ["biotech"], sinceDate: null }), false);
  assert.equal(matchesFilters(rec, { keywords: [], sinceDate: "2026-12-25T00:00:00.000Z" }), false);
});
