export type SourceName =
  | "france-sirene-incorporations"
  | "norway-brreg-incorporations";

export interface ActorInput {
  sources?: SourceName[];
  keywords?: string[];
  query?: string;
  franceDepartment?: string;
  franceNafCode?: string;
  sinceDate?: string;
  maxItems?: number;
  maxItemsPerSource?: number;
}

export interface CompanyIncorporationRecord {
  recordId: string;
  source: SourceName;
  country: "FR" | "NO";
  registryId: string;
  secondaryId: string | null;
  companyName: string;
  legalForm: string | null;
  status: string;
  incorporationDate: string | null;
  registrationDate: string | null;
  industryCode: string | null;
  industryDescription: string | null;
  address: string | null;
  city: string | null;
  postalCode: string | null;
  region: string | null;
  employeeBand: string | null;
  directors: string[];
  website: string | null;
  sourceUrl: string;
  contentHash: string;
  scrapedAt: string;
}
