/**
 * Dosering av DOAK ved ikke-valvulær atrieflimmer hos voksne, etter preparatomtalene (EMA):
 *   Pradaxa  https://www.ema.europa.eu/no/documents/product-information/pradaxa-epar-product-information_no.pdf
 *   Eliquis  https://www.ema.europa.eu/no/documents/product-information/eliquis-epar-product-information_no.pdf
 *   Lixiana  https://www.ema.europa.eu/no/documents/product-information/lixiana-epar-product-information_no.pdf
 *   Xarelto  https://www.ema.europa.eu/no/documents/product-information/xarelto-epar-product-information_no.pdf
 *
 * Nyrefunksjonen er kreatininclearance (Cockcroft-Gault), slik preparatomtalene bruker.
 * Alt som mangler eller ikke er gyldig gir null, aldri en dose.
 */
export interface DoakInput {
  preparat: unknown;
  crcl: unknown;
  alder80?: unknown;
  vekt60?: unknown;
  kreatinin133?: unknown;
  verapamil?: unknown;
  interaksjon?: unknown;
}

/** Kreatininclearance i ml/min etter Cockcroft-Gault, med S-kreatinin i µmol/L. Én desimal. */
export function cockcroftGault(alder: number, vekt: number, kjonn: "Mann" | "Kvinne", kreatinin: number): number {
  const crcl = (1.23 * (140 - alder) * vekt * (kjonn === "Kvinne" ? 0.85 : 1)) / kreatinin;
  return Math.round(crcl * 10) / 10;
}

export type DoakNivaa = "standard" | "redusert" | "ikke";

export interface DoakSvar {
  nivaa: DoakNivaa;
  dose: string;
  grunner: string[];
  merknader: string[];
}

const GRENSE = "Kreatininclearance (CrCl) er beregnet med Cockcroft-Gault og oppgitt vekt. eGFR fra laboratoriet kan gi en annen dose. Beregningen er usikker ved ustabil nyrefunksjon og svært høy eller lav kroppsvekt.";
const INDUKTOR = "Sterke induktorer (f.eks. rifampicin, karbamazepin, fenytoin, johannesurt) kan gi for lav effekt. Kontroller alltid interaksjoner.";

function jaNei(v: unknown): boolean | null {
  return v === "Ja" ? true : v === "Nei" ? false : null;
}

export function doakDosering(input: DoakInput): DoakSvar | null {
  const preparat = String(input.preparat ?? "");
  const crcl = input.crcl === "" || input.crcl == null ? NaN : Number(String(input.crcl).replace(",", "."));
  if (!Number.isFinite(crcl) || crcl <= 0 || crcl > 2000) return null;

  const interaksjon = jaNei(input.interaksjon);
  if (interaksjon === null) return null;
  const crclTekst = `CrCl ${crcl} ml/min`;
  const merknader = [GRENSE, INDUKTOR];
  const svar = (nivaa: DoakNivaa, dose: string, grunner: string[], ekstra: string[] = []): DoakSvar => ({
    nivaa, dose, grunner, merknader: [...ekstra, ...merknader]
  });

  if (preparat === "Apixaban (Eliquis)") {
    const [alder, vekt, krea] = [jaNei(input.alder80), jaNei(input.vekt60), jaNei(input.kreatinin133)];
    if (alder === null || vekt === null || krea === null) return null;
    if (crcl < 15) return svar("ikke", "Ikke anbefalt ved CrCl under 15", [crclTekst]);
    if (interaksjon) return svar("ikke", "Ikke anbefalt sammen med sterk hemmer av CYP3A4 og P-gp", ["Interaksjon"]);
    if (crcl < 30) return svar("redusert", "Reduser dose: 2,5 mg x 2", [crclTekst]);
    const kriterier = [alder && "alder ≥80 år", vekt && "vekt ≤60 kg", krea && "S-kreatinin ≥133 µmol/L"].filter(Boolean) as string[];
    return kriterier.length >= 2
      ? svar("redusert", "Reduser dose: 2,5 mg x 2", kriterier)
      : svar("standard", "5 mg x 2", kriterier.length ? [`bare ett reduksjonskriterium (${kriterier[0]})`] : []);
  }

  if (preparat === "Dabigatran (Pradaxa)") {
    const [alder, verapamil] = [jaNei(input.alder80), jaNei(input.verapamil)];
    if (alder === null || verapamil === null) return null;
    if (crcl < 30) return svar("ikke", "Kontraindisert ved CrCl under 30", [crclTekst]);
    if (interaksjon) return svar("ikke", "Kontraindisert sammen med sterk P-gp-hemmer", ["Interaksjon"]);
    const grunner = [alder && "alder ≥80 år", verapamil && "samtidig verapamil"].filter(Boolean) as string[];
    if (grunner.length) return svar("redusert", "Reduser dose: 110 mg x 2", grunner);
    const vurder = "Vurder 110 mg x 2 ved høy blødningsrisiko, også ved alder 75–80 år, gastritt, øsofagitt eller reflukssykdom.";
    return crcl <= 50
      ? svar("standard", "150 mg x 2 (vurder 110 mg x 2 ved høy blødningsrisiko)", [crclTekst], [vurder])
      : svar("standard", "150 mg x 2", [], [vurder]);
  }

  if (preparat === "Edoxaban (Lixiana)") {
    const vekt = jaNei(input.vekt60);
    if (vekt === null) return null;
    if (crcl < 15) return svar("ikke", "Ikke anbefalt ved CrCl under 15", [crclTekst]);
    const grunner = [crcl <= 50 && crclTekst, vekt && "vekt ≤60 kg", interaksjon && "samtidig P-gp-hemmer"].filter(Boolean) as string[];
    return grunner.length
      ? svar("redusert", "Reduser dose: 30 mg x 1", grunner)
      : svar("standard", "60 mg x 1", [], ["Effekten kan være lavere ved høy CrCl. Vurder tromboembolisk risiko og blødningsrisiko nøye."]);
  }

  if (preparat === "Rivaroxaban (Xarelto)") {
    if (crcl < 15) return svar("ikke", "Ikke anbefalt ved CrCl under 15", [crclTekst]);
    if (interaksjon) return svar("ikke", "Ikke anbefalt sammen med sterk hemmer av CYP3A4 og P-gp, eller dronedaron", ["Interaksjon"]);
    if (crcl < 50) {
      return svar("redusert", "Reduser dose: 15 mg x 1 (til mat)", [crclTekst], crcl < 30 ? ["Brukes med forsiktighet ved CrCl 15–29."] : []);
    }
    return svar("standard", "20 mg x 1 (til mat)", []);
  }

  return null;
}
