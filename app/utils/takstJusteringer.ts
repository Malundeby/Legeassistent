import type { Takst } from "./takstkartotek";

/**
 * Takster som endres på en bestemt dato. Beløpene byttes av seg selv når datoen kommer,
 * så kartoteket kan oppdateres på forhånd. Når alle datoene er passert, kan beløpene
 * flyttes inn i TAKSTER og oppføringen her slettes.
 */
export interface TakstJustering {
  fra: string; // ÅÅÅÅ-MM-DD, norsk dato
  kilde: string;
  belop: Record<string, { h: number; r: number; e: number }>;
}

export const JUSTERINGER: TakstJustering[] = [
  {
    fra: "2027-01-01",
    kilde: "https://lovdata.no/dokument/SF/forskrift/2026-12-17-3011",
    belop: {
      "2ad": { h: 202, r: 23, e: 179 },
      "2cd": { h: 148, r: 148, e: 0 },
      "2cdd": { h: 8, r: 8, e: 0 }
    }
  }
];

/** Dagens dato i Norge som ÅÅÅÅ-MM-DD, uansett hvor maskinen står. */
export function norskDato(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function gjeldendeTakst(takst: Takst, dato: string = norskDato()): Takst {
  return JUSTERINGER.reduce((t, j) => (j.fra <= dato && j.belop[t.code] ? { ...t, ...j.belop[t.code] } : t), takst);
}

/** Neste endring for en takst, om det er noen etter datoen. */
export function kommendeEndring(code: string, dato: string = norskDato()) {
  const j = JUSTERINGER.find((x) => x.fra > dato && x.belop[code]);
  return j ? { fra: j.fra, ...j.belop[code] } : null;
}
