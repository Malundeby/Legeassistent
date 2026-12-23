
"use client";

import { GO_START_EVENT } from "./SiteHeader";
import { useMemo, useState, useEffect, useRef, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import ComboBox from "./ComboBox";
import dynamic from "next/dynamic";
import LinkBoard from "./LinkBoard";

// Tabs other than Lenker load their code when first opened, so the start page
// downloads less (Takstkartotek alone carries about 80 kB of tariff data).
const tabLoading = () => <p className="tab-loading">Laster …</p>;
const DatePickerField = dynamic(() => import("./DatePickerField"), {
  loading: () => <span className="date-picker-loading" aria-hidden />
});
const HealthWidgets = dynamic(() => import("./HealthWidgets"), { loading: tabLoading });
const NewsPage = dynamic(() => import("./NewsPage"), { loading: tabLoading });
const DiagnosisPage = dynamic(() => import("./DiagnosisPage"), { loading: tabLoading });
const Telefonrad = dynamic(() => import("./Telefonrad"), { loading: tabLoading });
const Kasuistikker = dynamic(() => import("./Kasuistikker"), { loading: tabLoading });
const Frasekatalog = dynamic(() => import("./fraser/Frasekatalog"), { loading: tabLoading });
const BildeMottak = dynamic(() => import("./bilder/BildeMottak"), { loading: tabLoading, ssr: false });
const Takstkartotek = dynamic(() => import("./Takstkartotek"), { loading: tabLoading });
const PdfHoverPreview = dynamic(() => import("./PdfHoverPreview"), { ssr: false });
import {
  formatNorwegianDate,
  isoWeekNumber
} from "@/app/utils/dateCalculator";
import {
  type CalcThreshold,
  type Calculator,
  calculatorRegistry,
  type PdfOption,
  scoringToolRegistry,
  type ToolThreshold
} from "@/app/utils/toolRegistry";
import {
  buildDateCalcOffset,
  buildMedJournalMessage,
  buildMedPatientMessage,
  buildPregnancyReferralText,
  calculateAvgUsageResult,
  calculateDateCalcResult,
  calculateDateCalcSeries,
  calculateMedDurationResult,
  calculatePregnancyBmi,
  calculatePregnancyResult,
  getTodayIso,
  parseCalendarInlineOffset,
  type DateCalcDirection
} from "@/app/utils/toolHubCalendar";
import {
  getSpecialCalcTab,
  specialCalcTabTitle,
  type SpecialCalcTab
} from "@/app/utils/specialCalculators";
import { calcInputError, calculateToolHubCalcResult, getFieldOptionScore } from "@/app/utils/toolHubCalcEngine";
import { getScoreToolTier } from "@/app/utils/toolHubScoreEngine";
import { defaultLinkBoxes } from "@/app/utils/toolHubLinks";
import { getSectionContent, groupByCategory } from "@/app/utils/contentItems";
import { duplicateTools } from "@/app/utils/contentCleanup";
import { trackOpen } from "@/app/utils/trackEvent";
import { TELEFONRAD } from "@/app/utils/telefonrad";
import { skjemaHref } from "@/app/utils/pdfSkjema";
import { useProfile } from "./useProfile";
import { KASUISTIKKER, KASUISTIKK_SECTIONS } from "@/app/utils/kasuistikker";

type TabKey = "tools" | "guides" | "diagnoses" | "news" | "widgets" | "resources" | "patientinfo" | "overviews" | "takster" | "helsesekretaer" | "kasuistikker" | "fraser" | "bilder";

const tabs: Record<TabKey, string> = {
  tools: "Kalkulatorer",
  guides: "Lenker",
  diagnoses: "Diagnoser",
  news: "Nyheter",
  widgets: "Helsetall",
  resources: "Verktøy",
  patientinfo: "Pasient\u00ADinformasjon",
  overviews: "Oversikter",
  takster: "Takster",
  helsesekretaer: "Helse\u00ADsekretær",
  kasuistikker: "Kasu\u00ADistikker",
  fraser: "Fraser",
  bilder: "Bilder"
};
/** Tab names in the address (/?fane=widgets), so a reload or a shared link opens the same tab. */
const tabSlugs: Record<TabKey, string> = {
  guides: "lenker",
  diagnoses: "diagnoser",
  news: "nyheter",
  widgets: "helsetall",
  tools: "kalkulatorer",
  resources: "verktoy",
  patientinfo: "pasientinformasjon",
  overviews: "oversikter",
  takster: "takster",
  helsesekretaer: "helsesekretaer",
  kasuistikker: "kasuistikker",
  fraser: "fraser",
  bilder: "bilder"
};

const tabOrder: TabKey[] = ["guides", "diagnoses", "news", "widgets", "tools", "resources", "patientinfo", "overviews", "takster", "helsesekretaer", "kasuistikker", "fraser", "bilder"];

/** Fanene som alltid vises. Resten ligger bak «Mer», så menyen får plass på én linje. */
const mainTabs: TabKey[] = ["guides", "diagnoses", "tools", "resources", "patientinfo", "takster", "fraser"];
const moreTabs: TabKey[] = tabOrder.filter((t) => !mainTabs.includes(t));

/** Kalkulatorer uten kopier av samme verktøy. */
const shownCalcs = calculatorRegistry.filter((c) => !duplicateTools[c.id]);

interface ResourceCardVariant {
  label: string;
  url: string;
}

interface ResourceCard {
  id?: string;
  title: string;
  description: string;
  url: string;
  variants?: ResourceCardVariant[];
}

interface ResourceCategory {
  title: string;
  items: ResourceCard[];
}

interface ResourceSubcategory {
  title: string;
  items: ResourceCard[];
}

interface ResourcePdfGridItem {
  key: string;
  title: string;
  subcategory: string;
  resource: ResourceCard;
}

interface SearchEntry {
  id: string;
  tabKey: TabKey;
  title: string;
  description?: string;
  tags: string[];
  action: () => void;
}

interface PreviewPosition {
  left: number;
  top: number;
}

const fib4TierStyles: Record<"low" | "indeterminate" | "high", { border: string; bg: string }> = {
  low: { border: "#4caf50", bg: "#eafaf0" },
  indeterminate: { border: "#ff9800", bg: "#fff4e5" },
  high: { border: "#f44336", bg: "#fdecea" }
};

const fib4BranchAccent = { border: "var(--primary)", bg: "var(--primary-bg)" };
const fib4Neutral = { border: "var(--border-soft)", bg: "var(--surface-3)" };

function Fib4FlowchartBox({
  active,
  accent,
  children
}: {
  active: boolean;
  accent: { border: string; bg: string };
  children: React.ReactNode;
}) {
  const style = active ? accent : fib4Neutral;
  return (
    <div
      style={{
        padding: "8px 10px",
        borderRadius: 10,
        border: `${active ? 2 : 1}px solid ${style.border}`,
        background: style.bg,
        color: "var(--text)",
        fontSize: 12.5,
        lineHeight: 1.4,
        textAlign: "center",
        fontWeight: active ? 700 : 500
      }}
    >
      {children}
    </div>
  );
}

function Fib4Flowchart({
  activeBranch,
  activeTier
}: {
  activeBranch?: "young" | "middle" | "old";
  activeTier?: "low" | "indeterminate" | "high";
}) {
  const arrow = (
    <div style={{ textAlign: "center", fontSize: 16, color: "var(--faint)", margin: "4px 0" }}>↓</div>
  );

  return (
    <div>
      <div style={{ maxWidth: 280, margin: "0 auto" }}>
        <Fib4FlowchartBox active={false} accent={fib4Neutral}>Mistenkt NAFLD / leversykdom</Fib4FlowchartBox>
      </div>
      {arrow}
      <div style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 4 }}>
        <div style={{ flex: "1 1 0", minWidth: 140 }}>
          <Fib4FlowchartBox active={activeBranch === "young"} accent={fib4BranchAccent}>≤35 år</Fib4FlowchartBox>
          {arrow}
          <Fib4FlowchartBox active={activeBranch === "young"} accent={fib4Neutral}>
            Alternativ fibrosevurdering anbefales
          </Fib4FlowchartBox>
        </div>
        <div style={{ flex: "1 1 0", minWidth: 160 }}>
          <Fib4FlowchartBox active={activeBranch === "middle"} accent={fib4BranchAccent}>
            36–64 år<br /><span style={{ fontWeight: 400, fontSize: 11 }}>Eksisterende grenser</span>
          </Fib4FlowchartBox>
          {arrow}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <Fib4FlowchartBox active={activeBranch === "middle" && activeTier === "low"} accent={fib4TierStyles.low}>
              &lt;1.3 – Avansert fibrose utelukket
            </Fib4FlowchartBox>
            <Fib4FlowchartBox active={activeBranch === "middle" && activeTier === "indeterminate"} accent={fib4TierStyles.indeterminate}>
              1.3–2.67 – Videre utredning
            </Fib4FlowchartBox>
            <Fib4FlowchartBox active={activeBranch === "middle" && activeTier === "high"} accent={fib4TierStyles.high}>
              &gt;2.67 – Avansert fibrose sannsynlig
            </Fib4FlowchartBox>
          </div>
        </div>
        <div style={{ flex: "1 1 0", minWidth: 160 }}>
          <Fib4FlowchartBox active={activeBranch === "old"} accent={fib4BranchAccent}>
            ≥65 år<br /><span style={{ fontWeight: 400, fontSize: 11 }}>Nye aldersjusterte grenser</span>
          </Fib4FlowchartBox>
          {arrow}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <Fib4FlowchartBox active={activeBranch === "old" && activeTier === "low"} accent={fib4TierStyles.low}>
              &lt;2.0 – Avansert fibrose utelukket
            </Fib4FlowchartBox>
            <Fib4FlowchartBox active={activeBranch === "old" && activeTier === "indeterminate"} accent={fib4TierStyles.indeterminate}>
              2.0–2.67 – Videre utredning
            </Fib4FlowchartBox>
            <Fib4FlowchartBox active={activeBranch === "old" && activeTier === "high"} accent={fib4TierStyles.high}>
              &gt;2.67 – Avansert fibrose sannsynlig
            </Fib4FlowchartBox>
          </div>
        </div>
      </div>
      <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-soft)", fontSize: 11.5, color: "var(--muted)", lineHeight: 1.5 }}>
        <div>* Basert på Ishak fibrosestadium (Sterling et al. 2006).</div>
        <div>* «Avansert fibrose» definert som METAVIR stadium F3–F4 (McPherson et al. 2017).</div>
      </div>
    </div>
  );
}

const HOMA_IR_INPUT_WIDTH = 160;

function HomaIrFields({
  calcInputs,
  onChange
}: {
  calcInputs: Record<string, string | number>;
  onChange: (id: string, value: string | number) => void;
}) {
  const [showInfo, setShowInfo] = useState(false);
  const infoRef = useRef<HTMLDivElement>(null);
  const insulinUnit = calcInputs["insulinUnit"] === "miu" ? "miu" : "pmol";

  useEffect(() => {
    if (!showInfo) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (infoRef.current && !infoRef.current.contains(e.target as Node)) {
        setShowInfo(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [showInfo]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div className="calc-field-row">
        <label style={{ fontWeight: 500, fontSize: 13 }}>
          Fastende glukose (mmol/L)
        </label>
        <input
          className="calc-number-input"
          type="number"
          min={0}
          max={30}
          step={0.1}
          style={{ width: HOMA_IR_INPUT_WIDTH }}
          value={calcInputs["glucose"] ?? ""}
          onChange={e => onChange("glucose", e.target.value)}
        />
      </div>
      <div className="calc-field-row">
        <label style={{ fontWeight: 500, fontSize: 13 }}>
          Fastende insulin ({insulinUnit === "miu" ? "mIU/L" : "pmol/L"})
        </label>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "inline-flex", backgroundColor: "var(--panel-2)", borderRadius: 9, padding: 2 }}>
            {(["pmol", "miu"] as const).map(unit => {
              const isActive = insulinUnit === unit;
              return (
                <button
                  key={unit}
                  type="button"
                  onClick={() => onChange("insulinUnit", unit)}
                  style={{
                    padding: "6px 10px",
                    border: "none",
                    background: isActive ? "var(--primary)" : "transparent",
                    color: isActive ? "var(--panel)" : "var(--text)",
                    fontWeight: isActive ? 600 : 400,
                    borderRadius: 7,
                    cursor: "pointer",
                    fontSize: 12.5,
                    transition: "all 0.2s ease",
                    boxShadow: isActive ? "0 2px 4px rgba(0,0,0,0.18)" : "none"
                  }}
                >
                  {unit === "pmol" ? "pmol/L" : "mIU/L"}
                </button>
              );
            })}
          </div>
          <div ref={infoRef} style={{ position: "relative" }}>
            <button
              type="button"
              aria-label="Om mIU/L"
              onClick={() => setShowInfo(v => !v)}
              style={{
                width: 20,
                height: 20,
                borderRadius: "50%",
                border: "1px solid var(--border)",
                background: "var(--panel)",
                color: "var(--muted)",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                lineHeight: 1,
                padding: 0
              }}
            >
              ?
            </button>
            {showInfo && (
              <div style={{
                position: "absolute",
                top: 26,
                left: 0,
                zIndex: 10,
                width: 260,
                padding: 12,
                background: "var(--panel)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                boxShadow: "0 8px 20px rgba(0,0,0,0.12)",
                fontSize: 12.5,
                lineHeight: 1.5,
                color: "var(--text)"
              }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>Om mIU/L</div>
                <div>mIU/L står for «milli-International Units per liter» (milli-internasjonale enheter per liter).</div>
                <div style={{ marginTop: 6 }}>
                  Det er en eldre, biologisk basert måleenhet som brukes for hormoner og andre biologisk aktive stoffer, fastsatt ut fra en internasjonal WHO-referansestandard.
                </div>
              </div>
            )}
          </div>
          <input
            className="calc-number-input"
            type="number"
            min={0}
            max={2000}
            step={0.1}
            style={{ width: HOMA_IR_INPUT_WIDTH }}
            value={calcInputs["insulin"] ?? ""}
            onChange={e => onChange("insulin", e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}

function InfoPopoverButton({
  ariaLabel,
  popoverWidth = 320,
  children
}: {
  ariaLabel: string;
  popoverWidth?: number;
  children: React.ReactNode;
}) {
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!show) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setShow(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [show]);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={() => setShow(v => !v)}
        style={{
          width: 20,
          height: 20,
          borderRadius: "50%",
          border: "1px solid var(--border)",
          background: "var(--panel)",
          color: "var(--muted)",
          fontSize: 12,
          fontWeight: 700,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          lineHeight: 1,
          padding: 0
        }}
      >
        ?
      </button>
      {show && (
        <div style={{
          position: "absolute",
          top: 26,
          left: 0,
          zIndex: 10,
          width: popoverWidth,
          padding: 12,
          background: "var(--panel)",
          border: "1px solid var(--border)",
          borderRadius: 8,
          boxShadow: "0 8px 20px rgba(0,0,0,0.12)",
          fontSize: 12.5,
          lineHeight: 1.5,
          color: "var(--text)"
        }}>
          {children}
        </div>
      )}
    </div>
  );
}

function HeadingToggleButton({
  active,
  onClick,
  label
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: '6px 12px',
        background: active ? 'var(--primary)' : 'var(--primary-light)',
        color: 'white',
        borderRadius: 6,
        fontSize: 12,
        fontWeight: 600,
        border: 'none',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
        transition: 'all 0.2s ease'
      }}
    >
      {label}
    </button>
  );
}

function HeadingInfoBox({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      padding: 12,
      background: 'var(--primary-bg)',
      borderRadius: 6,
      marginBottom: 12,
      fontSize: 13,
      lineHeight: 1.5,
      color: 'var(--heading)',
      borderLeft: '3px solid var(--primary)',
      whiteSpace: 'pre-line'
    }}>
      {children}
    </div>
  );
}

function CPeptideGlucoseFields({
  calcInputs,
  onChange
}: {
  calcInputs: Record<string, string | number>;
  onChange: (id: string, value: string | number) => void;
}) {
  const state = calcInputs["state"] === "Postprandial" ? "Postprandial" : "Fastende";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div className="calc-field-row">
        <label style={{ fontWeight: 500, fontSize: 13 }}>Målingstilstand</label>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "inline-flex", backgroundColor: "var(--panel-2)", borderRadius: 9, padding: 2 }}>
            {(["Fastende", "Postprandial"] as const).map(opt => {
              const isActive = state === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChange("state", opt)}
                  style={{
                    padding: "6px 14px",
                    border: "none",
                    background: isActive ? "var(--primary)" : "transparent",
                    color: isActive ? "var(--panel)" : "var(--text)",
                    fontWeight: isActive ? 600 : 400,
                    borderRadius: 7,
                    cursor: "pointer",
                    fontSize: 13,
                    transition: "all 0.2s ease",
                    boxShadow: isActive ? "0 2px 4px rgba(0,0,0,0.18)" : "none"
                  }}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          <InfoPopoverButton ariaLabel="Om fastende vs. postprandial CGR" popoverWidth={340}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>
              Fastende vs. postprandial CGR (C-peptid/glukose-ratio)
            </div>
            <div style={{ fontWeight: 600, marginTop: 6 }}>Fastende</div>
            <div>
              Måles etter 8–12 timers faste. Gir et stabilt, standardisert utgangspunkt for betacellenes basale insulinsekresjon, minst påvirket av måltidstiming. Brukes ofte som førstevalg i klinisk praksis fordi det er enklest å standardisere.
            </div>
            <div style={{ fontWeight: 600, marginTop: 8 }}>Postprandial/ikke-fastende</div>
            <div>
              Måles ca. 1–2 timer etter et karbohydratholdig måltid. Reflekterer betacellenes maksimale sekresjonskapasitet bedre, fordi både glukoseøkningen og inkretineffekten (GLP-1/GIP fra tarmen) stimulerer insulinfrisetting ekstra. Regnes derfor som mer sensitiv for å avdekke gjenværende betacellefunksjon enn fastende verdi, spesielt hos pasienter med diabetes hvor fastende respons kan være uttalt lav selv om det finnes noe reservekapasitet.
            </div>
            <div style={{ fontWeight: 600, marginTop: 8 }}>Praktisk konsekvens</div>
            <div>
              En lav fastende CGR utelukker ikke nødvendigvis god postprandial reserve, mens en god postprandial CGR gir sterkere holdepunkt for bevart insulinsekresjon. Målemetode må alltid oppgis sammen med resultatet, siden referanseområder/grenseverdier ikke er direkte sammenlignbare mellom fastende og postprandial måling.
            </div>
          </InfoPopoverButton>
        </div>
      </div>
      <div className="calc-field-row">
        <label style={{ fontWeight: 500, fontSize: 13 }}>C-peptid (pmol/L)</label>
        <input
          className="calc-number-input"
          type="number"
          min={0}
          max={5000}
          step={1}
          style={{ width: HOMA_IR_INPUT_WIDTH }}
          value={calcInputs["cpeptide"] ?? ""}
          onChange={e => onChange("cpeptide", e.target.value)}
        />
      </div>
      <div className="calc-field-row">
        <label style={{ fontWeight: 500, fontSize: 13 }}>Glukose (mmol/L)</label>
        <input
          className="calc-number-input"
          type="number"
          min={0}
          max={30}
          step={0.1}
          style={{ width: HOMA_IR_INPUT_WIDTH }}
          value={calcInputs["glucose"] ?? ""}
          onChange={e => onChange("glucose", e.target.value)}
        />
      </div>
    </div>
  );
}

function CgrInterpretationTable({
  title,
  rows,
  activeTier
}: {
  title: string;
  rows: Array<{ tier: string; range: string; label: string }>;
  activeTier?: string;
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontWeight: 600, fontSize: 12.5, color: "var(--text)", marginBottom: 6 }}>{title}</div>
      <table style={{ borderCollapse: "collapse", fontSize: 12.5, width: "100%" }}>
        <tbody>
          {rows.map(row => {
            const isActive = row.tier === activeTier;
            return (
              <tr key={row.tier} style={{ background: isActive ? "var(--primary-bg)" : "transparent" }}>
                <td style={{
                  padding: "5px 10px",
                  border: "1px solid var(--border-soft)",
                  fontWeight: isActive ? 700 : 400,
                  color: isActive ? "var(--primary)" : "var(--text)",
                  whiteSpace: "nowrap"
                }}>
                  {row.range}
                </td>
                <td style={{
                  padding: "5px 10px",
                  border: "1px solid var(--border-soft)",
                  fontWeight: isActive ? 700 : 400,
                  color: isActive ? "var(--primary)" : "var(--text)"
                }}>
                  {row.label}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const TierInterpretationTable = CgrInterpretationTable;

function CgrInterpretationTables({
  activeMode,
  activeTier
}: {
  activeMode?: "fastende" | "postprandial";
  activeTier?: "low" | "mid" | "high";
}) {
  return (
    <div style={{ marginTop: 14 }}>
      <CgrInterpretationTable
        title="Postprandial CGR"
        rows={[
          { tier: "low", range: "<2", label: "Tap av betacellefunksjon" },
          { tier: "high", range: "≥2", label: "Bevart betacellefunksjon" }
        ]}
        activeTier={activeMode === "postprandial" ? activeTier : undefined}
      />
      <CgrInterpretationTable
        title="Fastende CGR"
        rows={[
          { tier: "low", range: "<2", label: "Insulinsekresjonssvikt" },
          { tier: "mid", range: "2–5", label: "Nedsatt endogen insulinsekresjon" },
          { tier: "high", range: ">5", label: "Bevart endogen insulinsekresjon" }
        ]}
        activeTier={activeMode === "fastende" ? activeTier : undefined}
      />
    </div>
  );
}

/**
 * Starting answers for a calculator: Ja/Nei questions start at Nei (shown that way too),
 * and the unit choices of HOMA-IR and C-peptid. Scales are left unanswered.
 */
function defaultCalcInputs(calc: Calculator): Record<string, string | number> {
  const inputs: Record<string, string | number> = {};
  calc.fields.forEach((field) => {
    if (field.type === "select" && field.options?.length === 2 && field.options[0] === "Nei" && field.options[1] === "Ja") {
      inputs[field.id] = "Nei";
    }
  });
  if (calc.id === "homa-ir") inputs["insulinUnit"] = "pmol";
  if (calc.id === "cpeptide-glucose") inputs["state"] = "Fastende";
  return inputs;
}

export default function ToolHub(
  {
    initialTool,
    initialCalc,
    initialTab,
    noSectionBackground
  }: {
    initialTool?: string;
    initialCalc?: string;
    initialTab?: TabKey;
    noSectionBackground?: boolean;
  } = {}
) {
  const { name: profileName, signature: profileSig } = useProfile();
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab ?? "guides");
  const [moreOpen, setMoreOpen] = useState(false);
  const moreShown = moreOpen || moreTabs.includes(activeTab);
  // Keep the phrase catalog mounted once opened, so its floating window survives tab switches.
  const [fraserMounted, setFraserMounted] = useState(initialTab === "fraser");
  useEffect(() => {
    if (activeTab === "fraser") setFraserMounted(true);
  }, [activeTab]);
  // Same for Bilder: received photos and the session survive tab switches.
  const [bilderMounted, setBilderMounted] = useState(initialTab === "bilder");
  useEffect(() => {
    if (activeTab === "bilder") setBilderMounted(true);
  }, [activeTab]);

  // On the start page, the open tab follows ?fane= in the address. The writer runs
  // before the reader on mount, so it only starts once the address has been read.
  const tabFromUrlRead = useRef(false);
  useEffect(() => {
    if (!tabFromUrlRead.current || window.location.pathname !== "/") return;
    const url = new URL(window.location.href);
    if (activeTab === "guides") url.searchParams.delete("fane");
    else url.searchParams.set("fane", tabSlugs[activeTab]);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [activeTab]);
  useEffect(() => {
    if (initialTab || window.location.pathname !== "/") return;
    const slug = new URLSearchParams(window.location.search).get("fane");
    // "widgets" was the old name of the Helsetall tab.
    const wanted = slug === "widgets" ? "helsetall" : slug;
    const key = (Object.keys(tabSlugs) as TabKey[]).find((k) => tabSlugs[k] === wanted);
    if (key) setActiveTab(key);
    tabFromUrlRead.current = true;
  }, [initialTab]);
  // Item to open when arriving from search in the Helsesekretær or Kasuistikker tab.
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [activeToolId, setActiveToolId] = useState(initialTool ?? "");
  const [activeCalcId, setActiveCalcId] = useState(initialTool ? "" : (initialCalc ?? ""));
  const [answers, setAnswers] = useState<Record<string, { score: number; optionIndex: number }>>({});
  const [manualScore, setManualScore] = useState<number | null>(null);
  const [manualCalcScore, setManualCalcScore] = useState<number | null>(null);
  const calcScoreBarRef = useRef<HTMLDivElement>(null);
  const scoreBarRef = useRef<HTMLDivElement>(null);
  const [calcInputs, setCalcInputs] = useState<Record<string, string | number>>(() => {
    const calc = !initialTool && initialCalc ? calculatorRegistry.find((c) => c.id === initialCalc) : undefined;
    return calc ? defaultCalcInputs(calc) : {};
  });
  const [copyState, setCopyState] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [activeSpecialty, setActiveSpecialty] = useState<string | null>(null);
  const [resourceViewMode, setResourceViewMode] = useState<"list" | "grid">("grid");
  const [activePatientInfoSpecialty, setActivePatientInfoSpecialty] = useState<string | null>(null);
  const [patientInfoViewMode, setPatientInfoViewMode] = useState<"list" | "grid">("grid");
  const [showClinicalTip, setShowClinicalTip] = useState(false);
  const [showCPeptideExamples, setShowCPeptideExamples] = useState(false);
  const [showChadsvascMore, setShowChadsvascMore] = useState(false);
  const [showAdvice, setShowAdvice] = useState(false);
  const [showIndication, setShowIndication] = useState(false);
  const [showAboutTest, setShowAboutTest] = useState(false);
  const [dateCalcStart, setDateCalcStart] = useState(() => getTodayIso());
  const [dateCalcDirection, setDateCalcDirection] = useState<DateCalcDirection>("forward");
  const [dateCalcInline, setDateCalcInline] = useState("");
  const [dateCalcSeriesEnabled, setDateCalcSeriesEnabled] = useState(false);
  const [dateCalcSeriesCount, setDateCalcSeriesCount] = useState("3");
  const [medStartDate, setMedStartDate] = useState(() => getTodayIso());
  const [medUnits, setMedUnits] = useState("0");
  const [showMedUnitsPicker, setShowMedUnitsPicker] = useState(false);
  const [medDosePerDay, setMedDosePerDay] = useState("1");
  const [copyToJournal, setCopyToJournal] = useState(true);
  const [generatePatientMessage, setGeneratePatientMessage] = useState(false);
  const [avgPrevDate, setAvgPrevDate] = useState(() => getTodayIso());
  const [avgPrevUnits, setAvgPrevUnits] = useState("0");
  const [showAvgUnitsPicker, setShowAvgUnitsPicker] = useState(false);
  const [avgNextDate, setAvgNextDate] = useState(() => getTodayIso());
  const [calcTab, setCalcTab] = useState<SpecialCalcTab>((!initialTool && getSpecialCalcTab(initialCalc ?? "")) || "date");
  const [pregnancyDate, setPregnancyDate] = useState("");
  const [pregnancyPara, setPregnancyPara] = useState("");
  const [pregnancyWeightKg, setPregnancyWeightKg] = useState("");
  const [pregnancyHeightCm, setPregnancyHeightCm] = useState("");
  const [pregnancyOtherConditions, setPregnancyOtherConditions] = useState("");
  const [pregnancyMedicalHistory, setPregnancyMedicalHistory] = useState("");
  const [pregnancyMedications, setPregnancyMedications] = useState("");
  const [pregnancyMentalHealth, setPregnancyMentalHealth] = useState("");
  const [pregnancyRiskPregnancy, setPregnancyRiskPregnancy] = useState(false);

  const [previewResource, setPreviewResource] = useState<ResourceCard | null>(null);
  const [previewPosition, setPreviewPosition] = useState<PreviewPosition>({ left: 24, top: 24 });
  const previewHoverTimeoutRef = useRef<number | null>(null);
  const previewCursorRef = useRef<{ x: number; y: number }>({ x: 24, y: 24 });

  const sortedTools = scoringToolRegistry;

  const sortedCalcs = shownCalcs;

  interface KalkulatorItem {
    contentId: string;
    label: string;
    url: string;
  }
  interface KalkulatorSection {
    boxId: string;
    title: string;
    items: KalkulatorItem[];
  }

  const [scoringSections, setScoringSections] = useState<KalkulatorSection[]>([]);
  useEffect(() => {
    getSectionContent("Kalkulatorer").then((rows) => {
      setScoringSections(
        groupByCategory(rows)
          .filter((group) => group.categoryName)
          .map((group) => ({
            boxId: group.categoryName ?? "",
            title: group.categoryName ?? "",
            items: group.items
              .filter((item) => item.url)
              .map((item) => ({
                contentId: item.id,
                label: item.title,
                url: item.url as string
              }))
          }))
      );
    });
  }, []);

  const visibleScoringSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return scoringSections;

    return scoringSections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => item.label.toLowerCase().includes(q))
      }))
      .filter((section) => section.items.length > 0);
  }, [scoringSections, searchQuery]);


  const [utredningsverktoySubcategories, setUtredningsverktoySubcategories] = useState<ResourceSubcategory[]>([]);
  useEffect(() => {
    getSectionContent("Verktøy").then((rows) => {
      setUtredningsverktoySubcategories(
        groupByCategory(rows).map((group) => ({
          title: group.categoryName ?? "",
          items: group.items.map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description ?? "",
            url: item.url ?? "#"
          }))
        }))
      );
    });
  }, []);

  const resourceCategories = useMemo<ResourceCategory[]>(() => {
    const categories: ResourceCategory[] = [
      {
        title: "Utredningsverktøy",
        items: []
      }
    ];

    return [...categories]
      .sort((left, right) => left.title.localeCompare(right.title, "nb"))
      .map((category) => ({
        ...category,
        items: [...category.items].sort((left, right) => left.title.localeCompare(right.title, "nb"))
      }));
  }, [utredningsverktoySubcategories]);

  const resourcePdfGridItems = useMemo<ResourcePdfGridItem[]>(() => {
    const items: ResourcePdfGridItem[] = [];
    utredningsverktoySubcategories.forEach((subcategory) => {
      subcategory.items.forEach((item) => {
        if (item.variants && item.variants.length > 0) {
          item.variants.forEach((variant) => {
            items.push({
              key: `${subcategory.title}-${item.title}-${variant.label}`,
              title: `${item.title} – ${variant.label}`,
              subcategory: subcategory.title,
              resource: { title: `${item.title} – ${variant.label}`, description: item.description, url: variant.url }
            });
          });
          return;
        }
        items.push({
          key: `${subcategory.title}-${item.title}`,
          title: item.title,
          subcategory: subcategory.title,
          resource: item
        });
      });
    });
    return items;
  }, [utredningsverktoySubcategories]);

  const [overviewCategories, setOverviewCategories] = useState<ResourceCategory[]>([]);
  useEffect(() => {
    getSectionContent("Oversikter").then((rows) => {
      setOverviewCategories(
        groupByCategory(rows).map((group) => ({
          title: group.categoryName ?? "",
          items: group.items.map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description ?? "",
            url: item.url ?? "#"
          }))
        }))
      );
    });
  }, []);

  const [patientInfoSubcategories, setPatientInfoSubcategories] = useState<ResourceSubcategory[]>([]);
  useEffect(() => {
    getSectionContent("Pasientinformasjon").then((rows) => {
      setPatientInfoSubcategories(
        groupByCategory(rows).map((group) => ({
          title: group.categoryName ?? "",
          items: group.items.map((item) => ({
            id: item.id,
            title: item.title,
            description: item.description ?? "",
            url: item.url ?? "#"
          }))
        }))
      );
    });
  }, []);

  const patientInfoPdfGridItems = useMemo<ResourcePdfGridItem[]>(() => {
    const items: ResourcePdfGridItem[] = [];
    patientInfoSubcategories.forEach((subcategory) => {
      subcategory.items.forEach((item) => {
        if (item.variants && item.variants.length > 0) {
          item.variants.forEach((variant) => {
            items.push({
              key: `${subcategory.title}-${item.title}-${variant.label}`,
              title: `${item.title} – ${variant.label}`,
              subcategory: subcategory.title,
              resource: { title: `${item.title} – ${variant.label}`, description: item.description, url: variant.url }
            });
          });
          return;
        }
        items.push({
          key: `${subcategory.title}-${item.title}`,
          title: item.title,
          subcategory: subcategory.title,
          resource: item
        });
      });
    });
    return items;
  }, [patientInfoSubcategories]);

  const clearPreviewHoverTimeout = () => {
    if (previewHoverTimeoutRef.current !== null) {
      window.clearTimeout(previewHoverTimeoutRef.current);
      previewHoverTimeoutRef.current = null;
    }
  };

  const calculatePreviewPosition = (cursorX: number, cursorY: number): PreviewPosition => {
    if (typeof window === "undefined") {
      return { left: 24, top: 24 };
    }

    const previewWidth = 520;
    const previewHeight = 680;
    const offset = 18;
    const padding = 16;

    let left = cursorX + offset;
    let top = cursorY + offset;

    if (left + previewWidth > window.innerWidth - padding) {
      left = cursorX - previewWidth - offset;
    }

    if (top + previewHeight > window.innerHeight - padding) {
      top = window.innerHeight - previewHeight - padding;
    }

    if (left < padding) {
      left = padding;
    }

    if (top < padding) {
      top = padding;
    }

    return { left, top };
  };

  const updatePreviewCursor = (cursorX: number, cursorY: number) => {
    previewCursorRef.current = { x: cursorX, y: cursorY };
    if (previewResource) {
      setPreviewPosition(calculatePreviewPosition(cursorX, cursorY));
    }
  };

  const schedulePdfPreview = (resource: ResourceCard, cursorX: number, cursorY: number) => {
    previewCursorRef.current = { x: cursorX, y: cursorY };
    clearPreviewHoverTimeout();
    previewHoverTimeoutRef.current = window.setTimeout(() => {
      setPreviewPosition(calculatePreviewPosition(previewCursorRef.current.x, previewCursorRef.current.y));
      setPreviewResource(resource);
      previewHoverTimeoutRef.current = null;
    }, 500);
  };

  const hidePdfPreview = () => {
    clearPreviewHoverTimeout();
    setPreviewResource(null);
  };

  const renderResourceRow = (resource: ResourceCard, key: string) => {
    if (resource.variants && resource.variants.length > 0) {
      return (
        <article key={key} className="resource-row resource-row-variants">
          <div className="resource-row-main resource-row-main-compact">
            <span className="resource-title resource-title-plain">{resource.title}</span>
            <p className="resource-description">{resource.description}</p>
          </div>
          <div className="resource-variant-buttons">
            {resource.variants.map((variant) => {
              const variantResource: ResourceCard = {
                title: `${resource.title} – ${variant.label}`,
                description: resource.description,
                url: variant.url
              };
              const variantCanOpen = variant.url !== "#";
              const variantPreviewHandlers = variantCanOpen
                ? {
                    onMouseEnter: (event: ReactMouseEvent<HTMLElement>) => {
                      schedulePdfPreview(variantResource, event.clientX, event.clientY);
                    },
                    onMouseMove: (event: ReactMouseEvent<HTMLElement>) => {
                      updatePreviewCursor(event.clientX, event.clientY);
                    },
                    onMouseLeave: hidePdfPreview
                  }
                : {};

              return variantCanOpen ? (
                <a
                  key={variant.label}
                  href={skjemaHref(variant.url, `${resource.title} – ${variant.label}`)}
                  target="_blank"
                  rel="noreferrer"
                  className="resource-variant-button"
                  {...variantPreviewHandlers}
                >
                  {variant.label}
                </a>
              ) : (
                <span key={variant.label} className="resource-variant-button unavailable">
                  {variant.label}
                </span>
              );
            })}
          </div>
        </article>
      );
    }

    const canOpen = resource.url !== "#";
    const previewHandlers = canOpen
      ? {
          onMouseEnter: (event: ReactMouseEvent<HTMLElement>) => {
            schedulePdfPreview(resource, event.clientX, event.clientY);
          },
          onMouseMove: (event: ReactMouseEvent<HTMLElement>) => {
            updatePreviewCursor(event.clientX, event.clientY);
          },
          onMouseLeave: hidePdfPreview
        }
      : {};

    const handleOpenClick = () => {
      if (resource.id) trackOpen({ contentId: resource.id });
    };

    return (
      <article key={key} className="resource-row">
        <div className="resource-row-main">
          {canOpen ? (
            <a href={skjemaHref(resource.url, resource.title)} target="_blank" rel="noreferrer" className="resource-title" onClick={handleOpenClick} {...previewHandlers}>
              {resource.title}
            </a>
          ) : (
            <span className="resource-title unavailable">{resource.title}</span>
          )}
          <p className="resource-description">{resource.description}</p>
        </div>
        <div className="resource-row-badge">
          {canOpen ? (
            <a href={skjemaHref(resource.url, resource.title)} target="_blank" rel="noreferrer" className="resource-pdf-badge" onClick={handleOpenClick} {...previewHandlers}>
              {!resource.url.startsWith("http") || /\.pdf($|\?)/i.test(resource.url) ? "PDF" : "Lenke"}
            </a>
          ) : (
            <span className="resource-pdf-badge unavailable">PDF</span>
          )}
        </div>
      </article>
    );
  };

  const dateCalcInlineParsed = useMemo(() => parseCalendarInlineOffset(dateCalcInline), [dateCalcInline]);
  const dateCalcOffset = useMemo(() => {
    return buildDateCalcOffset(dateCalcInline, dateCalcDirection, dateCalcInlineParsed);
  }, [dateCalcInline, dateCalcInlineParsed, dateCalcDirection]);

  const dateCalcResult = useMemo(() => {
    return calculateDateCalcResult(dateCalcStart, dateCalcOffset);
  }, [dateCalcStart, dateCalcOffset]);

  const dateCalcSeriesResults = useMemo(() => {
    if (!dateCalcSeriesEnabled) return [];
    const count = parseInt(dateCalcSeriesCount, 10);
    if (!Number.isFinite(count) || count <= 0) return [];
    return calculateDateCalcSeries(dateCalcStart, dateCalcOffset, count);
  }, [dateCalcSeriesEnabled, dateCalcSeriesCount, dateCalcStart, dateCalcOffset]);

  const medDurationResult = useMemo(() => {
    return calculateMedDurationResult(medStartDate, medUnits, medDosePerDay);
  }, [medStartDate, medUnits, medDosePerDay]);

  const medPatientMessage = useMemo(() => {
    return buildMedPatientMessage(medDurationResult, medStartDate, medUnits, medDosePerDay);
  }, [medDurationResult, medStartDate, medUnits, medDosePerDay]);

  const medJournalMessage = useMemo(() => {
    return buildMedJournalMessage(medDurationResult, medUnits, medDosePerDay);
  }, [medDurationResult, medUnits, medDosePerDay]);

  useEffect(() => {
    if (!showMedUnitsPicker && !showAvgUnitsPicker) return;

    const handlePointerDown = (event: globalThis.MouseEvent) => {
      const target = event.target as HTMLElement | null;

      if (showMedUnitsPicker && !target?.closest('[data-med-units-picker="true"]')) {
        setShowMedUnitsPicker(false);
      }

      if (showAvgUnitsPicker && !target?.closest('[data-avg-units-picker="true"]')) {
        setShowAvgUnitsPicker(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [showMedUnitsPicker, showAvgUnitsPicker]);

  useEffect(() => {
    return () => clearPreviewHoverTimeout();
  }, []);

  const avgUsageResult = useMemo(() => {
    return calculateAvgUsageResult(avgPrevDate, avgNextDate, avgPrevUnits);
  }, [avgPrevDate, avgNextDate, avgPrevUnits]);

  const pregnancyResult = useMemo(() => {
    return calculatePregnancyResult(pregnancyDate);
  }, [pregnancyDate]);

  const pregnancyBmi = useMemo(() => {
    return calculatePregnancyBmi(pregnancyWeightKg, pregnancyHeightCm);
  }, [pregnancyWeightKg, pregnancyHeightCm]);

  const pregnancyReferralText = useMemo(() => {
    return buildPregnancyReferralText({
      pregnancyPara,
      pregnancyResult,
      pregnancyWeightKg,
      pregnancyHeightCm,
      pregnancyBmi,
      pregnancyOtherConditions,
      pregnancyMedicalHistory,
      pregnancyMedications,
      pregnancyMentalHealth,
      pregnancyRiskPregnancy
    });
  }, [pregnancyPara, pregnancyResult, pregnancyWeightKg, pregnancyHeightCm, pregnancyBmi, pregnancyOtherConditions, pregnancyMedicalHistory, pregnancyMedications, pregnancyMentalHealth, pregnancyRiskPregnancy]);

  // Load/persist the Verktøy view mode (rutevisning/rulletabell) per browser
  useEffect(() => {
    try {
      const stored = localStorage.getItem("toolhub-resource-view-mode-v2");
      if (stored === "grid" || stored === "list") {
        setResourceViewMode(stored);
      }
    } catch {
      // localStorage unavailable — keep default
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("toolhub-resource-view-mode-v2", resourceViewMode);
    } catch {
      // localStorage unavailable — ignore
    }
  }, [resourceViewMode]);

  // Load/persist the Pasientinfo view mode (rutevisning/rulletabell) per browser
  useEffect(() => {
    try {
      const stored = localStorage.getItem("toolhub-patientinfo-view-mode-v2");
      if (stored === "grid" || stored === "list") {
        setPatientInfoViewMode(stored);
      }
    } catch {
      // localStorage unavailable — keep default
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("toolhub-patientinfo-view-mode-v2", patientInfoViewMode);
    } catch {
      // localStorage unavailable — ignore
    }
  }, [patientInfoViewMode]);

  const activeTool = useMemo(() => sortedTools.find(t => t.id === activeToolId), [activeToolId, sortedTools]);
  const activeCalc = useMemo(() => sortedCalcs.find(c => c.id === activeCalcId), [activeCalcId, sortedCalcs]);
  const activeSpecialCalcTab = getSpecialCalcTab(activeCalcId);
  const activePdfOptions = useMemo<PdfOption[]>(() => {
    if (activeTool) {
      if (activeTool.pdfOptions && activeTool.pdfOptions.length > 0) {
        return activeTool.pdfOptions;
      }
      if (activeTool.pdfUrl) {
        return [{ label: "PDF", url: activeTool.pdfUrl }];
      }
      return [];
    }

    if (activeCalc?.pdfUrl) {
      return [{ label: "PDF", url: activeCalc.pdfUrl }];
    }

    return [];
  }, [activeTool, activeCalc]);

  const activePatientPdfUrl = useMemo(() => {
    if (activeTool) {
      return activeTool.patientPdfUrl ?? activeTool.pdfOptions?.find((option) => option.patientFacing)?.url ?? activeTool.pdfUrl ?? "";
    }

    return activeCalc?.patientPdfUrl ?? activeCalc?.pdfUrl ?? "";
  }, [activeTool, activeCalc]);

  const activeDisplayName = useMemo(() => {
    const sourceName = activeTool?.name ?? activeCalc?.name ?? "skjema";
    return sourceName.replace(/[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/gu, "").trim();
  }, [activeTool, activeCalc]);

  const scoreSummary = useMemo(() => {
    if (!activeTool) return null;
    const maxScore = activeTool.questions.reduce((s, q) => s + Math.max(...q.options.map(o => o.score)), 0);
    const totalScore = manualScore ?? activeTool.questions.reduce((s, q) => s + (answers[q.id]?.score ?? 0), 0);
    const partScores: Record<string, number> = {};
    activeTool.questions.forEach(q => {
      if (!q.part) return;
      partScores[q.part] = (partScores[q.part] ?? 0) + (answers[q.id]?.score ?? 0);
    });
    // ASRS: the screening result is part A alone (4 of 6); part B only adds information.
    const classifiedScore = activeTool.id === "asrs" && manualScore == null ? (partScores.a ?? 0) : totalScore;
    const threshold = [...activeTool.thresholds].sort((a, b) => b.minScore - a.minScore).find(t => classifiedScore >= t.minScore);
    const thresholdColor = threshold?.color ?? "#666";
    let mandatoryUnmet = false;
    let thresholdLabel = threshold?.label ?? "Uklassifisert";
    if (activeTool.id === "eular-pmr-2012") {
      const mandatoryQuestionIds = ["pmr-mandatory-age", "pmr-mandatory-shoulder", "pmr-mandatory-crp"];
      mandatoryUnmet = mandatoryQuestionIds.some((qid) => {
        const answer = answers[qid];
        if (!answer) return true;
        const question = activeTool.questions.find((q) => q.id === qid);
        return question?.options[answer.optionIndex]?.label === "Nei";
      });
      if (mandatoryUnmet) {
        thresholdLabel = "Alle obligate kriterier er ikke møtt. Vær skeptisk til diagnosen.";
      }
    }
    return { totalScore, maxScore, thresholdLabel, thresholdColor, partScores, mandatoryUnmet };
  }, [activeTool, answers, manualScore]);

  const activeScoreTier = activeTool && scoreSummary
    ? (scoreSummary.mandatoryUnmet ? "pmr-unlikely" : getScoreToolTier(activeTool.id, scoreSummary.totalScore, scoreSummary.partScores))
    : undefined;

  const summaryText = activeTool && scoreSummary ? `${activeTool.name}: ${scoreSummary.totalScore}/${scoreSummary.maxScore} (${scoreSummary.thresholdLabel})` : "";
  const detailedSummaryText = activeTool && scoreSummary
    ? activeTool.questions.map((q, i) => `${i + 1}. ${q.text} — ${answers[q.id] ? q.options[answers[q.id].optionIndex]?.label : "Ikke besvart"}`).join("\n") + `\n\nTotal: ${scoreSummary.totalScore}/${scoreSummary.maxScore} (${scoreSummary.thresholdLabel})`
    : "";

  const calcResult = useMemo(() => calculateToolHubCalcResult(activeCalc, calcInputs, manualCalcScore), [activeCalc, calcInputs, manualCalcScore]);
  const calcError = calcInputError(activeCalc, calcInputs);
  const calcScoreIsUnbounded = activeCalc?.id === 'fib4' || activeCalc?.id === 'homa-ir' || activeCalc?.id === 'cpeptide-glucose';
  const calcScoreSumCalcIds = ['ipss', 'cat', 'nyha', 'ccs', 'mmrc'];
  const calcScoreFormulaMaxScores: Record<string, number> = { fib4: 10, 'homa-ir': 6, 'cpeptide-glucose': 10 };
  const calcScoreBarIsDraggable = !!activeCalc && calcScoreSumCalcIds.includes(activeCalc.id) && !!activeCalc.thresholds && activeCalc.thresholds.length > 0;
  const calcScorePercent = calcResult && calcResult.maxScore
    ? Math.min(100, Math.max(0, (calcResult.score / calcResult.maxScore) * 100))
    : 0;
  const calcScoreDisplay = calcResult
    ? (calcScoreIsUnbounded ? calcResult.score.toFixed(1) : calcResult.score)
    : 0;
  const calcMaxScore = useMemo(() => {
    if (calcResult) return calcResult.maxScore;
    if (!activeCalc) return 0;
    if (activeCalc.id in calcScoreFormulaMaxScores) return calcScoreFormulaMaxScores[activeCalc.id];
    return activeCalc.fields.reduce((sum, field) => {
      if (field.type !== "select" || !field.options) return sum;
      const maxOption = field.options.reduce((max, opt, idx) => Math.max(max, getFieldOptionScore(field, opt, idx)), 0);
      return sum + maxOption;
    }, 0);
  }, [activeCalc, calcResult, calcScoreBarIsDraggable]);

  const handleAnswerChange = (qid: string, score: number, idx: number) => { setManualScore(null); setAnswers(p => ({ ...p, [qid]: { score, optionIndex: idx } })); };
  const handleToggleIndication = () => { setShowIndication(v => !v); setShowAboutTest(false); setShowClinicalTip(false); setShowCPeptideExamples(false); };
  const handleToggleAboutTest = () => { setShowAboutTest(v => !v); setShowIndication(false); setShowClinicalTip(false); setShowCPeptideExamples(false); };
  const handleToggleClinicalTip = () => { setShowClinicalTip(v => !v); setShowIndication(false); setShowAboutTest(false); setShowCPeptideExamples(false); };
  const handleToggleCPeptideExamples = () => { setShowCPeptideExamples(v => !v); setShowIndication(false); setShowAboutTest(false); setShowClinicalTip(false); };
  const handleToolChange = (id: string) => { setActiveToolId(id); setActiveCalcId(""); setAnswers({}); setManualScore(null); setShowClinicalTip(false); setShowAdvice(false); setShowIndication(false); setShowAboutTest(false); };

  const updateManualScoreFromClientX = (clientX: number) => {
    if (!scoreBarRef.current || !scoreSummary || scoreSummary.maxScore <= 0) return;
    const rect = scoreBarRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setAnswers({});
    setManualScore(Math.round(ratio * scoreSummary.maxScore));
  };

  const handleScoreBarPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    updateManualScoreFromClientX(e.clientX);
    const handleMove = (ev: PointerEvent) => updateManualScoreFromClientX(ev.clientX);
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const updateManualCalcScoreFromClientX = (clientX: number) => {
    if (!calcScoreBarRef.current || calcMaxScore <= 0) return;
    const rect = calcScoreBarRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const raw = ratio * calcMaxScore;
    setManualCalcScore(calcScoreIsUnbounded ? Math.round(raw * 10) / 10 : Math.round(raw));
  };

  const handleCalcScoreBarPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!calcScoreBarIsDraggable) return;
    e.preventDefault();
    updateManualCalcScoreFromClientX(e.clientX);
    const handleMove = (ev: PointerEvent) => updateManualCalcScoreFromClientX(ev.clientX);
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };
  const handleCalcChange = (id: string) => {
    const specialTab = getSpecialCalcTab(id);
    if (specialTab) {
      setActiveCalcId(id);
      setActiveToolId("");
      setShowClinicalTip(false);
      setShowCPeptideExamples(false);
      setShowAdvice(false);
      setShowIndication(false);
      setShowAboutTest(false);
      setManualCalcScore(null);
      setCalcTab(specialTab);
      return;
    }

    setActiveCalcId(id);
    setActiveToolId("");
    setShowClinicalTip(false);
    setShowCPeptideExamples(false);
    setShowAdvice(false);
    setShowIndication(false);
    setShowAboutTest(false);
    setManualCalcScore(null);
    const calc = sortedCalcs.find(c => c.id === id);
    setCalcInputs(calc ? defaultCalcInputs(calc) : {});
  };
  const handleInputChange = (fid: string, v: string | number) => { setManualCalcScore(null); setCalcInputs(p => {
      const next = { ...p, [fid]: v };
      // En pasient er i bare én av aldersgruppene i CHA₂DS₂-VA.
      if (activeCalcId === "chadsvasc" && v === "Ja") {
        if (fid === "age75") next.age65 = "Nei";
        if (fid === "age65") next.age75 = "Nei";
      }
      return next;
    }); };
  const handleCopy = async (t: string) => { try { await navigator.clipboard.writeText(t); setCopyState("Kopiert!"); setTimeout(() => setCopyState(""), 2000); } catch { setCopyState("Feilet"); } };
  const handlePrint = (url: string) => { const w = window.open(url, "_blank"); if (w) w.onload = () => { w.focus(); w.print(); }; };
  const handleCopyHelsenorgeMessage = () => {
    const signature = profileSig || (profileName ? `${profileName}\nLegesenteret` : "Legesenteret");
    const absolutePdfUrl = activePatientPdfUrl
      ? (activePatientPdfUrl.startsWith("http") ? activePatientPdfUrl : `${window.location.origin}${activePatientPdfUrl}`)
      : "";

    const message = absolutePdfUrl
      ? `Hei,\n\nSom ledd i din utredning ønsker legen at du printer ut og fyller ut følgende skjema og har det med på neste legetime:\n\n${activeDisplayName}\n${absolutePdfUrl}\n\nDersom du ikke har tilgang til printer, går det an å komme litt før timen og henvende seg i skranken for å få det printet ut.\n\nHilsen,\n\n${signature}`
      : `Hei,\n\nSom ledd i din utredning ønsker legen at du printer ut og fyller ut følgende skjema og har det med på neste legetime. Dersom du ikke har tilgang til printer, går det an å komme litt før timen og henvende seg i skranken for å få det printet ut.\n\nHilsen,\n\n${signature}`;

    handleCopy(message);
  };
  
  // Determine if higher score is better based on thresholds color pattern
  const isHigherScoreBetter = (thresholds: CalcThreshold[] | ToolThreshold[]) => {
    if (thresholds.length < 2) return false;
    // Check if first threshold has red color (indicating low score is bad)
    const firstColor = (thresholds[0] as CalcThreshold).color;
    if (!firstColor) return false;
    return firstColor === "#f44336" || firstColor === "#ef5350";
  };

  const handleTabChange = (tab: TabKey) => {
    if (tab === "tools") {
      // Reset skåringsverktøyvisning når fanen velges
      setActiveToolId("");
      setActiveCalcId("");
      setAnswers({});
      setManualScore(null);
      setCalcInputs({});
      setCalcTab("date");
      setSearchQuery("");
      setShowSearch(false);
    }
    if (tab !== "resources") {
      setActiveSpecialty(null);
    }
    if (tab !== "patientinfo") {
      setActivePatientInfoSpecialty(null);
    }
    setActiveTab(tab);
  };

  // The logo in the top bar leads back to Lenker, also when the start page is already open.
  const handleTabChangeRef = useRef(handleTabChange);
  handleTabChangeRef.current = handleTabChange;
  useEffect(() => {
    const goStart = () => {
      setFocusedItemId(null);
      handleTabChangeRef.current("guides");
    };
    window.addEventListener(GO_START_EVENT, goStart);
    return () => window.removeEventListener(GO_START_EVENT, goStart);
  }, []);

  const searchIndex = useMemo<SearchEntry[]>(() => {
    const entries: SearchEntry[] = [];

    sortedTools.forEach((tool) => {
      entries.push({
        id: `tool-${tool.id}`,
        tabKey: "tools",
        title: tool.name,
        description: tool.description,
        tags: [],
        action: () => {
          handleTabChange("tools");
          handleToolChange(tool.id);
        }
      });
    });

    sortedCalcs.forEach((calc) => {
      entries.push({
        id: `calc-${calc.id}`,
        tabKey: "tools",
        title: calc.name,
        description: calc.description,
        tags: [],
        action: () => {
          handleTabChange("tools");
          handleCalcChange(calc.id);
        }
      });
    });

    defaultLinkBoxes.forEach((box) => {
      box.items.forEach((item) => {
        entries.push({
          id: `link-${item.id}`,
          tabKey: "guides",
          title: item.label,
          description: box.title,
          tags: [box.title],
          action: () => {
            handleTabChange("guides");
            window.open(skjemaHref(item.url), "_blank", "noopener,noreferrer");
          }
        });
      });
    });

    utredningsverktoySubcategories.forEach((subcategory) => {
      subcategory.items.forEach((item) => {
        if (item.variants && item.variants.length > 0) {
          item.variants.forEach((variant) => {
            entries.push({
              id: `resource-${subcategory.title}-${item.title}-${variant.label}`,
              tabKey: "resources",
              title: `${item.title} – ${variant.label}`,
              description: item.description,
              tags: [subcategory.title],
              action: () => {
                handleTabChange("resources");
                setActiveSpecialty(subcategory.title);
                window.open(skjemaHref(variant.url), "_blank", "noopener,noreferrer");
              }
            });
          });
          return;
        }
        entries.push({
          id: `resource-${subcategory.title}-${item.title}`,
          tabKey: "resources",
          title: item.title,
          description: item.description,
          tags: [subcategory.title],
          action: () => {
            handleTabChange("resources");
            setActiveSpecialty(subcategory.title);
            if (item.url !== "#") {
              window.open(skjemaHref(item.url), "_blank", "noopener,noreferrer");
            }
          }
        });
      });
    });

    patientInfoSubcategories.forEach((subcategory) => {
      subcategory.items.forEach((item) => {
        if (item.variants && item.variants.length > 0) {
          item.variants.forEach((variant) => {
            entries.push({
              id: `patientinfo-${subcategory.title}-${item.title}-${variant.label}`,
              tabKey: "patientinfo",
              title: `${item.title} – ${variant.label}`,
              description: item.description,
              tags: [subcategory.title],
              action: () => {
                handleTabChange("patientinfo");
                setActivePatientInfoSpecialty(subcategory.title);
                window.open(skjemaHref(variant.url), "_blank", "noopener,noreferrer");
              }
            });
          });
          return;
        }
        entries.push({
          id: `patientinfo-${subcategory.title}-${item.title}`,
          tabKey: "patientinfo",
          title: item.title,
          description: item.description,
          tags: [subcategory.title],
          action: () => {
            handleTabChange("patientinfo");
            setActivePatientInfoSpecialty(subcategory.title);
            if (item.url !== "#") {
              window.open(skjemaHref(item.url), "_blank", "noopener,noreferrer");
            }
          }
        });
      });
    });

    overviewCategories.forEach((category) => {
      category.items.forEach((item) => {
        entries.push({
          id: `overview-${category.title}-${item.title}`,
          tabKey: "overviews",
          title: item.title,
          description: item.description,
          tags: [category.title],
          action: () => {
            handleTabChange("overviews");
            if (item.url !== "#") {
              window.open(skjemaHref(item.url), "_blank", "noopener,noreferrer");
            }
          }
        });
      });
    });

    TELEFONRAD.forEach((rad) => {
      entries.push({
        id: `telefonrad-${rad.id}`,
        tabKey: "helsesekretaer",
        title: rad.title,
        description: "Telefonråd med takst og taksttekst",
        tags: [rad.category, ...rad.keywords],
        action: () => {
          setFocusedItemId(rad.id);
          handleTabChange("helsesekretaer");
        }
      });
    });

    KASUISTIKKER.forEach((kasus) => {
      const section = KASUISTIKK_SECTIONS.find((s) => s.id === kasus.section)?.label ?? "";
      entries.push({
        id: `kasus-${kasus.id}`,
        tabKey: "kasuistikker",
        title: kasus.title,
        description: `Kasuistikk, ${section.toLowerCase()}`,
        tags: [section, ...kasus.tags],
        action: () => {
          setFocusedItemId(kasus.id);
          handleTabChange("kasuistikker");
        }
      });
    });

    return entries;
  }, [sortedTools, sortedCalcs, utredningsverktoySubcategories, patientInfoSubcategories, overviewCategories]);

  const normalizeSearchText = (value: string) =>
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

  const searchResults = useMemo(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return [];
    const words = normalizeSearchText(trimmed).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];

    return searchIndex.filter((entry) => {
      const haystack = normalizeSearchText([entry.title, entry.description ?? "", ...entry.tags].join(" "));
      return words.every((word) => haystack.includes(word));
    });
  }, [searchIndex, searchQuery]);

  const groupedSearchResults = useMemo(() => {
    const groups = new Map<TabKey, SearchEntry[]>();
    searchResults.forEach((entry) => {
      if (!groups.has(entry.tabKey)) groups.set(entry.tabKey, []);
      groups.get(entry.tabKey)!.push(entry);
    });
    return tabOrder
      .filter((tabKey) => groups.has(tabKey))
      .map((tabKey) => ({ tabKey, label: tabs[tabKey], items: groups.get(tabKey)! }));
  }, [searchResults]);

  const handleSelectSearchResult = (entry: SearchEntry) => {
    entry.action();
    setSearchQuery("");
    setShowSearch(false);
  };

  const handleSearchInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && searchResults.length > 0) {
      handleSelectSearchResult(searchResults[0]);
    }
    if (event.key === "Escape") {
      setSearchQuery("");
      setShowSearch(false);
    }
  };

  const handleCopySpecialCalculatorText = () => {
    if (calcTab === "date") {
      if (dateCalcSeriesEnabled && dateCalcSeriesResults.length > 0) {
        handleCopy(dateCalcSeriesResults.map((result) => result.dateText).join("\n"));
        return;
      }
      if (!dateCalcResult) return;
      handleCopy(dateCalcResult.dateText);
      return;
    }

    if (calcTab === "med") {
      const messages: string[] = [];
      if (copyToJournal && medJournalMessage) messages.push(medJournalMessage);
      if (generatePatientMessage && medPatientMessage) messages.push(medPatientMessage);
      if (messages.length === 0 && medJournalMessage) messages.push(medJournalMessage);
      if (messages.length > 0) {
        handleCopy(messages.join("\n\n"));
      }
      return;
    }

    if (calcTab === "tapering") {
      if (!avgUsageResult || "error" in avgUsageResult) return;
      handleCopy(`Gjennomsnittlig daglig forbruk: ${avgUsageResult.daily.toFixed(2)} enheter per dag over ${avgUsageResult.daySpan} dager.`);
      return;
    }

    if (calcTab === "pregnancy") {
      if (!pregnancyReferralText.trim()) return;
      handleCopy(pregnancyReferralText);
    }
  };

  return (
    <section className={`tool-section ${noSectionBackground ? "" : "section"}`}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="row tool-actions">
          <button
            className={`tool-action ${showSearch ? "active" : ""}`}
            onClick={() => setShowSearch(!showSearch)}
            type="button"
            title="Søk"
          >
            <span aria-hidden="true" style={{ display: "inline-flex" }}>
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.6" />
                <path d="M11 11L14.5 14.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </span>
            <span>Søk</span>
          </button>
          <div className="tabbar" role="tablist">
            {(moreShown ? [...mainTabs, ...moreTabs] : mainTabs).map((tabKey) => (
              <button key={tabKey} type="button" className={`tab ${activeTab === tabKey ? "active" : ""}`} onClick={() => { setFocusedItemId(null); handleTabChange(tabKey); }} role="tab" aria-selected={activeTab === tabKey}>{tabs[tabKey]}</button>
            ))}
            {!moreTabs.includes(activeTab) && (
              <button type="button" className="tab tab-more" aria-expanded={moreShown} onClick={() => setMoreOpen((o) => !o)}>
                {moreShown ? "Færre" : "Mer"}
              </button>
            )}
          </div>
        </div>
      </div>
      {showSearch && (
        <div className="tool-search">
          <div className="tool-search-input-wrap">
            <input
              className="tool-search-input"
              type="text"
              placeholder="Søk etter navn, beskrivelse eller kategori..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchInputKeyDown}
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                className="tool-search-clear"
                onClick={() => setSearchQuery("")}
                aria-label="Tøm søkefelt"
                title="Tøm søkefelt"
              >
                ✕
              </button>
            )}
          </div>
          {searchQuery.trim() && (
            <div className="tool-search-dropdown">
              {groupedSearchResults.length === 0 ? (
                <div className="tool-search-empty">Ingen treff for &quot;{searchQuery.trim()}&quot;</div>
              ) : (
                groupedSearchResults.map((group) => (
                  <div key={group.tabKey} className="tool-search-group">
                    <div className="tool-search-group-title">{group.label}</div>
                    {group.items.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        className="tool-search-result"
                        onClick={() => handleSelectSearchResult(entry)}
                      >
                        <span className="tool-search-result-title">{entry.title}</span>
                        {entry.description && (
                          <span className="tool-search-result-desc">{entry.description}</span>
                        )}
                      </button>
                    ))}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === "tools" && (
        <div style={{ marginTop: 20 }}>
          {!activeTool && !activeCalc && !activeSpecialCalcTab ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 14
              }}
            >
              {visibleScoringSections.map((section) => (
                <div
                  key={section.boxId}
                  style={{
                    border: '1px solid var(--border-soft)',
                    borderRadius: 12,
                    padding: 12,
                    background: 'var(--surface-2)',
                    minHeight: 180
                  }}
                >
                  <h3 style={{ margin: '0 0 10px 0', fontSize: 18, fontWeight: 700 }}>{section.title}</h3>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {section.items.map((item) => {
                      const isExternal = item.url.startsWith("http");
                      const buttonStyle: CSSProperties = {
                        display: 'block',
                        textAlign: 'left',
                        width: '100%',
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                        background: 'var(--panel)',
                        padding: '10px 14px',
                        fontSize: 13,
                        fontWeight: 600,
                        color: 'var(--heading)',
                        cursor: 'pointer',
                        textDecoration: 'none'
                      };
                      const handleClick = () => trackOpen({ contentId: item.contentId });
                      return (
                        <div key={item.contentId}>
                          {isExternal ? (
                            <a
                              href={skjemaHref(item.url, item.label)}
                              target="_blank"
                              rel="noreferrer"
                              onClick={handleClick}
                              style={buttonStyle}
                            >
                              {item.label}
                            </a>
                          ) : (
                            <Link href={item.url} onClick={handleClick} style={buttonStyle}>
                              {item.label}
                            </Link>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
          <div className="form-section">
            {activeTool ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: 20 }}>{activeTool.name}</h2>
                    {activeTool.indication && (
                      <HeadingToggleButton active={showIndication} onClick={handleToggleIndication} label="🎯 Indikasjon" />
                    )}
                    {activeTool.aboutTest && (
                      <HeadingToggleButton active={showAboutTest} onClick={handleToggleAboutTest} label="ℹ️ Om testen" />
                    )}
                  </div>
                </div>
                {activeTool.indication && showIndication && (
                  <HeadingInfoBox>{activeTool.indication}</HeadingInfoBox>
                )}
                {activeTool.aboutTest && showAboutTest && (
                  <HeadingInfoBox>{activeTool.aboutTest}</HeadingInfoBox>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  {activePdfOptions.length > 0 && (
                    <>
                      {activePdfOptions.map((option) => (
                        <a
                          key={`${activeTool.id}-${option.url}`}
                          href={skjemaHref(option.url, `${activeDisplayName} – ${option.label}`)}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            padding: '5px 10px',
                            background: 'var(--primary)',
                            color: 'white',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            textDecoration: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                            transition: 'all 0.2s ease'
                          }}
                          onMouseOver={(e) => e.currentTarget.style.background = 'var(--primary-light)'}
                          onMouseOut={(e) => e.currentTarget.style.background = 'var(--primary)'}
                        >
                          📄 {option.label}
                        </a>
                      ))}
                      <button
                        type="button"
                        onClick={() => handlePrint(activePdfOptions[0].url)}
                        style={{
                          padding: '5px 10px',
                          background: '#059669',
                          color: 'white',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                          transition: 'all 0.2s ease'
                        }}
                        onMouseOver={(e) => e.currentTarget.style.background = '#10b981'}
                        onMouseOut={(e) => e.currentTarget.style.background = '#059669'}
                      >
                        🖶️ Skriv ut
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyHelsenorgeMessage}
                        style={{
                          padding: '5px 10px',
                          background: '#ea580c',
                          color: 'white',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                          transition: 'all 0.2s ease'
                        }}
                        onMouseOver={(e) => e.currentTarget.style.background = '#f97316'}
                        onMouseOut={(e) => e.currentTarget.style.background = '#ea580c'}
                      >
                        📋 Helsenorge melding
                      </button>
                    </>
                  )}
                </div>
                <div style={{ marginTop: 12, maxWidth: 1200 }}>
                  {activeTool.questions.map((q, i) => {
                    const prevPart = i > 0 ? activeTool.questions[i - 1].part : undefined;
                    const showPartHeader = q.part && q.part !== prevPart;
                    return (
                    <div key={q.id}>
                      {showPartHeader && (
                        <div style={{
                          marginTop: i > 0 ? 28 : 4,
                          marginBottom: 14,
                          paddingBottom: 6,
                          borderBottom: '2px solid var(--border-soft)'
                        }}>
                          <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--primary)', margin: 0 }}>
                            Del {q.part!.toUpperCase()}
                          </h3>
                        </div>
                      )}
                    <div style={{ marginBottom: 20 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>{i + 1}. {q.text}</div>
                      <div
                        style={activeTool.id === 'ciwa-ar' ? {
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 8,
                          width: '100%'
                        } : {
                          display: 'flex',
                          flexWrap: 'nowrap',
                          gap: 8,
                          width: '100%',
                          overflowX: 'auto',
                          paddingBottom: 8
                        }}
                      >
                        {q.options.map((o, oi) => {
                          const isActive = answers[q.id]?.optionIndex === oi;
                          return (
                            <button
                              key={o.label}
                              type="button"
                              onClick={() => handleAnswerChange(q.id, o.score, oi)}
                              style={{
                                padding: '8px 12px',
                                border: isActive ? '2px solid var(--primary)' : '1px solid var(--border)',
                                background: isActive ? 'var(--primary)' : 'var(--panel)',
                                color: isActive ? 'var(--primary-text)' : 'var(--text)',
                                fontWeight: isActive ? 600 : 400,
                                borderRadius: 6,
                                cursor: 'pointer',
                                fontSize: 12,
                                textAlign: 'center',
                                transition: 'all 0.2s ease',
                                boxShadow: isActive ? '0 2px 8px rgba(var(--primary-rgb), 0.25)' : 'none',
                                flex: activeTool.id === 'ciwa-ar' ? '0 1 auto' : '1 1 auto',
                                minWidth: 'fit-content',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {o.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    </div>
                    );
                  })}
                </div>

                {/* Visual score indicator - always show for scoring tools */}
                {activeTool && (
                  <div style={{ margin: '20px 0' }}>
                    <div
                      ref={scoreBarRef}
                      onPointerDown={handleScoreBarPointerDown}
                      style={{
                        width: '100%',
                        height: '32px',
                        background: isHigherScoreBetter(activeTool.thresholds)
                          ? 'linear-gradient(to right, #f44336 0%, #ff9800 50%, #4caf50 100%)'
                          : 'linear-gradient(to right, #4caf50 0%, #ff9800 50%, #f44336 100%)',
                        borderRadius: '16px',
                        position: 'relative',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                        cursor: 'pointer',
                        touchAction: 'none'
                      }}>
                      <div style={{
                        position: 'absolute',
                        left: `${scoreSummary ? (scoreSummary.totalScore / scoreSummary.maxScore) * 100 : 0}%`,
                        top: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: '24px',
                        height: '24px',
                        borderRadius: '50%',
                        background: 'var(--panel)',
                        border: `4px solid ${scoreSummary?.thresholdColor ?? 'var(--faint)'}`,
                        boxShadow: '0 3px 8px rgba(0,0,0,0.25)',
                        zIndex: 2,
                        transition: 'all 0.3s ease',
                        cursor: 'grab',
                        pointerEvents: 'none'
                      }} />
                    </div>
                    <div style={{ 
                      display: 'flex', 
                      justifyContent: 'space-between', 
                      marginTop: '8px',
                      fontSize: '13px',
                      color: 'var(--muted)',
                      fontWeight: 500
                    }}>
                      <span>0</span>
                      <span style={{ fontWeight: 600, color: 'var(--text)' }}>
                        {scoreSummary ? `${scoreSummary.totalScore} / ${scoreSummary.maxScore}` : '0 / 0'}
                      </span>
                      <span>{scoreSummary?.maxScore ?? 0}</span>
                    </div>
                  </div>
                )}
                
                {scoreSummary && activeTool && (
                  <div style={{ marginTop: 12 }}>
                    <div className="summary" style={{ marginTop: 0 }}>
                      <div style={{ fontWeight: 700 }}>Oppsummering</div>
                    
                    {/* Visual score indicator */}
                    <div style={{ margin: '16px 0', display: 'none' }}>
                      <div style={{
                        width: '100%',
                        height: '32px',
                        background: isHigherScoreBetter(activeTool.thresholds)
                          ? 'linear-gradient(to right, #f44336 0%, #ff9800 50%, #4caf50 100%)'
                          : 'linear-gradient(to right, #4caf50 0%, #ff9800 50%, #f44336 100%)',
                        borderRadius: '16px',
                        position: 'relative',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
                      }}>
                        <div style={{
                          position: 'absolute',
                          left: `${(scoreSummary.totalScore / scoreSummary.maxScore) * 100}%`,
                          top: '50%',
                          transform: 'translate(-50%, -50%)',
                          width: '24px',
                          height: '24px',
                          borderRadius: '50%',
                          background: 'var(--panel)',
                          border: `4px solid ${scoreSummary.thresholdColor}`,
                          boxShadow: '0 3px 8px rgba(0,0,0,0.25)',
                          zIndex: 2,
                          transition: 'all 0.3s ease'
                        }} />
                      </div>
                      <div style={{ 
                        display: 'flex', 
                        justifyContent: 'space-between', 
                        marginTop: '8px',
                        fontSize: '13px',
                        color: 'var(--muted)',
                        fontWeight: 500
                      }}>
                        <span>0</span>
                        <span style={{ fontWeight: 600, color: 'var(--text)' }}>
                          {scoreSummary.totalScore} / {scoreSummary.maxScore}
                        </span>
                        <span>{scoreSummary.maxScore}</span>
                      </div>
                    </div>

                      <p>{summaryText}</p>
                      <div className="row" style={{ marginTop: 12 }}>
                        <button type="button" className="button primary" onClick={() => handleCopy(summaryText)}>Kopier totalskår</button>
                        <button type="button" className="button primary" onClick={() => handleCopy(detailedSummaryText)}>Kopier svar og totalskår</button>
                        {((activeTool.advice && activeTool.advice.length > 0) || activeTool.nextStepPlaceholder) && (
                          <button
                            type="button"
                            onClick={() => setShowAdvice(!showAdvice)}
                            style={{
                              padding: '5px 10px',
                              background: showAdvice ? 'var(--primary)' : 'var(--primary-light)',
                              color: 'white',
                              borderRadius: 6,
                              fontSize: 12,
                              fontWeight: 600,
                              border: 'none',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                              transition: 'all 0.2s ease'
                            }}
                          >
                            📋 Neste steg
                          </button>
                        )}
                      </div>
                      <span className="badge" style={{ marginTop: 8 }}>{copyState || "Klar til kopiering"}</span>
                      {(!activeTool.advice || activeTool.advice.length === 0) && activeTool.nextStepPlaceholder && showAdvice && (
                        <div style={{
                          marginTop: 16,
                          padding: 16,
                          background: 'var(--panel)',
                          border: '1px solid var(--border)',
                          borderLeft: `4px solid ${scoreSummary.thresholdColor}`,
                          borderRadius: 8
                        }}>
                          <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 10 }}>NESTE STEG</div>
                          <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)' }}>{activeTool.nextStepPlaceholder}</div>
                        </div>
                      )}
                      {activeTool.advice && activeTool.advice.length > 0 && showAdvice && (
                        <div style={{
                          marginTop: 16,
                          padding: 16,
                          background: 'var(--panel)',
                          border: '1px solid var(--border)',
                          borderLeft: `4px solid ${scoreSummary.thresholdColor}`,
                          borderRadius: 8
                        }}>
                          <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 10 }}>NESTE STEG</div>
                          {activeTool.advice.map((group, gi) => {
                            const isActiveGroup = !!group.tier && group.tier === activeScoreTier;
                            return (
                            <div key={gi} style={{
                              marginBottom: gi < activeTool.advice!.length - 1 ? 10 : 0,
                              padding: isActiveGroup ? 8 : 0,
                              borderRadius: isActiveGroup ? 6 : 0,
                              background: isActiveGroup ? 'var(--primary-bg)' : 'transparent',
                              borderLeft: isActiveGroup ? '3px solid var(--primary)' : 'none'
                            }}>
                              {group.title && <div style={{ fontWeight: isActiveGroup ? 700 : 600, fontSize: 13.5, marginBottom: 4, color: isActiveGroup ? 'var(--primary)' : 'var(--text)' }}>{group.title}</div>}
                              {group.table && (
                                <div style={{ overflowX: 'auto', marginBottom: group.items.length > 0 ? 8 : 0 }}>
                                  <table style={{ borderCollapse: 'collapse', fontSize: 13.5, minWidth: 260 }}>
                                    <thead>
                                      <tr>
                                        {group.table.headers.map((h, hi) => (
                                          <th key={hi} style={{ textAlign: 'left', padding: '4px 16px 4px 0', borderBottom: '2px solid var(--border-soft)', color: 'var(--text)' }}>{h}</th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {group.table.rows.map((row, ri) => (
                                        <tr key={ri}>
                                          {row.map((cell, ci) => (
                                            <td key={ci} style={{ padding: '4px 16px 4px 0', borderBottom: '1px solid var(--surface-4)', color: 'var(--text)' }}>{cell}</td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                              {group.items.length > 0 && (
                                <ul style={{ margin: 0, paddingLeft: 20 }}>
                                  {group.items.map((item, ii) => (
                                    <li key={ii} style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--text)' }}>{item}</li>
                                  ))}
                                </ul>
                              )}
                              {group.links && group.links.length > 0 && (
                                <ul style={{ margin: 0, paddingLeft: 20 }}>
                                  {group.links.map((link, li) => (
                                    <li key={li} style={{ fontSize: 13.5, lineHeight: 1.5 }}>
                                      {link.url ? (
                                        <a href={skjemaHref(link.url, link.label)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                                          {link.label}
                                        </a>
                                      ) : link.calcId ? (
                                        <button
                                          type="button"
                                          onClick={() => handleCalcChange(link.calcId!)}
                                          style={{
                                            background: 'none',
                                            border: 'none',
                                            padding: 0,
                                            color: 'var(--primary)',
                                            fontWeight: 600,
                                            fontSize: 13.5,
                                            cursor: 'pointer',
                                            textDecoration: 'underline'
                                          }}
                                        >
                                          {link.label}
                                        </button>
                                      ) : (
                                        link.label
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : activeSpecialCalcTab ? (
              <div>
                <div className="calc-toggle" style={{ marginBottom: 20 }}>
                  {(["date", "med", "tapering", "pregnancy"] as SpecialCalcTab[]).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      className={`calc-toggle-button ${calcTab === tab ? "active" : ""}`}
                      onClick={() => setCalcTab(tab)}
                    >
                      {specialCalcTabTitle[tab]}
                    </button>
                  ))}
                </div>

                {calcTab === "date" && (
                  <div className="calc-grid calc-grid-single">
                    <section className="calc-card">
                      <div className="calc-card-header">
                        <h3>Datokalkulator</h3>
                        <p>Regn ut datoer frem eller tilbake i tid.</p>
                      </div>
                      <div className="calc-form">
                        <div className="calc-field">
                          <label>Startdato</label>
                          <div className="calc-field-stack">
                            <DatePickerField value={dateCalcStart} onChange={setDateCalcStart} ariaLabel="Velg startdato" />
                          </div>
                        </div>
                        <div className="calc-field">
                          <label>Retning</label>
                          <div className="calc-toggle">
                            <button type="button" className={`calc-toggle-button ${dateCalcDirection === "forward" ? "active" : ""}`} onClick={() => setDateCalcDirection("forward")}>Frem</button>
                            <button type="button" className={`calc-toggle-button ${dateCalcDirection === "backward" ? "active" : ""}`} onClick={() => setDateCalcDirection("backward")}>Tilbake</button>
                          </div>
                        </div>
                        <div className="calc-field">
                          <label>Hurtigvalg</label>
                          <div className="calc-quick">
                            {[
                              { label: "1u", value: 1, unit: "week" },
                              { label: "2u", value: 2, unit: "week" },
                              { label: "3u", value: 3, unit: "week" },
                              { label: "4u", value: 4, unit: "week" },
                              { label: "6u", value: 6, unit: "week" },
                              { label: "8u", value: 8, unit: "week" },
                              { label: "3m", value: 3, unit: "month" }
                            ].map((quick) => (
                              <button
                                key={quick.label}
                                type="button"
                                className="calc-quick-button"
                                onClick={() => {
                                  const unitCode = quick.unit === "week" ? "u" : "m";
                                  setDateCalcInline(`${quick.value}${unitCode}`);
                                }}
                              >
                                {quick.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="calc-field">
                          <label>En-linje</label>
                          <input
                            type="text"
                            className="calc-input"
                            placeholder="14d, 6u, 3m, 1år"
                            value={dateCalcInline}
                            onChange={(e) => setDateCalcInline(e.target.value)}
                          />
                          <div className="calc-help">Skriv: 14d, 6u, 3m, 1år – eller kombiner som 1m 5d. Bruk +/− for retning.</div>
                          {dateCalcInline.trim() && !dateCalcInlineParsed && (
                            <div className="calc-error">Ugyldig uttrykk. Bruk f.eks. 14d, +3m eller -1år.</div>
                          )}
                          <button
                            type="button"
                            className="button calc-inline-button"
                            onClick={() => {
                              setDateCalcInline("");
                              setDateCalcStart(getTodayIso());
                            }}
                          >
                            Nullstill
                          </button>
                        </div>
                        <div className="calc-field">
                          <label>Serie</label>
                          <div className="calc-series-toggle">
                            <label className="pregnancy-checkbox-label">
                              <input
                                type="checkbox"
                                checked={dateCalcSeriesEnabled}
                                onChange={(e) => setDateCalcSeriesEnabled(e.target.checked)}
                              />
                              Lag serie
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={52}
                              className="calc-input calc-series-count"
                              value={dateCalcSeriesCount}
                              disabled={!dateCalcSeriesEnabled}
                              onChange={(e) => setDateCalcSeriesCount(e.target.value)}
                              aria-label="Antall i serie"
                            />
                          </div>
                          <div className="calc-help">Gjentar intervallet valgt over. F.eks. 2u med serie 3 gir datoer etter 2, 4 og 6 uker.</div>
                        </div>
                      </div>
                      <div className="calc-output">
                        <div className="calc-output-title">Resultat</div>
                        <div className="calc-output-main">
                          {dateCalcResult ? dateCalcResult.dateText : "Angi verdier for å se resultat."}
                        </div>
                        {dateCalcResult && (
                          <div className="calc-output-meta">
                            <span>{dateCalcResult.weekday}</span>
                            <span>Uke {dateCalcResult.weekNumber}</span>
                            <span>{`${dateCalcResult.dayDiff >= 0 ? "+" : ""}${dateCalcResult.dayDiff} dager`}</span>
                          </div>
                        )}
                        {dateCalcSeriesEnabled && dateCalcSeriesResults.length > 0 && (
                          <div className="calc-series-list">
                            {dateCalcSeriesResults.map((result, index) => (
                              <div key={index} className="calc-series-item">
                                <span>{index + 1}. gang</span>
                                <strong>{result.dateText}</strong>
                                <span>{result.weekday}, uke {result.weekNumber}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="calc-output-actions">
                          <button type="button" className="button primary" disabled={!dateCalcResult} onClick={handleCopySpecialCalculatorText}>Kopier</button>
                          <span className="badge">{copyState || "Klar til kopiering"}</span>
                        </div>
                      </div>
                    </section>
                  </div>
                )}

                {calcTab === "med" && (
                  <div className="calc-grid calc-grid-single">
                    <section className="calc-card">
                      <div className="calc-card-header">
                        <h3>Legemiddelberegner</h3>
                        <p>Nyttige utregninger i forbindelse med legemiddelutskrivelse.</p>
                      </div>
                      <div className="calc-subgrid">
                        <div className="calc-subcard">
                          <div className="calc-subtitle">Reseptvarighet</div>
                          <div className="calc-subdescription">Regn ut hvor lenge resepten varer med anbefalt bruk</div>
                          <div className="calc-form">
                            <div className="calc-field">
                              <label>Utleveringsdato</label>
                              <div className="calc-field-stack">
                                <DatePickerField value={medStartDate} onChange={setMedStartDate} ariaLabel="Velg dato utlevert" />
                              </div>
                            </div>
                            <div className="calc-field">
                              <label>Antall tabletter foreskrevet</label>
                              <div data-med-units-picker="true" style={{ position: "relative" }}>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  className="calc-input"
                                  value={medUnits}
                                  onChange={(e) => setMedUnits(e.target.value)}
                                  onFocus={(e) => e.currentTarget.select()}
                                  onClick={(e) => e.currentTarget.select()}
                                  style={{ paddingRight: 40 }}
                                />
                                <button
                                  type="button"
                                  aria-label="Vis forslag til antall tabletter"
                                  onClick={() => setShowMedUnitsPicker((prev) => !prev)}
                                  style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: "none", background: "transparent", color: "var(--muted)", fontSize: 14, cursor: "pointer", padding: "4px 6px", lineHeight: 1 }}
                                >
                                  ▾
                                </button>
                                {showMedUnitsPicker && (
                                  <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, border: "1px solid rgba(221, 227, 238, 0.9)", borderRadius: 10, background: "var(--panel)", boxShadow: "0 10px 20px rgba(var(--shade-rgb), 0.12)", padding: 6, display: "grid", gap: 4, zIndex: 15 }}>
                                    {["5", "10", "15", "20", "25", "50", "100"].map((option) => (
                                      <button
                                        key={option}
                                        type="button"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => { setMedUnits(option); setShowMedUnitsPicker(false); }}
                                        style={{ border: "none", background: medUnits === option ? "var(--surface-4)" : "transparent", borderRadius: 8, padding: "8px 10px", textAlign: "left", cursor: "pointer", fontSize: 14, color: "var(--heading)" }}
                                      >
                                        {option}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="calc-field">
                              <label>Dosering (antall tabletter per dag)</label>
                              <input type="text" inputMode="decimal" className="calc-input" value={medDosePerDay} onChange={(e) => setMedDosePerDay(e.target.value)} onFocus={(e) => e.currentTarget.select()} onClick={(e) => e.currentTarget.select()} />
                            </div>
                          </div>
                          <div className="calc-output">
                            <div className="calc-output-title">Resultat</div>
                            <div className="calc-output-main">
                              {medDurationResult ? `Skal minst vare til: ${medDurationResult.endDateText} (Uke ${isoWeekNumber(medDurationResult.endDate)} ${medDurationResult.endDate.getUTCFullYear()})` : "Angi verdier for å se resultat."}
                            </div>
                            {medDurationResult && (
                              <div className="calc-output-meta">
                                <span>Varighet: {medDurationResult.durationDays} dager</span>
                              </div>
                            )}
                            <div className="calc-field">
                              <label className="pregnancy-checkbox-label">
                                <input
                                  type="checkbox"
                                  checked={copyToJournal}
                                  onChange={(e) => { const checked = e.target.checked; setCopyToJournal(checked); if (checked) setGeneratePatientMessage(false); }}
                                />
                                Kopier til journal.
                              </label>
                            </div>
                            <div className="calc-field">
                              <label className="pregnancy-checkbox-label">
                                <input
                                  type="checkbox"
                                  checked={generatePatientMessage}
                                  onChange={(e) => { const checked = e.target.checked; setGeneratePatientMessage(checked); if (checked) setCopyToJournal(false); }}
                                />
                                Generer melding til pasient.
                              </label>
                            </div>
                            <div className="calc-output-actions">
                              <button type="button" className="button primary" disabled={!medDurationResult} onClick={handleCopySpecialCalculatorText}>Kopier</button>
                              <span className="badge">{copyState || "Klar til kopiering"}</span>
                            </div>
                          </div>
                        </div>

                        <div className="calc-subcard">
                          <div className="calc-subtitle">Gjennomsnittsforbruk</div>
                          <div className="calc-subdescription">Regn ut gjennomsnittforbruk av legemiddel mellom to datoer</div>
                          <div className="calc-form">
                            <div className="calc-field">
                              <label>Dato</label>
                              <div className="calc-field-stack">
                                <DatePickerField value={avgPrevDate} onChange={setAvgPrevDate} ariaLabel="Velg forrige uthentingsdato" />
                              </div>
                            </div>
                            <div className="calc-field">
                              <label>Antall tabletter foreskrevet</label>
                              <div data-avg-units-picker="true" style={{ position: "relative" }}>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  className="calc-input"
                                  value={avgPrevUnits}
                                  onChange={(e) => setAvgPrevUnits(e.target.value)}
                                  onFocus={(e) => e.currentTarget.select()}
                                  onClick={(e) => e.currentTarget.select()}
                                  placeholder="Antall tabletter"
                                  style={{ paddingRight: 40 }}
                                />
                                <button
                                  type="button"
                                  aria-label="Vis forslag til antall tabletter"
                                  onClick={() => setShowAvgUnitsPicker((prev) => !prev)}
                                  style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: "none", background: "transparent", color: "var(--muted)", fontSize: 14, cursor: "pointer", padding: "4px 6px", lineHeight: 1 }}
                                >
                                  ▾
                                </button>
                                {showAvgUnitsPicker && (
                                  <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, border: "1px solid rgba(221, 227, 238, 0.9)", borderRadius: 10, background: "var(--panel)", boxShadow: "0 10px 20px rgba(var(--shade-rgb), 0.12)", padding: 6, display: "grid", gap: 4, zIndex: 15 }}>
                                    {["5", "10", "15", "20", "25", "50", "100"].map((option) => (
                                      <button
                                        key={option}
                                        type="button"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => { setAvgPrevUnits(option); setShowAvgUnitsPicker(false); }}
                                        style={{ border: "none", background: avgPrevUnits === option ? "var(--surface-4)" : "transparent", borderRadius: 8, padding: "8px 10px", textAlign: "left", cursor: "pointer", fontSize: 14, color: "var(--heading)" }}
                                      >
                                        {option}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="calc-field">
                              <label>Neste uthenting</label>
                              <div className="calc-field-stack">
                                <DatePickerField value={avgNextDate} onChange={setAvgNextDate} ariaLabel="Velg neste uthentingsdato" />
                              </div>
                            </div>
                          </div>
                          <div className="calc-output">
                            <div className="calc-output-title">Resultat</div>
                            {avgUsageResult && "error" in avgUsageResult ? (
                              <div className="calc-error">{avgUsageResult.error}</div>
                            ) : (
                              <div className="calc-output-main">
                                {avgUsageResult ? `Snittforbruk: ${avgUsageResult.daily.toFixed(1)} enheter/dag` : "Angi verdier for å se resultat."}
                              </div>
                            )}
                            <div className="calc-output-actions">
                              <button
                                type="button"
                                className="button primary"
                                disabled={!avgUsageResult || "error" in avgUsageResult}
                                onClick={() => {
                                  if (!avgUsageResult || "error" in avgUsageResult) return;
                                  handleCopy(`Snittforbruk: ${avgUsageResult.daily.toFixed(1)} enheter/dag.`);
                                }}
                              >
                                Kopier
                              </button>
                              <span className="badge">{copyState || "Klar til kopiering"}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </section>
                  </div>
                )}

                {calcTab === "tapering" && (
                  <div className="calc-grid calc-grid-single">
                    <section className="calc-card">
                      <div className="calc-card-header">
                        <h3>Nedtrappingsplan</h3>
                        <p>Regn ut gjennomsnittforbruk av legemiddel mellom to uttak.</p>
                      </div>
                      <div className="calc-form">
                        <div className="calc-field">
                          <label>Forrige uttak</label>
                          <div className="calc-field-stack">
                            <DatePickerField value={avgPrevDate} onChange={setAvgPrevDate} ariaLabel="Velg dato for forrige uttak" />
                          </div>
                        </div>
                        <div className="calc-field">
                          <label>Neste uttak</label>
                          <div className="calc-field-stack">
                            <DatePickerField value={avgNextDate} onChange={setAvgNextDate} ariaLabel="Velg dato for neste uttak" />
                          </div>
                        </div>
                        <div className="calc-field">
                          <label>Forrige antall enheter</label>
                          <input type="text" inputMode="numeric" className="calc-input" value={avgPrevUnits} onChange={(e) => setAvgPrevUnits(e.target.value)} placeholder="f.eks. 100" />
                        </div>
                      </div>
                      <div className="calc-output">
                        <div className="calc-output-title">Resultat</div>
                        {avgUsageResult && "error" in avgUsageResult ? (
                          <div className="calc-error">{avgUsageResult.error}</div>
                        ) : (
                          <div className="calc-output-main">
                            {avgUsageResult ? `Gjennomsnittlig daglig forbruk: ${avgUsageResult.daily.toFixed(2)}` : "Angi verdier for å se resultat."}
                          </div>
                        )}
                        {avgUsageResult && !("error" in avgUsageResult) && (
                          <div className="calc-output-meta">
                            <span>Antall dager mellom uttak: {avgUsageResult.daySpan}</span>
                          </div>
                        )}
                        <div className="calc-output-actions">
                          <button type="button" className="button primary" disabled={!avgUsageResult || "error" in avgUsageResult} onClick={handleCopySpecialCalculatorText}>Kopier resultat</button>
                          <span className="badge">{copyState || "Klar til kopiering"}</span>
                        </div>
                      </div>
                    </section>
                  </div>
                )}

                {calcTab === "pregnancy" && (
                  <div className="calc-grid">
                    <section className="calc-card">
                      <div className="calc-card-header">
                        <h3>Svangerskapskalkulator</h3>
                        <p>Enkel beregning av termin, svangerskapsalder og sannsynlig befruktning.</p>
                      </div>
                      <div className="calc-form">
                        <div className="calc-field">
                          <label>Første dag i siste menstruasjon</label>
                          <div className="calc-field-stack">
                            <DatePickerField value={pregnancyDate} onChange={setPregnancyDate} ariaLabel="Velg første dag i siste menstruasjon" />
                            <button type="button" className="button calc-inline-button" onClick={() => setPregnancyDate(getTodayIso())}>I dag</button>
                          </div>
                        </div>
                      </div>
                      {pregnancyResult && (
                        <div className="calc-output">
                          <div className="calc-output-title">Resultat</div>
                          <div className="calc-output-main">Beregnet termindato: {pregnancyResult.eddText}</div>
                          <div className="calc-output-meta" style={{ display: "grid", gap: 6 }}>
                            <span>Svangerskapsuke i dag: {pregnancyResult.gestationalAgeText}</span>
                            <span>Tid igjen til termindato: {pregnancyResult.timeToDueDateText}</span>
                            <span>Sannsynlig befruktningsdato: {pregnancyResult.conceptionText}</span>
                          </div>
                        </div>
                      )}
                    </section>

                    <section className="calc-card">
                      <div className="calc-card-header">
                        <h3>Henvisning ved første svangerskapskonsultasjon</h3>
                      </div>
                      <p className="pregnancy-referral-help"><em>Nedenfor er tekstbokser som hjelper deg å skrive en henvisning du enkelt limer inn i journalsystemet. Bokser du ikke fyller ut, blir ikke med på henvisningen.</em></p>
                      <div className="calc-form">
                        <div className="calc-field">
                          <label>Para</label>
                          <select className="calc-select" value={pregnancyPara} onChange={(e) => setPregnancyPara(e.target.value)}>
                            <option value="">Velg para</option>
                            {[0, 1, 2, 3, 4, 5, 6].map((value) => (
                              <option key={value} value={String(value)}>{value}</option>
                            ))}
                          </select>
                        </div>
                        <div className="calc-field">
                          <label>LMP</label>
                          <input type="text" className="calc-input" value={pregnancyResult ? formatNorwegianDate(pregnancyResult.lmpDate) : ""} readOnly placeholder="Autofylles fra kalkulator" />
                        </div>
                        <div className="calc-field">
                          <label>Termin beregnet fra LMP</label>
                          <input type="text" className="calc-input" value={pregnancyResult ? formatNorwegianDate(pregnancyResult.eddDate) : ""} readOnly placeholder="Autofylles fra kalkulator" />
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                          <div className="calc-field" style={{ margin: 0 }}>
                            <label>Vekt (kg)</label>
                            <input type="text" inputMode="decimal" className="calc-input" value={pregnancyWeightKg} onChange={(e) => setPregnancyWeightKg(e.target.value)} placeholder="Velg eller skriv vekt" />
                          </div>
                          <div className="calc-field" style={{ margin: 0 }}>
                            <label>Høyde (cm)</label>
                            <input type="text" inputMode="decimal" className="calc-input" value={pregnancyHeightCm} onChange={(e) => setPregnancyHeightCm(e.target.value)} placeholder="Velg eller skriv høyde" />
                          </div>
                          <div className="calc-field" style={{ margin: 0 }}>
                            <label>BMI</label>
                            <input type="text" className="calc-input" value={pregnancyBmi !== null ? pregnancyBmi.toFixed(1) : ""} readOnly placeholder="BMI" />
                          </div>
                        </div>
                        <div className="calc-field">
                          <label>Sykehistorie</label>
                          <textarea className="calc-input pregnancy-textarea" rows={1} value={pregnancyMedicalHistory} onChange={(e) => setPregnancyMedicalHistory(e.target.value)} placeholder="Beskriv relevant sykehistorie" />
                        </div>
                        <div className="calc-field">
                          <label>Psykisk</label>
                          <textarea className="calc-input pregnancy-textarea" rows={1} value={pregnancyMentalHealth} onChange={(e) => setPregnancyMentalHealth(e.target.value)} placeholder="Risiko for psykisk uhelse" />
                        </div>
                        <div className="calc-field">
                          <label>Medisiner</label>
                          <textarea className="calc-input pregnancy-textarea" rows={1} value={pregnancyMedications} onChange={(e) => setPregnancyMedications(e.target.value)} placeholder="Spesielt relevante medisiner? Medisinliste følger også med EPJ-henvisningen" />
                        </div>
                        <div className="calc-field">
                          <label>Andre spesielle forhold som bør bemerkes?</label>
                          <textarea className="calc-input pregnancy-textarea" rows={1} value={pregnancyOtherConditions} onChange={(e) => setPregnancyOtherConditions(e.target.value)} placeholder="F.eks tidligere vanskelige fødsler." />
                        </div>
                        <div className="calc-field pregnancy-risk-row">
                          <label className="pregnancy-checkbox-label">
                            <input type="checkbox" checked={pregnancyRiskPregnancy} onChange={(e) => setPregnancyRiskPregnancy(e.target.checked)} />
                            Risikosvangerskap?
                          </label>
                          <details className="pregnancy-risk-details">
                            <summary>Risikofaktorer for preeklampsi (Helsedirektoratet)</summary>
                            <div className="pregnancy-risk-content">
                              <p>Gravide med disse risikofaktorene bør følges nøye for utvikling av preeklampsi</p>
                              <p>- alder over 40 år</p>
                              <p>- antifosfolipidsyndromer (positiv lupus antikoagulant og/eller cardiolipin antistoff og klinisk anamnese)</p>
                              <p>- bindevevssykdommer (spesielt systemisk lupus erythematosis, SLE)</p>
                              <p>- diabetes mellitus, også svangerskapsdiabetes</p>
                              <p>- flerlingsvangerskap</p>
                              <p>- kronisk hypertensjon</p>
                              <p>- kroppsmasseindeks (KMI) over 35</p>
                              <p>- nyresykdom</p>
                              <p>- tidligere gjennomgått preeklampsi (spesielt dersom oppstått mindre enn 34 uker), HELLP-syndrom (H = hemolyse, EL = elevated liver enzymes, LP = low platelets) eller eklampsi</p>
                              <p>- morkakesvikt (vekstretardert foster)</p>
                              <p style={{ marginTop: 12 }}>Mindre alvorlig risikofaktorer</p>
                              <p>- førstegangsfødende</p>
                              <p>- familiehistorie med mor eller søster som har hatt preeklampsi</p>
                              <p>- graviditetsintervall mer enn 10 år</p>
                              <a
                                href="https://www.helsedirektoratet.no/retningslinjer/svangerskapsomsorgen/preeklampsi#risikofaktorer-for-preeklampsi-hos-gravide-bor-vurderes-pa-forste-svangerskapskonsultasjon-praktisk-informasjon"
                                target="_blank"
                                rel="noreferrer"
                              >
                                Helsedirektoratet: preeklampsi – risikofaktorer
                              </a>
                            </div>
                          </details>
                        </div>
                      </div>
                      <div className="calc-output">
                        <div className="calc-output-title">Ferdig henvisningstekst</div>
                        <pre className="pregnancy-referral-preview">{pregnancyReferralText}</pre>
                        <div className="calc-output-actions">
                          <button type="button" className="button primary" onClick={handleCopySpecialCalculatorText}>Kopier</button>
                          <span className="badge">{copyState || "Klar til kopiering"}</span>
                        </div>
                      </div>
                    </section>
                  </div>
                )}
              </div>
            ) : activeCalc ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <h2 style={{ margin: 0, fontSize: 20 }}>{activeCalc.name}</h2>
                    {activeCalc.indication && (
                      <HeadingToggleButton active={showIndication} onClick={handleToggleIndication} label="🎯 Indikasjon" />
                    )}
                    {activeCalc.aboutTest && (
                      <HeadingToggleButton active={showAboutTest} onClick={handleToggleAboutTest} label="ℹ️ Om testen" />
                    )}
                    {activeCalc.id === "doak-dosing" && (
                      <button
                        type="button"
                        onClick={handleToggleClinicalTip}
                        style={{
                          padding: '6px 12px',
                          background: showClinicalTip ? 'var(--primary)' : 'var(--primary-light)',
                          color: 'white',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        💡 Klinisk tips
                      </button>
                    )}
                    {activeCalc.id === "cpeptide-glucose" && (
                      <button
                        type="button"
                        onClick={handleToggleCPeptideExamples}
                        style={{
                          padding: '6px 12px',
                          background: showCPeptideExamples ? 'var(--primary)' : 'var(--primary-light)',
                          color: 'white',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        📋 Eksempler
                      </button>
                    )}
                  </div>
                </div>
                {activeCalc.indication && showIndication && (
                  <HeadingInfoBox>{activeCalc.indication}</HeadingInfoBox>
                )}
                {activeCalc.aboutTest && showAboutTest && (
                  <HeadingInfoBox>
                    {activeCalc.aboutTest}
                    {activeCalc.id === 'chadsvasc' && activeCalc.aboutTestExtra && (
                      <>
                        <br />
                        <button
                          type="button"
                          onClick={() => setShowChadsvascMore(v => !v)}
                          style={{
                            marginTop: 6,
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            color: 'var(--primary)',
                            fontWeight: 600,
                            fontSize: 13,
                            cursor: 'pointer',
                            textDecoration: 'underline'
                          }}
                        >
                          {showChadsvascMore ? 'Vis mindre ▴' : 'Les mer ▾'}
                        </button>
                        {showChadsvascMore && (
                          <div style={{ marginTop: 6 }}>{activeCalc.aboutTestExtra}</div>
                        )}
                      </>
                    )}
                  </HeadingInfoBox>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  {activePdfOptions.length > 0 && (
                    <>
                      {activePdfOptions.map((option) => (
                        <a
                          key={`${activeCalc.id}-${option.url}`}
                          href={skjemaHref(option.url, `${activeDisplayName} – ${option.label}`)}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            padding: '5px 10px',
                            background: 'var(--primary)',
                            color: 'white',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            textDecoration: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                            transition: 'all 0.2s ease'
                          }}
                          onMouseOver={(e) => e.currentTarget.style.background = 'var(--primary-light)'}
                          onMouseOut={(e) => e.currentTarget.style.background = 'var(--primary)'}
                        >
                          📄 {option.label}
                        </a>
                      ))}
                      <button
                        type="button"
                        onClick={() => handlePrint(activePdfOptions[0].url)}
                        style={{
                          padding: '5px 10px',
                          background: '#059669',
                          color: 'white',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                          transition: 'all 0.2s ease'
                        }}
                        onMouseOver={(e) => e.currentTarget.style.background = '#10b981'}
                        onMouseOut={(e) => e.currentTarget.style.background = '#059669'}
                      >
                        🖶️ Skriv ut
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyHelsenorgeMessage}
                        style={{
                          padding: '5px 10px',
                          background: '#ea580c',
                          color: 'white',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                          transition: 'all 0.2s ease'
                        }}
                        onMouseOver={(e) => e.currentTarget.style.background = '#f97316'}
                        onMouseOut={(e) => e.currentTarget.style.background = '#ea580c'}
                      >
                        📋 Helsenorge melding
                      </button>
                    </>
                  )}
                </div>
                {activeCalc.id === "doak-dosing" && showClinicalTip && (
                  <div style={{
                    padding: 12,
                    background: 'var(--primary-bg)',
                    borderRadius: 6,
                    marginBottom: 12,
                    fontSize: 13,
                    color: 'var(--heading)',
                    borderLeft: '3px solid var(--primary)'
                  }}>
                    <strong>Klinisk tips:</strong> Apixaban og Dabigatran doseres to ganger daglig og har lavere blødningsrisiko enn Edoxaban og Rivaroxaban som doseres en gang daglig.
                  </div>
                )}
                {activeCalc.id === "cpeptide-glucose" && showCPeptideExamples && (
                  <div style={{
                    padding: 12,
                    background: 'var(--primary-bg)',
                    borderRadius: 6,
                    marginBottom: 12,
                    fontSize: 13,
                    lineHeight: 1.5,
                    color: 'var(--heading)',
                    borderLeft: '3px solid var(--primary)'
                  }}>
                    <strong>Type 1 diabetes:</strong> lav C-peptid (ofte tross normal/høy glukose), fordi autoimmun betacelledestruksjon gir manglende egenproduksjon.
                    <br />
                    <strong>Type 2 diabetes:</strong> normal eller høy C-peptid, spesielt tidlig i forløpet, fordi betacellene fortsatt produserer insulin (ofte med samtidig insulinresistens). Ved lang sykdomsvarighet kan C-peptid gradvis falle etter hvert som betacellefunksjonen svekkes.
                    <br />
                    <strong>Insulin-resistens:</strong> C-peptid som er høyere enn ventet for en gitt glukose. HOMA-IR er en bedre test for dette.
                    <br />
                    <strong>Insulin-krevende diabetes:</strong> Lav C-peptid tross normal/høy glukose (sviktende egenproduksjon).
                    <br />
                    <strong>Insulinom:</strong> Høy C-peptid tross lav glukose (uhensiktsmessig, ikke-supprimert insulinsekresjon).
                  </div>
                )}
                <div style={{ maxWidth: activeCalc.layout === "horizontal" ? 1200 : 700, margin: '20px 0' }}>
                {activeCalc.id === 'homa-ir' ? (
                  <HomaIrFields calcInputs={calcInputs} onChange={handleInputChange} />
                ) : activeCalc.id === 'cpeptide-glucose' ? (
                  <CPeptideGlucoseFields calcInputs={calcInputs} onChange={handleInputChange} />
                ) : activeCalc.fields.map((f, idx) => {
                  const isYesNo = f.options?.length === 2 && f.options[0] === "Nei" && f.options[1] === "Ja";
                  const isVerticalSelect = activeCalc.layout === "vertical-select";
                  const isHorizontalLayout = activeCalc.layout === "horizontal";
                  const prevPart = idx > 0 ? activeCalc.fields[idx - 1].part : undefined;
                  const showPartHeader = f.part && f.part !== prevPart;
                  
                  return (
                    <div key={f.id}>
                      {showPartHeader && (
                        <div style={{ 
                          marginTop: idx > 0 ? 30 : 10,
                          marginBottom: 16,
                          paddingBottom: 8,
                          borderBottom: '2px solid var(--border-soft)'
                        }}>
                          <h3 style={{ 
                            fontSize: 16, 
                            fontWeight: 600, 
                            color: 'var(--primary)',
                            margin: 0
                          }}>{f.part}</h3>
                        </div>
                      )}
                      <div className="calc-field-row" style={isVerticalSelect || isHorizontalLayout ? { flexDirection: 'column', alignItems: 'flex-start', gap: 10, paddingBottom: 16 } : {}}>
                      <label style={{ fontWeight: 500, fontSize: 13 }}>{f.label}</label>
                      {f.type === "number" ? (
                        <input className="calc-number-input" type="number" min={f.min} max={f.max} step={f.step ?? 1} value={calcInputs[f.id] ?? ""} onChange={e => handleInputChange(f.id, e.target.value)} />
                      ) : isVerticalSelect ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
                          {f.options?.map((option) => {
                            const isActive = calcInputs[f.id] === option;
                            return (
                              <button
                                key={option}
                                type="button"
                                onClick={() => handleInputChange(f.id, option)}
                                style={{
                                  padding: '10px 14px',
                                  border: isActive ? '2px solid var(--primary)' : '1px solid var(--border)',
                                  background: isActive ? 'var(--primary-bg)' : 'var(--panel)',
                                  color: 'var(--heading)',
                                  fontWeight: isActive ? 600 : 400,
                                  borderRadius: 8,
                                  cursor: 'pointer',
                                  fontSize: 13,
                                  textAlign: 'left',
                                  transition: 'all 0.2s ease',
                                  boxShadow: isActive ? '0 2px 8px rgba(var(--primary-rgb), 0.15)' : 'none'
                                }}
                              >
                                {option}
                              </button>
                            );
                          })}
                        </div>
                      ) : isHorizontalLayout ? (
                        <div style={{ 
                          display: 'flex', 
                          flexWrap: 'nowrap',
                          gap: 8, 
                          width: '100%',
                          overflowX: 'auto',
                          paddingBottom: 8
                        }}>
                          {f.options?.map((option) => {
                            const isActive = calcInputs[f.id] === option;
                            return (
                              <button
                                key={option}
                                type="button"
                                onClick={() => handleInputChange(f.id, option)}
                                style={{
                                  padding: '8px 12px',
                                  border: isActive ? '2px solid var(--primary)' : '1px solid var(--border)',
                                  background: isActive ? 'var(--primary)' : 'var(--panel)',
                                  color: isActive ? 'var(--primary-text)' : 'var(--text)',
                                  fontWeight: isActive ? 600 : 400,
                                  borderRadius: 6,
                                  cursor: 'pointer',
                                  fontSize: 12,
                                  textAlign: 'center',
                                  transition: 'all 0.2s ease',
                                  boxShadow: isActive ? '0 2px 8px rgba(var(--primary-rgb), 0.25)' : 'none',
                                  flex: '1 1 auto',
                                  minWidth: 'fit-content',
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {option}
                              </button>
                            );
                          })}
                        </div>
                      ) : isYesNo ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <div style={{
                            display: 'inline-flex',
                            backgroundColor: 'var(--panel-2)',
                            borderRadius: 9,
                            padding: 2,
                            position: 'relative'
                          }}>
                            {f.options?.map(option => {
                              const currentValue = calcInputs[f.id] || "Nei";
                              const isActive = currentValue === option;
                              const activeColor = option === "Ja" ? 'var(--primary)' : 'var(--muted)';
                              return (
                                <button
                                  key={option}
                                  type="button"
                                  onClick={() => handleInputChange(f.id, option)}
                                  style={{
                                    padding: '6px 16px',
                                    border: 'none',
                                    background: isActive ? activeColor : 'transparent',
                                    color: isActive ? 'var(--panel)' : 'var(--text)',
                                    fontWeight: isActive ? 600 : 400,
                                    borderRadius: 7,
                                    cursor: 'pointer',
                                    fontSize: 14,
                                    transition: 'all 0.2s ease',
                                    boxShadow: isActive ? '0 2px 4px rgba(0,0,0,0.18), 0 1px 2px rgba(0,0,0,0.12)' : 'none',
                                    minWidth: 60
                                  }}
                                >
                                  {option}
                                </button>
                              );
                            })}
                          </div>
                          {(() => {
                            const yesIndex = f.options?.indexOf("Ja") ?? -1;
                            // Only score calculators show points (not PSA, DOAK and other lookups).
                            if (yesIndex === -1 || activeCalc.thresholds.length < 2) return null;
                            const points = getFieldOptionScore(f, "Ja", yesIndex);
                            if (!points) return null;
                            return (
                              <span style={{ fontSize: 12.5, fontWeight: 600, color: points > 0 ? '#16a34a' : '#dc2626' }}>
                                {points > 0 ? `+${points}p` : `${points}p`}
                              </span>
                            );
                          })()}
                        </div>
                      ) : (
                        <ComboBox 
                          value={calcInputs[f.id] ?? ""}
                          options={f.options || []}
                          onChange={(val) => handleInputChange(f.id, val)}
                          placeholder="Velg eller skriv..."
                        />
                      )}
                    </div>
                    </div>
                  );
                })}
                </div>
                
                {/* Reset button */}
                {activeCalc && (
                  <div style={{ margin: '20px 0', maxWidth: 700, display: 'flex', justifyContent: 'center' }}>
                    <button
                      type="button"
                      onClick={() => { setCalcInputs(defaultCalcInputs(activeCalc)); setManualCalcScore(null); }}
                      style={{
                        padding: '10px 24px',
                        background: 'var(--muted)',
                        color: 'var(--primary-text)',
                        border: 'none',
                        borderRadius: 8,
                        cursor: 'pointer',
                        fontSize: 14,
                        fontWeight: 600,
                        transition: 'all 0.2s ease',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'var(--muted)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'var(--muted)'}
                    >
                      Nullstill
                    </button>
                  </div>
                )}
                
                {/* Visual score indicator for calculators - always show when thresholds exist (except BMI) */}
                {activeCalc && activeCalc.thresholds && activeCalc.thresholds.length > 1 && activeCalc.id !== 'bmi' && (
                  <div style={{ margin: '20px 0', maxWidth: 700 }}>
                    <div
                      ref={calcScoreBarIsDraggable ? calcScoreBarRef : undefined}
                      onPointerDown={calcScoreBarIsDraggable ? handleCalcScoreBarPointerDown : undefined}
                      style={{
                        width: '100%',
                        height: '32px',
                        background: isHigherScoreBetter(activeCalc.thresholds)
                          ? 'linear-gradient(to right, #f44336 0%, #ff9800 50%, #4caf50 100%)'
                          : 'linear-gradient(to right, #4caf50 0%, #ff9800 50%, #f44336 100%)',
                        borderRadius: '16px',
                        position: 'relative',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                        cursor: calcScoreBarIsDraggable ? 'pointer' : 'default',
                        touchAction: calcScoreBarIsDraggable ? 'none' : 'auto'
                      }}>
                      <div style={{
                        position: 'absolute',
                        left: `${calcScorePercent}%`,
                        top: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: '24px',
                        height: '24px',
                        borderRadius: '50%',
                        background: 'var(--panel)',
                        border: `4px solid ${calcResult?.color ?? 'var(--faint)'}`,
                        boxShadow: '0 3px 8px rgba(0,0,0,0.25)',
                        zIndex: 2,
                        transition: 'all 0.3s ease',
                        cursor: calcScoreBarIsDraggable ? 'grab' : 'default',
                        pointerEvents: 'none'
                      }} />
                    </div>
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginTop: '8px',
                      fontSize: '13px',
                      color: 'var(--muted)',
                      fontWeight: 500
                    }}>
                      <span>0</span>
                      <span style={{ fontWeight: 600, color: 'var(--text)' }}>
                        {calcResult && calcResult.maxScore ? `${calcScoreDisplay} / ${calcResult.maxScore}` : `0 / ${calcMaxScore}`}
                      </span>
                      <span>{calcResult?.maxScore ?? calcMaxScore}</span>
                    </div>
                    {calcScoreBarIsDraggable && (
                      <div style={{ marginTop: 6, fontSize: 12, color: 'var(--faint)' }}>
                        Dra markøren for å sette resultatet direkte, uten å fylle ut alle feltene.
                      </div>
                    )}
                  </div>
                )}
                
                {activeCalc && (
                  <div className="summary" style={{ borderColor: calcResult?.color ?? 'var(--border)', marginTop: 20, maxWidth: 700 }}>
                    <div style={{ fontWeight: 700, color: calcResult?.color ?? 'var(--muted)' }}>Resultat</div>

                    {/* Visual score indicator for calculators */}
                    {calcResult?.maxScore && (
                      <div style={{ margin: '16px 0', display: 'none' }}>
                        <div style={{
                          width: '100%',
                          height: '32px',
                          background: isHigherScoreBetter(activeCalc.thresholds)
                            ? 'linear-gradient(to right, #f44336 0%, #ff9800 50%, #4caf50 100%)'
                            : 'linear-gradient(to right, #4caf50 0%, #ff9800 50%, #f44336 100%)',
                          borderRadius: '16px',
                          position: 'relative',
                          boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
                        }}>
                          <div style={{
                            position: 'absolute',
                            left: `${(calcResult.score / calcResult.maxScore) * 100}%`,
                            top: '50%',
                            transform: 'translate(-50%, -50%)',
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            background: 'var(--panel)',
                            border: `4px solid ${calcResult.color}`,
                            boxShadow: '0 3px 8px rgba(0,0,0,0.25)',
                            zIndex: 2,
                            transition: 'all 0.3s ease'
                          }} />
                        </div>
                        <div style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          marginTop: '8px',
                          fontSize: '13px',
                          color: 'var(--muted)',
                          fontWeight: 500
                        }}>
                          <span>0</span>
                          <span style={{ fontWeight: 600, color: 'var(--text)' }}>
                            {calcResult.score} / {calcResult.maxScore}
                          </span>
                          <span>{calcResult.maxScore}</span>
                        </div>
                      </div>
                    )}

                    <p style={{ fontSize: 20, fontWeight: 700 }}>{calcResult ? calcResult.value : "–"} <span style={{ fontWeight: 400, fontSize: 16 }}>({calcResult ? calcResult.label : calcError ?? "Fyll ut feltene over"})</span></p>

                    <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
                      {activeCalc.id === 'bmi' ? (
                        <>
                          <button type="button" className="button primary" disabled={!calcResult} onClick={() => calcResult && handleCopy(calcResult.text)}>Kopier BMI</button>
                          <button type="button" className="button primary" disabled={!calcResult?.detailedText} onClick={() => calcResult?.detailedText && handleCopy(calcResult.detailedText)}>Kopier BMI, høyde og vekt</button>
                        </>
                      ) : (activeCalc.id === 'fib4' || activeCalc.id === 'homa-ir' || activeCalc.id === 'cpeptide-glucose') ? (
                        <>
                          <button type="button" className="button primary" disabled={!calcResult} onClick={() => calcResult && handleCopy(calcResult.text)}>Kopier totalskår</button>
                          <button type="button" className="button primary" disabled={!calcResult?.detailedText} onClick={() => calcResult?.detailedText && handleCopy(calcResult.detailedText)}>Kopier svar og totalskår</button>
                          <button
                            type="button"
                            onClick={() => setShowAdvice(!showAdvice)}
                            style={{
                              padding: '5px 10px',
                              background: showAdvice ? 'var(--primary)' : 'var(--primary-light)',
                              color: 'white',
                              borderRadius: 6,
                              fontSize: 12,
                              fontWeight: 600,
                              border: 'none',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                              transition: 'all 0.2s ease'
                            }}
                          >
                            📋 Neste steg
                          </button>
                        </>
                      ) : (activeCalc.id === 'ipss' || activeCalc.id === 'cat') ? (
                        <>
                          <button type="button" className="button primary" disabled={!calcResult} onClick={() => calcResult && handleCopy(calcResult.text)}>Kopier totalskår</button>
                          <button type="button" className="button primary" disabled={!calcResult?.detailedText} onClick={() => calcResult?.detailedText && handleCopy(calcResult.detailedText)}>Kopier totalskår med symptomskåring</button>
                        </>
                      ) : (activeCalc.id === 'nyha' || activeCalc.id === 'ccs' || activeCalc.id === 'mmrc') ? (
                        <>
                          <button type="button" className="button primary" disabled={!calcResult} onClick={() => calcResult && handleCopy(calcResult.text)}>Kopier skår</button>
                          <button type="button" className="button primary" disabled={!calcResult?.detailedText} onClick={() => calcResult?.detailedText && handleCopy(calcResult.detailedText)}>Kopier skår og funksjonsbeskrivelse</button>
                        </>
                      ) : (
                        <button type="button" className="button primary" disabled={!calcResult} onClick={() => calcResult && handleCopy(calcResult.text)}>Kopier til journal</button>
                      )}
                      {activeCalc.id !== 'fib4' && activeCalc.id !== 'homa-ir' && activeCalc.id !== 'cpeptide-glucose' && activeCalc.nextStepPlaceholder && (
                        <button
                          type="button"
                          onClick={() => setShowAdvice(!showAdvice)}
                          style={{
                            padding: '5px 10px',
                            background: showAdvice ? 'var(--primary)' : 'var(--primary-light)',
                            color: 'white',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            border: 'none',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                            transition: 'all 0.2s ease'
                          }}
                        >
                          📋 Neste steg
                        </button>
                      )}
                      <span className="badge">{copyState || "Klar til kopiering"}</span>
                    </div>
                    {activeCalc.id !== 'fib4' && activeCalc.id !== 'cpeptide-glucose' && activeCalc.id !== 'wells-dvt' && activeCalc.nextStepPlaceholder && !calcResult?.guideText && showAdvice && (
                      <div style={{
                        marginTop: 16,
                        padding: 16,
                        background: 'var(--panel)',
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${calcResult?.color ?? 'var(--faint)'}`,
                        borderRadius: 8
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 10 }}>NESTE STEG</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)' }}>{activeCalc.nextStepPlaceholder}</div>
                      </div>
                    )}
                    {activeCalc.id === 'fib4' && showAdvice && (
                      <div style={{
                        marginTop: 16,
                        padding: 16,
                        background: 'var(--panel)',
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${calcResult?.color ?? 'var(--faint)'}`,
                        borderRadius: 8,
                        maxWidth: 640
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 4 }}>NESTE STEG</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', marginBottom: 14 }}>
                          {calcResult?.guideText ?? "Fyll ut skjemaet over for å få en skåre-spesifikk anbefaling. Referanseskjemaet under viser tolkningen for alle aldersgrupper og skårenivåer."}
                        </div>
                        <Fib4Flowchart activeBranch={calcResult?.fib4AgeBranch} activeTier={calcResult?.fib4Tier} />
                      </div>
                    )}
                    {activeCalc.id === 'cpeptide-glucose' && showAdvice && (
                      <div style={{
                        marginTop: 16,
                        padding: 16,
                        background: 'var(--panel)',
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${calcResult?.color ?? 'var(--faint)'}`,
                        borderRadius: 8,
                        maxWidth: 480
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 4 }}>NESTE STEG</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line' }}>
                          {calcResult?.guideText ?? "Fyll ut skjemaet over for å få en skåre-spesifikk anbefaling. Referansetabellene under viser tolkningen for både fastende og postprandial ratio."}
                        </div>
                        <CgrInterpretationTables activeMode={calcResult?.cgrMode} activeTier={calcResult?.cgrTier} />
                      </div>
                    )}
                    {activeCalc.id === 'wells-dvt' && showAdvice && (
                      <div style={{
                        marginTop: 16,
                        padding: 16,
                        background: 'var(--panel)',
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${calcResult?.color ?? 'var(--faint)'}`,
                        borderRadius: 8,
                        maxWidth: 480
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 4 }}>NESTE STEG</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line', marginBottom: 14 }}>
                          {calcResult?.guideText ?? "Fyll ut skjemaet over for å få en skåre-spesifikk anbefaling."}
                        </div>
                        <CgrInterpretationTable
                          title="Wells DVT – skåretolkning"
                          rows={[
                            { tier: "low", range: "≤0 poeng", label: "Lav sannsynlighet" },
                            { tier: "mid", range: "1–2 poeng", label: "Moderat sannsynlighet" },
                            { tier: "high", range: "≥3 poeng", label: "Høy sannsynlighet" }
                          ]}
                          activeTier={calcResult?.wellsDvtTier}
                        />
                        <InfoPopoverButton ariaLabel="Om aldersjustert D-dimer" popoverWidth={340}>
                          <div style={{ fontWeight: 600, marginBottom: 6 }}>Aldersjustert D-dimer</div>
                          <div>
                            Hos pasienter over 50 år kan en aldersjustert D-dimer-grense (alder × 10 µg/L, i stedet for standard cut-off) brukes for å redusere andelen falskt positive D-dimer-svar uten å tape klinisk relevant sensitivitet. Dette gjelder ved lav/moderat pretest-sannsynlighet (Wells DVT ≤2 poeng) – ikke ved høy sannsynlighet, hvor D-dimer uansett ikke bør brukes til å utelukke DVT alene.
                          </div>
                        </InfoPopoverButton>
                      </div>
                    )}
                    {activeCalc.id === 'wells-pe' && showAdvice && (
                      <div style={{
                        marginTop: 16,
                        padding: 16,
                        background: 'var(--panel)',
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${calcResult?.color ?? 'var(--faint)'}`,
                        borderRadius: 8,
                        maxWidth: 480
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 4 }}>NESTE STEG</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line', marginBottom: 14 }}>
                          {calcResult?.guideText ?? "Fyll ut skjemaet over for å få en skåre-spesifikk anbefaling."}
                        </div>
                        <TierInterpretationTable
                          title="Wells LE – skåretolkning"
                          rows={[
                            { tier: "low", range: "≤4 poeng", label: "LE lite sannsynlig" },
                            { tier: "high", range: ">4 poeng", label: "LE sannsynlig" }
                          ]}
                          activeTier={calcResult?.wellsPeTier}
                        />
                      </div>
                    )}
                    {activeCalc.id === 'chadsvasc' && showAdvice && (
                      <div style={{
                        marginTop: 16,
                        padding: 16,
                        background: 'var(--panel)',
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${calcResult?.color ?? 'var(--faint)'}`,
                        borderRadius: 8,
                        maxWidth: 480
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 4 }}>NESTE STEG</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line', marginBottom: 14 }}>
                          {calcResult?.guideText ?? "Fyll ut skjemaet over for å få en skåre-spesifikk anbefaling."}
                        </div>
                        <TierInterpretationTable
                          title="CHA₂DS₂-VA – skåretolkning"
                          rows={[
                            { tier: "low", range: "0 poeng", label: "Lav risiko" },
                            { tier: "low-mid", range: "1 poeng", label: "Lav-moderat risiko" },
                            { tier: "mod-high", range: "≥2 poeng", label: "Moderat-høy risiko" }
                          ]}
                          activeTier={calcResult?.chadsvascTier}
                        />
                      </div>
                    )}
                    {activeCalc.id === 'ipss' && showAdvice && (
                      <div style={{
                        marginTop: 16,
                        padding: 16,
                        background: 'var(--panel)',
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${calcResult?.color ?? 'var(--faint)'}`,
                        borderRadius: 8,
                        maxWidth: 480
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 4 }}>NESTE STEG</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line', marginBottom: 14 }}>
                          {calcResult?.guideText ?? "Fyll ut skjemaet over for å få en skåre-spesifikk anbefaling."}
                        </div>
                        <TierInterpretationTable
                          title="IPSS-8 – skåretolkning"
                          rows={[
                            { tier: "mild", range: "0–7 poeng", label: "Milde symptomer" },
                            { tier: "moderate", range: "8–19 poeng", label: "Moderate symptomer" },
                            { tier: "severe", range: "20–35 poeng", label: "Alvorlige symptomer" }
                          ]}
                          activeTier={calcResult?.ipssTier}
                        />
                      </div>
                    )}
                    {activeCalc.id === 'homa-ir' && showAdvice && (
                      <div style={{
                        marginTop: 16,
                        padding: 16,
                        background: 'var(--panel)',
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${calcResult?.color ?? 'var(--faint)'}`,
                        borderRadius: 8,
                        maxWidth: 480
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 4 }}>NESTE STEG</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line', marginBottom: 14 }}>
                          {calcResult?.guideText ?? "Fyll ut skjemaet over for å få en skåre-spesifikk anbefaling."}
                        </div>
                        <TierInterpretationTable
                          title="HOMA-IR – skåretolkning"
                          rows={[
                            { tier: "optimal", range: "<1,0", label: "Optimal insulinfølsomhet" },
                            { tier: "normal", range: "1,0–1,99", label: "Normal insulinfølsomhet" },
                            { tier: "early", range: "2,0–2,99", label: "Tidlig insulinresistens" },
                            { tier: "significant", range: "≥3,0", label: "Betydelig insulinresistens" }
                          ]}
                          activeTier={calcResult?.homaIrTier}
                        />
                      </div>
                    )}
                    {activeCalc.id === 'psa-age-adjusted' && showAdvice && (
                      <div style={{
                        marginTop: 16,
                        padding: 16,
                        background: 'var(--panel)',
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${calcResult?.color ?? 'var(--faint)'}`,
                        borderRadius: 8,
                        maxWidth: 480
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 4 }}>NESTE STEG</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line', marginBottom: 14 }}>
                          {calcResult?.guideText ?? "Fyll ut skjemaet over for å få en aldersjustert vurdering."}
                        </div>
                        <TierInterpretationTable
                          title="Aldersjustert PSA – skåretolkning"
                          rows={[
                            { tier: "normal", range: "Under grense", label: "Innenfor referanse for alder" },
                            { tier: "elevated", range: "Over grense", label: "Forhøyet for alder" },
                            { tier: "markedly-elevated", range: "Over 2× grense", label: "Betydelig forhøyet for alder" }
                          ]}
                          activeTier={calcResult?.psaTier}
                        />
                      </div>
                    )}
                    {activeCalc.id !== 'fib4' && activeCalc.id !== 'cpeptide-glucose' && activeCalc.id !== 'wells-dvt' && activeCalc.id !== 'wells-pe' && activeCalc.id !== 'chadsvasc' && activeCalc.id !== 'ipss' && activeCalc.id !== 'homa-ir' && activeCalc.id !== 'psa-age-adjusted' && calcResult?.guideText && showAdvice && (
                      <div style={{
                        marginTop: 16,
                        padding: 16,
                        background: 'var(--panel)',
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${calcResult.color}`,
                        borderRadius: 8
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: 0.5, color: 'var(--text)', marginBottom: 10 }}>NESTE STEG</div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-line' }}>
                          {calcResult.guideText}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : <div style={{ padding: 16 }}>Velg et verktøy fra venstre kolonne.</div>}
          </div>
          )}
        </div>
      )}

      {activeTab === "guides" && <LinkBoard />}

      {activeTab === "news" && <NewsPage />}
      {activeTab === "diagnoses" && <DiagnosisPage />}

      {activeTab === "widgets" && <HealthWidgets />}

      {activeTab === "resources" && (
        <div className="resource-index" style={{ marginTop: 20, padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ marginBottom: 6, fontSize: 24, fontWeight: 700, color: 'var(--heading)' }}>Verktøy</h2>
              <p style={{ marginBottom: 22, color: 'var(--muted)' }}>Utredningsverktøy og skjemaressurser.</p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a href="/skjema" className="tool-view-button" style={{ textDecoration: 'none' }} title="Åpne en PDF fra maskinen din og legg på signatur og stempel. Filen sendes ikke noe sted.">
                ✍ Signer egen PDF
              </a>
              <button
                type="button"
                className="tool-view-button"
                onClick={() => setResourceViewMode(resourceViewMode === "grid" ? "list" : "grid")}
                title={resourceViewMode === "grid" ? "Bytt til rulletabell" : "Bytt til rutevisning"}
              >
                {resourceViewMode === "grid" ? "☰ Rulletabell" : "▦ Rutevisning"}
              </button>
            </div>
          </div>

          {resourceCategories.map((category) => {
            return (
              <section key={category.title} className="resource-chapter">
                <h3 className="resource-chapter-title">{category.title}</h3>

                {category.title === "Utredningsverktøy" ? (
                  <div>
                    <div className="specialty-chipbar">
                      <button
                        type="button"
                        className={`specialty-chip ${activeSpecialty === null ? "active" : ""}`}
                        onClick={() => setActiveSpecialty(null)}
                      >
                        Alle
                      </button>
                      {utredningsverktoySubcategories.map((subcategory) => (
                        <button
                          key={subcategory.title}
                          type="button"
                          className={`specialty-chip ${activeSpecialty === subcategory.title ? "active" : ""}`}
                          onClick={() => setActiveSpecialty(subcategory.title)}
                        >
                          {subcategory.title}
                        </button>
                      ))}
                    </div>
                    {resourceViewMode === "grid" ? (
                      <div className="resource-pdf-groups">
                        {utredningsverktoySubcategories
                          .filter((subcategory) => activeSpecialty === null || subcategory.title === activeSpecialty)
                          .map((subcategory) => {
                            const groupItems = resourcePdfGridItems.filter(
                              (item) => item.subcategory === subcategory.title
                            );
                            if (groupItems.length === 0) return null;
                            return (
                              <div key={subcategory.title} className="resource-pdf-group">
                                <h4 className="resource-subcategory-title">{subcategory.title}</h4>
                                <div className="resource-pdf-group-list">
                                  {groupItems.map((item) => {
                                    const canOpen = item.resource.url !== "#";
                                    return canOpen ? (
                                      <a
                                        key={item.key}
                                        href={skjemaHref(item.resource.url, item.resource.title)}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="resource-pdf-group-link"
                                        onClick={() => item.resource.id && trackOpen({ contentId: item.resource.id })}
                                        onMouseEnter={(event) => schedulePdfPreview(item.resource, event.clientX, event.clientY)}
                                        onMouseMove={(event) => updatePreviewCursor(event.clientX, event.clientY)}
                                        onMouseLeave={hidePdfPreview}
                                      >
                                        {item.title}
                                      </a>
                                    ) : (
                                      <span key={item.key} className="resource-pdf-group-link unavailable">
                                        {item.title}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    ) : (
                      utredningsverktoySubcategories
                        .filter((subcategory) => activeSpecialty === null || subcategory.title === activeSpecialty)
                        .map((subcategory) => (
                          <div key={subcategory.title} className="resource-subcategory">
                            <h4 className="resource-subcategory-title">{subcategory.title}</h4>
                            <div className="resource-subcategory-list">
                              {subcategory.items.map((resource) =>
                                renderResourceRow(resource, `${category.title}-${subcategory.title}-${resource.title}`)
                              )}
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                ) : category.items.length > 0 ? (
                  <div>
                    {category.items.map((resource) =>
                      renderResourceRow(resource, `${category.title}-${resource.title}`)
                    )}
                  </div>
                ) : (
                  <p className="resource-empty">Ingen {category.title.toLowerCase()} lagt til ennå.</p>
                )}
              </section>
            );
          })}
        </div>
      )}

      <style jsx global>{`
        .resource-chapter {
          margin-bottom: 40px;
        }

        .resource-chapter-title {
          margin: 0 0 9px 0;
          font-size: clamp(0.98rem, 1.5vw, 1.23rem);
          line-height: 1.08;
          font-weight: 800;
          color: var(--heading);
          letter-spacing: -0.025em;
          border-bottom: 4px solid var(--heading);
          padding-bottom: 8px;
        }

        .resource-row {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 16px;
          padding: 13px 2px 12px 0;
          border-bottom: 1px solid var(--border-soft);
        }

        .resource-row:last-child {
          border-bottom: none;
        }

        .resource-row-main {
          min-width: 0;
          flex: 1;
        }

        .resource-title {
          display: inline-block;
          color: var(--primary);
          font-size: clamp(0.98rem, 1.25vw, 1.16rem);
          font-weight: 400;
          line-height: 1.15;
          text-decoration: none;
        }

        .resource-title:hover {
          text-decoration: underline;
        }

        .resource-description {
          margin: 2px 0 0;
          color: var(--muted);
          font-size: clamp(0.58rem, 0.9vw, 0.76rem);
          line-height: 1.28;
        }

        .resource-row-badge {
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: flex-end;
          padding-top: 3px;
        }

        .resource-pdf-badge {
          color: var(--faint);
          font-size: clamp(0.82rem, 1.05vw, 0.98rem);
          font-weight: 800;
          letter-spacing: 0.07em;
          text-decoration: none;
          text-transform: uppercase;
        }

        .resource-pdf-badge:hover {
          color: var(--muted);
        }

        .resource-row-variants {
          flex-direction: column;
          align-items: flex-start;
        }

        .resource-row-main-compact {
          flex: 0 1 auto;
          max-width: none;
        }

        .resource-variant-buttons {
          flex-shrink: 0;
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          gap: 8px;
          padding-top: 8px;
        }

        .resource-title-plain {
          cursor: default;
        }

        .resource-title-plain:hover {
          text-decoration: none;
        }

        .resource-variant-button {
          padding: 5px 12px;
          border: 1px solid rgba(var(--primary-rgb), 0.3);
          background: var(--panel-2);
          color: var(--primary);
          font-size: 0.78rem;
          font-weight: 700;
          border-radius: 999px;
          text-decoration: none;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.15s ease;
        }

        .resource-variant-button:hover {
          background: var(--primary);
          color: #fff;
          border-color: var(--primary);
        }

        .resource-variant-button.unavailable {
          color: var(--faint);
          cursor: not-allowed;
          background: var(--surface-2);
        }

        .specialty-chipbar {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin: 4px 0 14px;
        }

        .specialty-chip {
          padding: 5px 12px;
          border: 1px solid rgba(var(--primary-rgb), 0.25);
          background: var(--panel-2);
          color: var(--primary);
          font-size: 0.78rem;
          font-weight: 600;
          border-radius: 999px;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .specialty-chip:hover {
          background: #fff;
          border-color: rgba(var(--primary-rgb), 0.5);
        }

        .specialty-chip.active {
          background: linear-gradient(135deg, var(--primary) 0%, var(--primary-light) 100%);
          color: #fff;
          border-color: transparent;
        }

        .resource-subcategory {
          margin-top: 18px;
        }

        .resource-subcategory:first-child {
          margin-top: 4px;
        }

        .resource-subcategory-title {
          margin: 0 0 6px;
          color: var(--primary);
          font-size: clamp(0.8rem, 1vw, 0.92rem);
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.09em;
        }

        .resource-subcategory-list {
          margin-left: 14px;
          padding-left: 14px;
          border-left: 1px solid var(--border);
        }

        .resource-title.unavailable,
        .resource-pdf-badge.unavailable {
          color: var(--faint);
          cursor: not-allowed;
          text-decoration: none;
        }

        .resource-pdf-groups {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 16px;
          margin-top: 10px;
          align-items: start;
        }

        .resource-pdf-group {
          padding: 14px 16px;
          border: 1px solid var(--border);
          border-radius: 12px;
          background: var(--panel);
          box-shadow: 0 6px 12px rgba(var(--shade-rgb), 0.06);
        }

        .resource-pdf-group-list {
          display: flex;
          flex-direction: column;
          margin-top: 6px;
        }

        .resource-pdf-group-link {
          padding: 3px 0;
          font-size: 13px;
          font-weight: 600;
          line-height: 1.3;
          color: var(--heading);
          text-decoration: none;
        }

        .resource-pdf-group-link:hover {
          color: var(--primary);
          text-decoration: underline;
        }

        .resource-pdf-group-link.unavailable {
          color: var(--faint);
          cursor: not-allowed;
        }

        @media (max-width: 1100px) {
          .resource-pdf-groups {
            grid-template-columns: repeat(2, 1fr);
          }
        }

        @media (max-width: 600px) {
          .resource-pdf-groups {
            grid-template-columns: 1fr;
          }
        }

        .resource-empty {
          margin: 12px 0 0;
          color: var(--muted);
          font-size: 0.95rem;
        }

        @media (max-width: 900px) {
          .resource-index {
            padding: 18px !important;
          }

          .resource-chapter {
            margin-bottom: 26px;
          }

          .resource-chapter-title {
            font-size: 0.98rem;
            padding-bottom: 7px;
          }

          .resource-title {
            font-size: 1.03rem;
          }

          .resource-description {
            font-size: 0.64rem;
          }

          .resource-pdf-badge {
            font-size: 0.9rem;
          }

          .resource-subcategory-title {
            font-size: 0.82rem;
          }

          .resource-empty {
            font-size: 0.92rem;
          }
        }

        @media (max-width: 640px) {
          .resource-row {
            gap: 10px;
            padding-right: 0;
          }

          .resource-chapter-title {
            font-size: 0.8rem;
          }

          .resource-title {
            font-size: 0.93rem;
          }

          .resource-description {
            font-size: 0.54rem;
          }

          .resource-row-badge {
            padding-top: 1px;
          }

          .resource-pdf-badge {
            font-size: 0.78rem;
          }

          .resource-subcategory-title {
            font-size: 0.74rem;
          }

          .resource-subcategory-list {
            margin-left: 10px;
            padding-left: 10px;
          }

          .resource-empty {
            font-size: 0.85rem;
          }
        }

        @keyframes pdfPreviewFadeIn {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>

      {activeTab === "patientinfo" && (
        <div className="resource-index" style={{ marginTop: 20, padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ marginBottom: 6, fontSize: 24, fontWeight: 700, color: 'var(--heading)' }}>Pasientinformasjon</h2>
              <p style={{ marginBottom: 22, color: 'var(--muted)' }}>PDF-ark til utdeling og gjennomgang med pasienten.</p>
            </div>
            <button
              type="button"
              className="tool-view-button"
              onClick={() => setPatientInfoViewMode(patientInfoViewMode === "grid" ? "list" : "grid")}
              title={patientInfoViewMode === "grid" ? "Bytt til rulletabell" : "Bytt til rutevisning"}
            >
              {patientInfoViewMode === "grid" ? "☰ Rulletabell" : "▦ Rutevisning"}
            </button>
          </div>

          <section className="resource-chapter">
            <h3 className="resource-chapter-title">Pasientinformasjon</h3>
            <div>
              <div className="specialty-chipbar">
                <button
                  type="button"
                  className={`specialty-chip ${activePatientInfoSpecialty === null ? "active" : ""}`}
                  onClick={() => setActivePatientInfoSpecialty(null)}
                >
                  Alle
                </button>
                {patientInfoSubcategories.map((subcategory) => (
                  <button
                    key={subcategory.title}
                    type="button"
                    className={`specialty-chip ${activePatientInfoSpecialty === subcategory.title ? "active" : ""}`}
                    onClick={() => setActivePatientInfoSpecialty(subcategory.title)}
                  >
                    {subcategory.title}
                  </button>
                ))}
              </div>
              {patientInfoViewMode === "grid" ? (
                <div className="resource-pdf-groups">
                  {patientInfoSubcategories
                    .filter((subcategory) => activePatientInfoSpecialty === null || subcategory.title === activePatientInfoSpecialty)
                    .map((subcategory) => {
                      const groupItems = patientInfoPdfGridItems.filter(
                        (item) => item.subcategory === subcategory.title
                      );
                      if (groupItems.length === 0) return null;
                      return (
                        <div key={subcategory.title} className="resource-pdf-group">
                          <h4 className="resource-subcategory-title">{subcategory.title}</h4>
                          <div className="resource-pdf-group-list">
                            {groupItems.map((item) => {
                              const canOpen = item.resource.url !== "#";
                              return canOpen ? (
                                <a
                                  key={item.key}
                                  href={skjemaHref(item.resource.url, item.resource.title)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="resource-pdf-group-link"
                                  onClick={() => item.resource.id && trackOpen({ contentId: item.resource.id })}
                                  onMouseEnter={(event) => schedulePdfPreview(item.resource, event.clientX, event.clientY)}
                                  onMouseMove={(event) => updatePreviewCursor(event.clientX, event.clientY)}
                                  onMouseLeave={hidePdfPreview}
                                >
                                  {item.title}
                                </a>
                              ) : (
                                <span key={item.key} className="resource-pdf-group-link unavailable">
                                  {item.title}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                </div>
              ) : (
                patientInfoSubcategories
                  .filter((subcategory) => activePatientInfoSpecialty === null || subcategory.title === activePatientInfoSpecialty)
                  .map((subcategory) => (
                    <div key={subcategory.title} className="resource-subcategory">
                      <h4 className="resource-subcategory-title">{subcategory.title}</h4>
                      <div className="resource-subcategory-list">
                        {subcategory.items.map((resource) =>
                          renderResourceRow(resource, `${subcategory.title}-${resource.title}`)
                        )}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </section>
        </div>
      )}

      {activeTab === "overviews" && (
        <div className="resource-index" style={{ marginTop: 20, padding: 24 }}>
          <h2 style={{ marginBottom: 6, fontSize: 24, fontWeight: 700, color: 'var(--heading)' }}>Oversikter</h2>
          <p style={{ marginBottom: 22, color: 'var(--muted)' }}>Håndkort og andre oversikter.</p>

          {overviewCategories.map((category) => (
            <section key={category.title} className="resource-chapter">
              <h3 className="resource-chapter-title">{category.title}</h3>
              <div>
                {category.items.map((resource) =>
                  renderResourceRow(resource, `${category.title}-${resource.title}`)
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {activeTab === "helsesekretaer" && (
        <Telefonrad key={`telefonrad-${focusedItemId ?? ""}`} initialOpenId={focusedItemId} />
      )}

      {activeTab === "kasuistikker" && (
        <Kasuistikker key={`kasus-${focusedItemId ?? ""}`} initialOpenId={focusedItemId} />
      )}

      {fraserMounted && (
        <div hidden={activeTab !== "fraser"}>
          <Frasekatalog />
        </div>
      )}

      {bilderMounted && (
        <div hidden={activeTab !== "bilder"}>
          <BildeMottak active={activeTab === "bilder"} />
        </div>
      )}

      {activeTab === "takster" && (
        <div style={{ marginTop: 20 }}>
          <Link
            href="/quiz"
            onClick={() => trackOpen({ slug: "quiz" })}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              marginBottom: 20,
              padding: '16px 20px',
              borderRadius: 14,
              border: '1px solid var(--border-soft)',
              background: 'var(--panel-2)',
              textDecoration: 'none',
              color: 'inherit'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: 22 }} aria-hidden="true">🚩</span>
              <div>
                <div style={{ fontWeight: 700, color: 'var(--heading)' }}>Takstquiz for helsesekretærer</div>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>Test deg selv på takstkombinasjoner – 42 pasientcaser</div>
              </div>
            </div>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--primary)', whiteSpace: 'nowrap' }}>Start quiz →</span>
          </Link>
          <Takstkartotek />
        </div>
      )}

      {previewResource && (
        <div
          style={{
            position: 'fixed',
            left: previewPosition.left,
            top: previewPosition.top,
            width: 520,
            height: 680,
            background: 'var(--panel)',
            border: '1px solid var(--border)',
            borderRadius: 14,
            boxShadow: '0 20px 40px rgba(var(--shade-rgb), 0.18)',
            overflow: 'hidden',
            zIndex: 50,
            opacity: 1,
            transform: 'translateY(0)',
            animation: 'pdfPreviewFadeIn 0.18s ease-out'
          }}
        >
          <div style={{
            padding: '12px 14px',
            borderBottom: '1px solid var(--border-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            background: 'var(--surface-2)'
          }}>
            <strong style={{ fontSize: 14, color: 'var(--heading)' }}>{previewResource.title}</strong>
            <button
              type="button"
              onClick={hidePdfPreview}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--muted)',
                cursor: 'pointer',
                fontSize: 18,
                lineHeight: 1
              }}
            >
              ×
            </button>
          </div>
          <div style={{ width: '100%', height: 'calc(100% - 49px)' }}>
            <PdfHoverPreview url={previewResource.url} />
          </div>
        </div>
      )}
    </section>
  );
}
