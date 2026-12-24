import scoringToolsData from "../../data/scoring-tools.json";
import calculatorsData from "../../data/calculators.json";
import calculatorsNewData from "../../data/calculators-new.json";
import { specialCalcIdToTab, specialCalcTabTitle } from "./specialCalculators";

export interface ToolOption {
  label: string;
  score: number;
}

export interface ToolQuestion {
  id: string;
  text: string;
  options: ToolOption[];
  part?: string;
}

export interface ToolThreshold {
  minScore: number;
  label: string;
  color?: string;
}

export interface PdfOption {
  label: string;
  url: string;
  patientFacing?: boolean;
}

export interface ToolAdviceTable {
  headers: string[];
  rows: string[][];
}

export interface ToolAdviceLink {
  label: string;
  url?: string;
  calcId?: string;
}

export interface ToolAdviceGroup {
  title?: string;
  items: string[];
  table?: ToolAdviceTable;
  links?: ToolAdviceLink[];
  tier?: string;
}

export interface ScoringTool {
  id: string;
  name: string;
  description: string;
  questions: ToolQuestion[];
  thresholds: ToolThreshold[];
  pdfUrl?: string;
  patientPdfUrl?: string;
  pdfOptions?: PdfOption[];
  advice?: ToolAdviceGroup[];
  nextStepPlaceholder?: string;
  indication?: string;
  aboutTest?: string;
}

export interface CalcField {
  id: string;
  label: string;
  type: "number" | "select";
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  scores?: number[];
  part?: string;
  /** Vis feltet bare når skjemaets første felt har en av disse verdiene. */
  showFor?: string[];
}

export interface CalcThreshold {
  max: number;
  label: string;
  color: string;
}

export interface Calculator {
  id: string;
  name: string;
  description: string;
  fields: CalcField[];
  thresholds: CalcThreshold[];
  layout?: "horizontal" | "vertical-select";
  pdfUrl?: string;
  patientPdfUrl?: string;
  nextStepPlaceholder?: string;
  indication?: string;
  aboutTest?: string;
  aboutTestExtra?: string;
}

export type ToolAliasType = "score" | "calc";

export interface ToolAlias {
  id: string;
  type: ToolAliasType;
}

export const scoringToolRegistry = scoringToolsData as ScoringTool[];

export const calculatorRegistry = (() => {
  const merged = [...(calculatorsData as Calculator[]), ...(calculatorsNewData as Calculator[])];
  const byId = new Map<string, Calculator>();

  merged.forEach((calculator) => {
    if (!byId.has(calculator.id)) {
      byId.set(calculator.id, calculator);
    }
  });

  return [...byId.values()];
})();

const toolAliases: Record<string, ToolAlias> = {
  madrs: { id: "madrs", type: "score" },
  "gad-7": { id: "gad-7", type: "score" },
  gad7: { id: "gad-7", type: "score" },
  asrs: { id: "asrs", type: "score" },
  "asrs-v1.1": { id: "asrs", type: "score" },
  audit: { id: "audit", type: "score" },
  "eular-ra-2010": { id: "eular-ra-2010", type: "score" },
  "eular-pmr-2012": { id: "eular-pmr-2012", type: "score" },
  bmi: { id: "bmi", type: "calc" },
  ccs: { id: "ccs", type: "calc" },
  "ccs-angina": { id: "ccs", type: "calc" },
  nyha: { id: "nyha", type: "calc" },
  chadsvasc: { id: "chadsvasc", type: "calc" },
  "cha2ds2-vasc": { id: "chadsvasc", type: "calc" },
  hasbled: { id: "hasbled", type: "calc" },
  mmrc: { id: "mmrc", type: "calc" },
  "cat-copd": { id: "cat", type: "calc" },
  cat: { id: "cat", type: "calc" },
  crb65: { id: "crb65", type: "calc" },
  act: { id: "act", type: "calc" },
  "act-asthma": { id: "act", type: "calc" },
  "act-voksne": { id: "act", type: "calc" },
  "act-barn": { id: "act-child", type: "calc" },
  "act-child": { id: "act-child", type: "calc" },
  fib4: { id: "fib4", type: "calc" },
  "fib-4": { id: "fib4", type: "calc" },
  ipss: { id: "ipss", type: "calc" },
  "wells-dvt": { id: "wells-dvt", type: "calc" },
  "wells-pe": { id: "wells-pe", type: "calc" },
  "doak-dosing": { id: "doak-dosing", type: "calc" },
  "doac-score": { id: "doac-score", type: "calc" },
  "psa-age-adjusted": { id: "psa-age-adjusted", type: "calc" },
  "anemia-assessment": { id: "anemia-assessment", type: "calc" },
  alvarado: { id: "alvarado", type: "score" },
  "homa-ir": { id: "homa-ir", type: "calc" },
  "cpeptide-glucose": { id: "cpeptide-glucose", type: "calc" },
  "ciwa-ar": { id: "ciwa-ar", type: "score" },
  "ciwa-b": { id: "ciwa-b", type: "score" },
  cage: { id: "cage", type: "score" },
  "date-calculator": { id: "date-calculator", type: "calc" },
  "medication-calculator": { id: "medication-calculator", type: "calc" },
  "pregnancy-calculator": { id: "pregnancy-calculator", type: "calc" }
};

const scoringToolIds = new Set(scoringToolRegistry.map((tool) => tool.id));
const calculatorIds = new Set(calculatorRegistry.map((calculator) => calculator.id));
const specialCalcIds = new Set(Object.keys(specialCalcIdToTab));

export function resolveToolSlug(toolSlug?: string | null): ToolAlias | null {
  if (!toolSlug) {
    return null;
  }

  return toolAliases[toolSlug.toLowerCase()] ?? null;
}

export function toolAliasExists(toolAlias: ToolAlias): boolean {
  return toolAlias.type === "score"
    ? scoringToolIds.has(toolAlias.id)
    : calculatorIds.has(toolAlias.id) || specialCalcIds.has(toolAlias.id);
}
/** Display name for a tool alias, or null when it does not exist. */
export function toolName(alias: ToolAlias): string | null {
  if (alias.type === "score") return scoringToolRegistry.find((t) => t.id === alias.id)?.name ?? null;
  const special = specialCalcIdToTab[alias.id];
  if (special) return specialCalcTabTitle[special];
  return calculatorRegistry.find((c) => c.id === alias.id)?.name ?? null;
}

/** One link per existing tool (the first slug that points to it), sorted by name. */
export function listToolLinks(): { slug: string; name: string; type: ToolAliasType }[] {
  const seen = new Set<string>();
  const out: { slug: string; name: string; type: ToolAliasType }[] = [];
  for (const [slug, alias] of Object.entries(toolAliases)) {
    const key = `${alias.type}:${alias.id}`;
    if (seen.has(key) || !toolAliasExists(alias)) continue;
    const name = toolName(alias);
    const plain = name?.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, "").toLowerCase();
    if (!name || seen.has(`name:${plain}`)) continue;
    seen.add(key);
    seen.add(`name:${plain}`);
    out.push({ slug, name, type: alias.type });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "nb"));
}
