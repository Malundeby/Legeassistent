import type { Calculator } from "@/app/utils/toolRegistry";
import { cockcroftGault, doakDosering } from "./doakDosering";

export function getFieldOptionScore(
  field: Calculator["fields"][number],
  option: string,
  index: number
): number {
  if (field.scores && field.scores[index] !== undefined) {
    return field.scores[index];
  }
  const match = option.match(/^(-?\d+(?:\.\d+)?)/);
  if (match) return parseFloat(match[1]);
  if (option === "Ja") return 1;
  if (option === "Nei") return 0;
  return index + 1;
}

/** Lower and upper bound (inclusive) of an option such as "<65", "65–69", "≥80" or "30-60". */
function optionRange(option: string): [number, number] | null {
  const t = option.replace(/\s/g, "").replace(",", ".");
  let m = t.match(/^(\d+(?:\.\d+)?)[–-](\d+(?:\.\d+)?)$/);
  if (m) return [parseFloat(m[1]), parseFloat(m[2])];
  m = t.match(/^(<|≤|>|≥)(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const n = parseFloat(m[2]);
  if (m[1] === "<") return [-Infinity, n - 1e-9];
  if (m[1] === "≤") return [-Infinity, n];
  if (m[1] === ">") return [n + 1e-9, Infinity];
  return [n, Infinity];
}

/**
 * The option a select value stands for: the option itself, or, when a number was typed
 * into the box, the option whose range holds it ("72" → "70–74"). Null when nothing matches,
 * so free text never counts as points.
 */
export function resolveOption(options: string[] | undefined, value: unknown): string | null {
  if (!options || value === undefined || value === null || value === "") return null;
  const v = String(value).trim();
  if (options.includes(v)) return v;
  if (!/^\d+(?:[.,]\d+)?$/.test(v)) return null;
  const n = parseFloat(v.replace(",", "."));
  return options.find((o) => {
    const r = optionRange(o);
    return r !== null && n >= r[0] && n <= r[1];
  }) ?? null;
}

export interface ToolHubCalcResult {
  value: string;
  label: string;
  color: string;
  text: string;
  score: number;
  maxScore: number;
  detailedText?: string;
  guideText?: string;
  fib4AgeBranch?: "young" | "middle" | "old";
  fib4Tier?: "low" | "indeterminate" | "high";
  cgrMode?: "fastende" | "postprandial";
  cgrTier?: "low" | "mid" | "high";
  wellsDvtTier?: "low" | "mid" | "high";
  wellsPeTier?: "low" | "high";
  homaIrTier?: "optimal" | "normal" | "early" | "significant";
  psaTier?: "normal" | "elevated" | "markedly-elevated";
  chadsvascTier?: "low" | "low-mid" | "mod-high";
  ipssTier?: "mild" | "moderate" | "severe";
}

/** Tall skrevet i et felt, med komma eller punktum. Null når det ikke er et tall. */
function typedNumber(raw: unknown): number | null {
  const v = String(raw).trim().replace(",", ".");
  return /^-?\d+(?:\.\d+)?$/.test(v) ? Number(v) : null;
}

const HINTS: Record<string, string> = {
  "bmi:height": " Skriv høyden i centimeter.",
  "anemia-assessment:hb": " Er svaret i g/L, del på 10."
};

/** Feilmelding for et tall utenfor feltets grenser, ellers null. Tomme felt gir ingen feil. */
export function calcInputError(calc: Calculator | null | undefined, inputs: Record<string, string | number>): string | null {
  if (!calc) return null;
  for (const field of calc.fields) {
    if (field.min === undefined || field.max === undefined) continue;
    const raw = inputs[field.id];
    if (raw === undefined || raw === null || raw === "") continue;
    const n = typedNumber(raw);
    if (n === null || n < field.min || n > field.max) {
      const name = field.label.replace(/\s*\(.*\)$/, "");
      const nb = (x: number) => String(x).replace(".", ",");
      return `${name} må være mellom ${nb(field.min)} og ${nb(field.max)}.${HINTS[`${calc.id}:${field.id}`] ?? ""}`;
    }
  }
  return null;
}

/** Ubesvarte felt som vises og må fylles ut. */
export function missingFields(calc: Calculator, inputs: Record<string, string | number>): Calculator["fields"] {
  return visibleFields(calc, inputs).filter((f) => !f.label.includes("(valgfritt)") && (inputs[f.id] === undefined || inputs[f.id] === ""));
}

/** Feltene som gjelder for valget i skjemaets første felt. */
export function visibleFields(calc: Calculator, inputs: Record<string, string | number>): Calculator["fields"] {
  return calc.fields.filter((f) => !f.showFor || f.showFor.includes(String(inputs[calc.fields[0].id] ?? "")));
}

export const isYesNoField = (f: Calculator["fields"][number]) => f.options?.length === 2 && f.options[0] === "Nei" && f.options[1] === "Ja";

export function calculateToolHubCalcResult(
  activeCalc: Calculator | null | undefined,
  calcInputs: Record<string, string | number>,
  manualScore?: number | null
): ToolHubCalcResult | null {
  if (!activeCalc) return null;
  if (manualScore == null && calcInputError(activeCalc, calcInputs)) return null;

  if (activeCalc.id === "bmi") {
    const heightCm = typedNumber(calcInputs["height"]) ?? 0;
    const h = heightCm / 100;
    const w = typedNumber(calcInputs["weight"]) ?? 0;
    if (!h || !w || h <= 0) return null;
    const bmi = w / (h * h);
    const t = activeCalc.thresholds.find((th) => bmi <= th.max);
    const detailedText = `BMI: ${bmi.toFixed(1)} (${t?.label ?? "Ukjent"})\nHøyde: ${heightCm} cm\nVekt: ${w} kg`;
    return {
      value: bmi.toFixed(1),
      label: t?.label ?? "Ukjent",
      color: t?.color ?? "#666",
      text: `BMI: ${bmi.toFixed(1)} (${t?.label ?? "Ukjent"})`,
      score: bmi,
      maxScore: 50,
      detailedText,
      guideText: undefined
    };
  }

  if (activeCalc.id === "fib4") {
    const age = Number(calcInputs["age"]);
    const ast = Number(calcInputs["ast"]);
    const alt = Number(calcInputs["alt"]);
    const platelets = Number(calcInputs["platelets"]);

    let fib4: number;
    if (manualScore != null) {
      fib4 = Math.max(0, manualScore);
    } else {
      if (!age || !ast || !alt || !platelets) return null;
      fib4 = (age * ast) / (platelets * Math.sqrt(alt));
    }

    const effectiveAge = age || 50;

    let interpretation = "";
    let nextStep = "";
    let color = "#666";
    let fib4AgeBranch: "young" | "middle" | "old";
    let fib4Tier: "low" | "indeterminate" | "high";

    if (effectiveAge <= 35) {
      fib4AgeBranch = "young";
      fib4Tier = "indeterminate";
      interpretation = "FIB-4 ikke validert for denne aldersgruppen";
      nextStep = "FIB-4 er ikke validert for alder ≤35 år og bør ikke brukes til risikostratifisering. Vurder alternativ fibrosevurdering, f.eks. elastografi (Fibroscan).";
      color = "#6b7280";
    } else if (effectiveAge < 65) {
      fib4AgeBranch = "middle";
      if (fib4 < 1.3) {
        fib4Tier = "low";
        interpretation = "Avansert fibrose lite sannsynlig";
        nextStep = "Lav risiko for avansert fibrose. Rutinemessig oppfølging.";
        color = "#4caf50";
      } else if (fib4 <= 2.67) {
        fib4Tier = "indeterminate";
        interpretation = "Ubestemt – videre utredning anbefales";
        nextStep = "Vurder videre utredning, f.eks. elastografi (Fibroscan) eller henvisning til spesialist.";
        color = "#ff9800";
      } else {
        fib4Tier = "high";
        interpretation = "Avansert fibrose sannsynlig";
        nextStep = "Høy sannsynlighet for avansert fibrose. Henvisning til spesialist/hepatolog anbefales.";
        color = "#f44336";
      }
    } else {
      fib4AgeBranch = "old";
      if (fib4 < 2.0) {
        fib4Tier = "low";
        interpretation = "Avansert fibrose lite sannsynlig";
        nextStep = "Lav risiko for avansert fibrose (aldersjusterte grenser). Rutinemessig oppfølging.";
        color = "#4caf50";
      } else if (fib4 <= 2.67) {
        fib4Tier = "indeterminate";
        interpretation = "Ubestemt – videre utredning anbefales";
        nextStep = "Vurder videre utredning, f.eks. elastografi (Fibroscan) eller henvisning til spesialist.";
        color = "#ff9800";
      } else {
        fib4Tier = "high";
        interpretation = "Avansert fibrose sannsynlig";
        nextStep = "Høy sannsynlighet for avansert fibrose. Henvisning til spesialist/hepatolog anbefales.";
        color = "#f44336";
      }
    }

    const detailedText = manualScore != null
      ? `FIB-4 (manuelt satt): ${fib4.toFixed(2)}${age ? `\nAlder: ${age} år` : ""}\n\n${interpretation}\n\nNeste steg: ${nextStep}`
      : `FIB-4: ${fib4.toFixed(2)}\nAlder: ${age} år\nAST: ${ast} U/L\nALT: ${alt} U/L\nTrombocytter: ${platelets} × 10⁹/L\n\n${interpretation}\n\nNeste steg: ${nextStep}`;

    return {
      value: fib4.toFixed(2),
      label: interpretation,
      color,
      text: `FIB-4: ${fib4.toFixed(2)} (${interpretation}) – Neste steg: ${nextStep}`,
      score: fib4,
      maxScore: 10,
      detailedText,
      guideText: `${nextStep}\n\nKilder: Sterling et al. 2006 (Ishak fibrosestadium); McPherson et al. 2017 (METAVIR F3–F4).`,
      fib4AgeBranch,
      fib4Tier
    };
  }

  if (activeCalc.id === "homa-ir") {
    const glucose = Number(calcInputs["glucose"]);
    const insulinRaw = Number(calcInputs["insulin"]);
    const insulinUnit = calcInputs["insulinUnit"] === "miu" ? "miu" : "pmol";

    const PMOL_PER_MIU = 6.945;
    const insulinMiuPerL = insulinUnit === "miu" ? insulinRaw : insulinRaw / PMOL_PER_MIU;

    let homaIr: number;
    if (manualScore != null) {
      homaIr = Math.max(0, manualScore);
    } else {
      if (!glucose || !insulinRaw) return null;
      homaIr = (glucose * insulinMiuPerL) / 22.5;
    }

    let interpretation = "";
    let nextStep = "";
    let color = "#666";
    let homaIrTier: "optimal" | "normal" | "early" | "significant";

    if (homaIr < 1.0) {
      homaIrTier = "optimal";
      interpretation = "Optimal insulinfølsomhet";
      nextStep = "Insulinresistens lite sannsynlig ut fra denne målingen alene.";
      color = "#4caf50";
    } else if (homaIr < 2.0) {
      homaIrTier = "normal";
      interpretation = "Normal insulinfølsomhet";
      nextStep = "Ingen ytterligere tiltak nødvendig ut fra HOMA-IR alene.";
      color = "#8bc34a";
    } else if (homaIr < 3.0) {
      homaIrTier = "early";
      interpretation = "Tidlig insulinresistens";
      nextStep = "Vurder livsstilstiltak (kosthold, fysisk aktivitet, vektreduksjon) og oppfølging av øvrige metabolske risikofaktorer.";
      color = "#ff9800";
    } else {
      homaIrTier = "significant";
      interpretation = "Betydelig insulinresistens";
      nextStep = "Styrker mistanke om insulinresistens. Vurder utredning for metabolsk syndrom/prediabetes, og henvisning ved behov.";
      color = "#f44336";
    }

    const guideText = `${nextStep}\n\nMerk: Det finnes ingen universell grenseverdi for HOMA-IR – cut-off avhenger av populasjon og analysemetode brukt av laboratoriet. Skal alltid tolkes sammen med det kliniske bildet.`;
    const insulinUnitLabel = insulinUnit === "miu" ? "mIU/L" : "pmol/L";
    const detailedText = manualScore != null
      ? `HOMA-IR (manuelt satt): ${homaIr.toFixed(2)}\n\n${interpretation}\n\nNeste steg: ${nextStep}`
      : `HOMA-IR: ${homaIr.toFixed(2)}\nFastende glukose: ${glucose} mmol/L\nFastende insulin: ${insulinRaw} ${insulinUnitLabel} (${insulinMiuPerL.toFixed(1)} mIU/L)\n\n${interpretation}\n\nNeste steg: ${nextStep}`;

    return {
      value: homaIr.toFixed(2),
      label: interpretation,
      color,
      text: `HOMA-IR: ${homaIr.toFixed(2)} (${interpretation}) – Neste steg: ${nextStep}`,
      score: homaIr,
      maxScore: 6,
      detailedText,
      guideText,
      homaIrTier
    };
  }

  if (activeCalc.id === "cpeptide-glucose") {
    const state = calcInputs["state"] === "Postprandial" ? "Postprandial" : "Fastende";
    const cpeptidePmol = Number(calcInputs["cpeptide"]);
    const glucoseMmol = Number(calcInputs["glucose"]);

    const CPEPTIDE_PMOL_PER_NGML = 331;
    const MGDL_PER_MMOL_GLUCOSE = 18.0156;
    const glucoseMgDl = glucoseMmol * MGDL_PER_MMOL_GLUCOSE;
    const isPostprandial = state === "Postprandial";

    let ratio: number;
    let interpretation = "";
    let nextStep = "";
    let color = "#666";
    let cgrTier: "low" | "mid" | "high";

    if (manualScore != null) {
      ratio = Math.max(0, manualScore);
    } else {
      if (!cpeptidePmol || !glucoseMmol) return null;
      if (isPostprandial) {
        const cpeptideNgMl = cpeptidePmol / CPEPTIDE_PMOL_PER_NGML;
        ratio = (cpeptideNgMl / glucoseMgDl) * 100;
      } else {
        ratio = cpeptidePmol / glucoseMgDl;
      }
    }

    if (isPostprandial) {
      if (ratio < 2) {
        cgrTier = "low";
        interpretation = "Tap av betacellefunksjon";
        nextStep = "Insulinbehandling er nødvendig.";
        color = "#f44336";
      } else {
        cgrTier = "high";
        interpretation = "Bevart betacellefunksjon";
        nextStep = "Insulinbehandling er vanligvis ikke nødvendig.";
        color = "#4caf50";
      }
    } else {
      if (ratio < 2) {
        cgrTier = "low";
        interpretation = "Insulinsekresjonssvikt";
        nextStep = "Insulinbehandling er nødvendig.";
        color = "#f44336";
      } else if (ratio <= 5) {
        cgrTier = "mid";
        interpretation = "Nedsatt endogen insulinsekresjon";
        nextStep = "Basalinsulin pluss andre antidiabetika kan være aktuelt.";
        color = "#ff9800";
      } else {
        cgrTier = "high";
        interpretation = "Bevart endogen insulinsekresjon";
        nextStep = "Insulinbehandling er vanligvis ikke nødvendig.";
        color = "#4caf50";
      }
    }

    const guideText = `${nextStep}\n\nInsulinmangel/tap av betacellefunksjon støtter type 1-diabetes, mens bevart sekresjon er mer forenlig med type 2-diabetes. Insulinsvikt kan likevel utvikle seg ved langvarig/alvorlig type 2-diabetes pga. progredierende betacellesvikt.\n\nIkke anbefalt ved kronisk nyresykdom (eGFR <60 mL/min/1,73m²) – C-peptid elimineres renalt, og nedsatt nyrefunksjon kan gi falskt forhøyede verdier.\n\nBruk alltid sammen med klinisk skjønn og bredere klinisk kontekst.\n\nKilder: Saisho Y. Int J Mol Sci. 2016;17(5) (postprandial formel); Fritsche A. Exp Clin Endocrinol Diabetes. 2023;131(9):500-503 (fastende formel).`;
    const detailedText = manualScore != null
      ? `C-peptid/glukose-ratio (manuelt satt): ${ratio.toFixed(2)}\nTilstand: ${state}\n\n${interpretation}\n\nNeste steg: ${nextStep}`
      : `C-peptid/glukose-ratio: ${ratio.toFixed(2)}\nTilstand: ${state}\nC-peptid: ${cpeptidePmol} pmol/L\nGlukose: ${glucoseMmol} mmol/L\n\n${interpretation}\n\nNeste steg: ${nextStep}`;

    return {
      value: ratio.toFixed(2),
      label: interpretation,
      color,
      text: `C-peptid/glukose-ratio: ${ratio.toFixed(2)} (${interpretation}) – Neste steg: ${nextStep}`,
      score: ratio,
      maxScore: 10,
      detailedText,
      guideText,
      cgrMode: isPostprandial ? "postprandial" : "fastende",
      cgrTier
    };
  }

  if (activeCalc.id === "doak-dosing") {
    const preparat = String(calcInputs["doak-type"] ?? "");
    const kortnavn = preparat.split(" ")[0].toLowerCase();
    const [alder, vekt, kreatinin] = ["age", "weight", "creatinine"].map((id) => typedNumber(calcInputs[id]));
    const kjonn = calcInputs["sex"];
    if (alder === null || vekt === null || kreatinin === null || (kjonn !== "Mann" && kjonn !== "Kvinne")) return null;
    const crclTall = cockcroftGault(alder, vekt, kjonn, kreatinin);
    const jaNei = (v: boolean) => (v ? "Ja" : "Nei");
    const svar = doakDosering({
      preparat,
      crcl: crclTall,
      alder80: jaNei(alder >= 80),
      vekt60: jaNei(vekt <= 60),
      kreatinin133: jaNei(kreatinin >= 133),
      verapamil: calcInputs["verapamil"],
      interaksjon: calcInputs[`int-${kortnavn}`]
    });
    if (!svar) return null;
    const crcl = String(crclTall).replace(".", ",");
    const grunnlag = svar.grunner.filter((g) => !g.startsWith("CrCl"));
    const grunn = grunnlag.length ? ` Grunnlag: ${grunnlag.join(", ")}.` : "";
    return {
      value: svar.dose,
      label: `CrCl ${crcl} ml/min, atrieflimmer`,
      color: svar.nivaa === "ikke" ? "#f44336" : svar.nivaa === "redusert" ? "#ff9800" : "var(--primary)",
      text: `${preparat}, atrieflimmer: ${svar.dose}. CrCl ${crcl} ml/min (Cockcroft-Gault).${grunn}`,
      score: 0,
      maxScore: 1,
      detailedText: `DOAK-dosering\nPreparat: ${preparat}\nCrCl: ${crcl} ml/min\n\nAnbefalt dosering:\n${svar.dose}`,
      guideText: `${svar.dose}${grunn ? `\n${grunn.trim()}` : ""}\n\n${svar.merknader.map((m) => `• ${m}`).join("\n")}\n\nKilde: preparatomtalen (EMA). Gjelder bare atrieflimmer hos voksne.`
    };
  }

  if (activeCalc.id === "psa-age-adjusted") {
    const ageField = activeCalc.fields.find((f) => f.id === "age");
    const ageGroup = resolveOption(ageField?.options, calcInputs["age"]) ?? "";
    const psaValue = Number(calcInputs["psa-value"]);
    const using5ARI = calcInputs["five-alpha-reductase"] === "Ja";

    // Medisinen halverer PSA, så spørsmålet må være besvart før verdien tolkes.
    if (!ageGroup || !psaValue || !["Ja", "Nei"].includes(String(calcInputs["five-alpha-reductase"]))) return null;

    const adjustedPSA = using5ARI ? psaValue * 2 : psaValue;

    const referenceRanges: Record<string, number> = {
      "40-49": 2.5,
      "50-59": 3.5,
      "60-69": 4.5,
      "70-79": 6.5,
      "≥80": 6.5
    };

    const upperLimit = referenceRanges[ageGroup] || 4.0;
    const isElevated = adjustedPSA > upperLimit;

    let interpretation = "";
    let color = "#4caf50";
    let psaTier: "normal" | "elevated" | "markedly-elevated" = "normal";

    if (isElevated) {
      interpretation = `Forhøyet PSA for alder (referanse: <${upperLimit} µg/L)`;
      color = "#ff9800";
      psaTier = "elevated";
      if (adjustedPSA > upperLimit * 2) {
        interpretation = `Betydelig forhøyet PSA for alder (referanse: <${upperLimit} µg/L)`;
        color = "#f44336";
        psaTier = "markedly-elevated";
      }
    } else {
      interpretation = `Innenfor referanse for alder (referanse: <${upperLimit} µg/L)`;
    }

    let detailedText = "Aldersjustert PSA\n";
    detailedText += `Alder: ${ageGroup} år\n`;
    detailedText += `Målt PSA: ${psaValue.toFixed(1)} µg/L\n`;
    if (using5ARI) {
      detailedText += "⚠️ Bruker 5-alfa-reduktasehemmer\n";
      detailedText += `Justert PSA: ${adjustedPSA.toFixed(1)} µg/L (målt × 2)\n`;
    }
    detailedText += `Referanseverdi: <${upperLimit} µg/L\n\n`;
    detailedText += interpretation;

    const guideText = "Aldersjusterte referanseverdier (µg/L):\n• 40-49 år: <2,5\n• 50-59 år: <3,5\n• 60-69 år: <4,5\n• 70-79 år: <6,5\n• ≥80 år: <6,5\n\n⚠️ OBS: Ved bruk av 5-alfa-reduktasehemmer\n(finasterid/dutasterid) skal målt PSA-verdi\ndobles for korrekt tolkning.";

    return {
      value: using5ARI ? `${adjustedPSA.toFixed(1)} µg/L (justert)` : `${psaValue.toFixed(1)} µg/L`,
      label: interpretation,
      color,
      text: `PSA ${using5ARI ? `${adjustedPSA.toFixed(1)} (justert)` : psaValue.toFixed(1)} µg/L - ${interpretation}`,
      score: adjustedPSA,
      maxScore: upperLimit * 2,
      detailedText,
      guideText,
      psaTier
    };
  }

  if (activeCalc.id === "anemia-assessment") {
    const gender = calcInputs["gender"];
    const hb = Number(calcInputs["hb"]);
    const mcv = Number(calcInputs["mcv"]);
    const ferritin = Number(calcInputs["ferritin"]);
    const crp = Number(calcInputs["crp"]);
    const b12 = Number(calcInputs["b12"]);
    const folate = Number(calcInputs["folate"]);

    if ((gender !== "Mann" && gender !== "Kvinne") || !hb || !mcv) return null;

    const hbThreshold = gender === "Mann" ? 13.4 : 11.7;
    const hasAnemia = hb < hbThreshold;

    let anemiaType = "";
    const recommendations: string[] = [];
    let color = "#4caf50";

    // Lav ferritin tyder på jernmangel uansett MCV, og også før Hb har falt.
    const lowFerritin = ferritin > 0 && ferritin < 30;
    const ironAdvice = [
      `✓ Ferritin ${ferritin} µg/L tyder på jernmangel`,
      "Anbefalt: Utred årsak til jernmangel (GI-blødning, malabsorpsjon, menstruasjon)"
    ];

    if (!hasAnemia) {
      anemiaType = lowFerritin ? "Ingen anemi, men lav ferritin" : "Ingen anemi";
      color = lowFerritin ? "#ff9800" : "#4caf50";
      if (lowFerritin) recommendations.push(...ironAdvice);
    } else {
      color = "#ff9800";

      if (mcv < 80) {
        anemiaType = "Mikrocytær anemi";
        recommendations.push("Differensialdiagnoser: jernmangel, thalassemi, kronisk sykdom, sideroblastisk anemi");

        if (ferritin) {
          if (lowFerritin) {
            recommendations.push(...ironAdvice);
          } else if (ferritin > 100 && crp && crp > 5) {
            recommendations.push(`Ferritin ${ferritin} µg/L med CRP ${crp} - kan være anemi ved kronisk sykdom`);
          } else {
            recommendations.push(`Ferritin ${ferritin} µg/L - vurder thalassemi eller andre årsaker`);
          }
        } else {
          recommendations.push("Anbefalt: Sjekk ferritin, CRP, jerntransferrinmetning");
        }
      } else if (mcv >= 80 && mcv <= 100) {
        anemiaType = "Normocytær anemi";
        if (lowFerritin) recommendations.push(...ironAdvice);
        recommendations.push("Differensialdiagnoser: akutt blødning, kronisk sykdom, nyresvikt, hemolytisk anemi, benmargssykdom");
        recommendations.push("Anbefalt: Retikulocytter, nyrefunksjon, hemolyseprøver (LDH, bilirubin, haptoglobin)");

        if (crp && crp > 5) {
          recommendations.push(`CRP ${crp} mg/L - vurder anemi ved kronisk sykdom/infeksjon`);
        }
      } else {
        anemiaType = "Makrocytær anemi";
        if (lowFerritin) recommendations.push(...ironAdvice, "Lav ferritin med høy MCV kan være blandet mangel");
        recommendations.push("Differensialdiagnoser: B12-mangel, folatmangel, alkohol, hypothyreose, leversykdom, medikamenter");

        if (b12 && b12 < 150) {
          recommendations.push(`✓ B12 ${b12} pmol/L tyder på B12-mangel`);
          recommendations.push("Vurder: Perniøs anemi (Anti-IF, anti-parietalcelle), malabsorpsjon, vegetar/vegansk kosthold");
        } else if (b12) {
          recommendations.push(`B12 ${b12} pmol/L - innenfor/over referanse`);
        } else {
          recommendations.push("Anbefalt: Sjekk B12");
        }

        if (folate && folate < 6) {
          recommendations.push(`✓ Folat ${folate} nmol/L tyder på folatmangel`);
          recommendations.push("Vurder: Malabsorpsjon, alkohol, kosthold, medikamenter (metotreksat, fenytoin)");
        } else if (folate) {
          recommendations.push(`Folat ${folate} nmol/L - innenfor/over referanse`);
        } else {
          recommendations.push("Anbefalt: Sjekk folat");
        }

        recommendations.push("Vurder også: TSH, leverprøver, alkoholanamnese");
      }
    }

    let detailedText = "Anemivurdering\n";
    detailedText += `Kjønn: ${gender}\n`;
    detailedText += `Hb: ${hb.toFixed(1)} g/dL (ref: ${gender === "Mann" ? "≥13.4" : "≥11.7"})\n`;
    detailedText += `MCV: ${mcv.toFixed(1)} fL (ref: 80-100)\n`;
    if (ferritin) detailedText += `Ferritin: ${ferritin} µg/L\n`;
    if (crp) detailedText += `CRP: ${crp} mg/L\n`;
    if (b12) detailedText += `B12: ${b12} pmol/L\n`;
    if (folate) detailedText += `Folat: ${folate} nmol/L\n`;
    detailedText += `\n${anemiaType}\n`;
    if (recommendations.length > 0) {
      detailedText += `\n${recommendations.join("\n")}`;
    }

    const guideText = "Anemigrenser:\n• Mann: Hb <13.4 g/dL\n• Kvinne: Hb <11.7 g/dL\n\nMCV-klassifikasjon:\n• <80 fL: Mikrocytær\n• 80-100 fL: Normocytær\n• >100 fL: Makrocytær\n\nFerritin:\n• <30 µg/L: Jernmangel\n• >100 µg/L med CRP: Akuttfase/inflammasjon\n\nB12: <150 pmol/L = mangel\nFolat: <6 nmol/L = mangel";

    return {
      value: anemiaType,
      label: `Hb ${hb.toFixed(1)} g/dL${lowFerritin ? `, ferritin ${ferritin} µg/L: jernmangel sannsynlig` : ""}`,
      color,
      text: `Hb ${hb.toFixed(1)} g/dL, MCV ${mcv.toFixed(1)} fL${lowFerritin ? `, ferritin ${ferritin} µg/L` : ""} - ${anemiaType}${lowFerritin ? ". Tyder på jernmangel" : ""}`,
      score: hb,
      maxScore: 18,
      detailedText,
      guideText
    };
  }

  if (activeCalc.thresholds && activeCalc.thresholds.length > 0) {
    let maxScore = 0;
    for (const field of activeCalc.fields) {
      if (field.type === "select" && field.options) {
        const maxOption = field.options.reduce((max, opt, idx) => {
          return Math.max(max, getFieldOptionScore(field, opt, idx));
        }, 0);
        maxScore += maxOption;
      }
    }
    // CHA₂DS₂-VA: bare én av de to aldersgruppene kan gi poeng, så høyeste skår er 8.
    if (activeCalc.id === "chadsvasc") maxScore -= 1;

    let totalScore = 0;
    let hasAllValues = true;

    if (manualScore != null) {
      totalScore = Math.min(maxScore, Math.max(0, Math.round(manualScore)));
      hasAllValues = false;
    } else {
      for (const field of activeCalc.fields) {
        const value = calcInputs[field.id];
        if (field.type === "select" && field.options) {
          const option = resolveOption(field.options, value);
          if (option === null) {
            hasAllValues = false;
            break;
          }
          // CHA₂DS₂-VA: age 65–74 and age ≥75 can not both count.
          if (activeCalc.id === "chadsvasc" && field.id === "age65" && calcInputs["age75"] === "Ja") continue;

          totalScore += getFieldOptionScore(field, option, field.options.indexOf(option));
        }
      }

      if (!hasAllValues) return null;
    }

    const t = activeCalc.thresholds.find((th) => totalScore <= th.max);

    let detailedText: string | undefined = undefined;

    if (!hasAllValues) {
      detailedText = `Symptomskår (manuelt satt): ${totalScore}/${maxScore} (${t?.label ?? "Ukjent"})`;
    } else if (activeCalc.id === "ipss") {
      const questionLabels = [
        "Ufullstendig tømming",
        "Hyppig vannlating (<2t)",
        "Avbrutt vannlating",
        "Vannlatingstrang",
        "Svak stråle",
        "Må presse for å starte",
        "Nocturi (ganger per natt)",
        "Livskvalitet (ikke del av symptomskår)"
      ];

      detailedText =
        activeCalc.fields
          .map((field, idx) => {
            const value = calcInputs[field.id];
            const match = String(value).match(/^(\d+)/);
            const score = match ? parseInt(match[1]) : 0;
            return `${idx + 1}. ${questionLabels[idx]}: ${score}`;
          })
          .join("\n") + `\n\nSymptomskår: ${totalScore}/${maxScore} (${t?.label ?? "Ukjent"})`;
    } else if (activeCalc.id === "cat") {
      const questionLabels = [
        "Hoste",
        "Slim",
        "Trykk i brystet",
        "Tungpust ved trapper",
        "Aktivitetsbegrensning",
        "Trygghet ved å gå ut",
        "Søvnkvalitet",
        "Energinivå"
      ];

      detailedText =
        activeCalc.fields
          .map((field, idx) => {
            const value = calcInputs[field.id];
            const match = String(value).match(/^(\d+)/);
            const score = match ? parseInt(match[1]) : 0;
            return `${idx + 1}. ${questionLabels[idx]}: ${score}`;
          })
          .join("\n") + `\n\nSymptomskår: ${totalScore}/${maxScore} (${t?.label ?? "Ukjent"})`;
    } else if (activeCalc.id === "nyha" || activeCalc.id === "ccs" || activeCalc.id === "mmrc") {
      const field = activeCalc.fields[0];
      const value = calcInputs[field.id];
      const description = String(value).split(" – ")[1] || String(value);

      let labelWithScore = "";
      if (activeCalc.id === "nyha") {
        labelWithScore = `NYHA ${totalScore}/${maxScore}`;
      } else if (activeCalc.id === "ccs") {
        labelWithScore = `CCS ${totalScore}/${maxScore}`;
      } else if (activeCalc.id === "mmrc") {
        labelWithScore = `mMRC ${totalScore}/${maxScore}`;
      }

      detailedText = `${labelWithScore}: ${description}`;
    }

    const cleanName = activeCalc.name
      .replace(/[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/gu, "")
      .trim();

    let copyText = "";
    if (activeCalc.id === "nyha") {
      copyText = `NYHA (hjertesvikt): ${totalScore}/${maxScore}`;
    } else if (activeCalc.id === "ccs") {
      copyText = `CCS (angina): ${totalScore}/${maxScore}`;
    } else if (activeCalc.id === "mmrc") {
      copyText = `mMRC (dyspne): ${totalScore}/${maxScore}`;
    } else {
      copyText = `${cleanName}: ${totalScore}/${maxScore} (${t?.label ?? "Ukjent"})`;
    }

    let guideText: string | undefined = undefined;
    let wellsDvtTier: "low" | "mid" | "high" | undefined = undefined;
    let wellsPeTier: "low" | "high" | undefined = undefined;
    let chadsvascTier: "low" | "low-mid" | "mod-high" | undefined = undefined;
    let ipssTier: "mild" | "moderate" | "severe" | undefined = undefined;
    if (activeCalc.id === "wells-dvt") {
      if (totalScore <= 0) {
        wellsDvtTier = "low";
        guideText = "DVT lite sannsynlig (forventet prevalens ca. 5 %).\n• Gå videre med D-dimer.\n  – Negativ D-dimer (moderat/høy sensitivitet): DVT tilstrekkelig utelukket (posttest-sannsynlighet <1 %) – ingen videre bildediagnostikk nødvendig.\n  – Positiv D-dimer: gå videre til ultralyd.\n    · Negativ UL: DVT utelukket.\n    · Positiv UL: vurder antikoagulasjon.";
      } else if (totalScore <= 2) {
        wellsDvtTier = "mid";
        guideText = "Moderat risiko for DVT (pretest-sannsynlighet ca. 17 %).\n• Gå videre med høysensitiv D-dimer (moderat-sensitive tester er ikke tilstrekkelige).\n  – Negativ høysensitiv D-dimer: DVT tilstrekkelig utelukket (posttest-sannsynlighet <1 %).\n  – Positiv D-dimer: gå videre til ultralyd.\n    · Negativ UL: DVT utelukket.\n    · Positiv UL: vurder antikoagulasjon.";
      } else {
        wellsDvtTier = "high";
        guideText = "DVT sannsynlig (pretest-sannsynlighet ca. 17–53 %).\n• Gå direkte til ultralyd.\n  – Positiv UL: behandle DVT.\n  – Negativ UL: D-dimer kan brukes til ytterligere risikostratifisering.\n    · Negativ D-dimer: DVT tilstrekkelig utelukket – vurder utskrivelse.\n    · Positiv D-dimer: fortsatt mistanke om DVT – ny ultralyd bør gjøres innen 1 uke.";
      }
    } else if (activeCalc.id === "wells-pe") {
      if (totalScore <= 4) {
        wellsPeTier = "low";
        guideText = "LE lite sannsynlig.\nTa D-dimer (aldersjustert hos pasienter over 50 år). Negativ: lungeemboli tilstrekkelig utelukket. Positiv: gå videre til CT-angiografi av lungearteriene.";
      } else {
        wellsPeTier = "high";
        guideText = "LE sannsynlig.\nGå direkte til CT-angiografi av lungearteriene, uten D-dimer først. Pasienten legges inn på sykehus.";
      }
    } else if (activeCalc.id === "chadsvasc") {
      if (totalScore <= 0) {
        chadsvascTier = "low";
        guideText = "Lav risiko – antikoagulasjon vanligvis ikke indisert.";
      } else if (totalScore === 1) {
        chadsvascTier = "low-mid";
        guideText = "Lav-moderat risiko – vurder antikoagulasjon (individuell vurdering).";
      } else {
        chadsvascTier = "mod-high";
        guideText = "Moderat-høy risiko – antikoagulasjon anbefales, balansert mot blødningsrisiko (f.eks. HAS-BLED).";
      }
    } else if (activeCalc.id === "doac-score") {
      guideText = `DOAC-score: ${totalScore} poeng.\n\nDet finnes ingen validert grenseverdi eller offisiell risikokategori for DOAC-scoren – den er en kontinuerlig skala der hvert ekstra poeng er assosiert med økt relativ blødningsrisiko (~48,7 % økning per poeng i utviklingsstudien). Skåren er ment å utfylle HAS-BLED, ikke erstatte den, og skal brukes til delt beslutningstaking sammen med pasienten – ikke som eneste grunnlag for å avstå fra eller redusere antikoagulasjonsbehandling.`;
    } else if (activeCalc.id === "hasbled") {
      if (totalScore <= 2) {
        guideText = `${totalScore === 0 ? "Lav" : "Moderat"} blødningsrisiko.\nVelg antikoagulasjonsbehandling basert på CHA₂DS₂-VA og nasjonale retningslinjer. Korriger modifiserbare risikofaktorer.`;
      } else {
        guideText = "Høy blødningsrisiko.\nVed HAS-BLED ≥3 anbefaler ESC:\n• Ikke seponer eller unnlat antikoagulasjon alene på bakgrunn av høy HAS-BLED-skår — hvis CHA₂DS₂-VA tilsier indikasjon, skal pasienten som regel likevel antikoaguleres. Høy blødningsrisiko er sjelden en kontraindikasjon i seg selv.\n• Tettere klinisk oppfølging — hyppigere kontroller (f.eks. etter 4 uker, så hver 3.–6. måned i stedet for årlig).\n• Korriger modifiserbare faktorer aktivt: behandle hypertensjon til mål, seponer NSAIDs/platehemmere som ikke er strengt indisert, reduser alkoholforbruk, stabiliser INR (evt. bytt fra warfarin til DOAK – DOAK har generelt lavere blødningsrisiko, spesielt intrakranial blødning).\n• Vurder DOAK fremfor vitamin K-antagonist ved høy blødningsrisiko, siden dette i seg selv reduserer risiko uten å redusere effekten mot slag.\n• Vurder dosejustering av DOAK der det er indisert (nyrefunksjon, alder, vekt – offisielle dosereduksjonskriterier), ikke egenhendig underdosering.";
      }
    } else if (activeCalc.id === "ipss") {
      if (totalScore <= 7) {
        ipssTier = "mild";
        guideText = "0–7 poeng – Milde symptomer.\nAktiv observasjon er som regel tilstrekkelig. Informer om livsstilstiltak (væskeinntak, koffein/alkohol, blæretrening).";
      } else if (totalScore <= 19) {
        ipssTier = "moderate";
        guideText = "8–19 poeng – Moderate symptomer.\nVurder medikamentell behandling (f.eks. alfablokker eller 5-alfa-reduktasehemmer) i tillegg til livsstilstiltak. Suppler med rektal eksplorasjon, uroflowmetri og PSA ved behov.";
      } else {
        ipssTier = "severe";
        guideText = "20–35 poeng – Alvorlige symptomer.\nMedikamentell behandling bør vurderes aktivt, og henvisning til urolog for videre utredning og eventuell kirurgisk behandling bør overveies – spesielt ved sterk symptombyrde eller mistanke om komplikasjoner (f.eks. urinretensjon).\nSkåren erstatter ikke annen relevant utredning som rektal eksplorasjon, uroflowmetri og PSA.";
      }
    }

    return {
      value: totalScore.toString(),
      label: t?.label ?? "Ukjent",
      color: t?.color ?? "#666",
      text: copyText,
      score: totalScore,
      maxScore,
      detailedText,
      guideText,
      wellsDvtTier,
      wellsPeTier,
      chadsvascTier,
      ipssTier
    };
  }

  return null;
}
