"use client";

import { useState } from "react";
import { TAKST_BY_CODE, conflictPairs, kr, repetition, total, type Line } from "@/app/utils/takstoppslag";

interface Props {
  lines: Line[];
  onCount: (code: string, count: number) => void;
  onClear: () => void;
}

/** The takster picked so far: sum, and a warning if two of them don't go together. */
export default function TakstRegning({ lines, onCount, onClear }: Props) {
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const sum = total(lines);
  const pairs = conflictPairs(lines.map((l) => l.code));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lines.map((l) => (l.count > 1 ? `${l.code} x ${l.count}` : l.code)).join(", "));
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied(null), 1800);
  };

  return (
    <section className="tk-bill" aria-label="Regning">
      <div className="tk-bill-lines">
        {lines.map(({ code, count }) => {
          const takst = TAKST_BY_CODE.get(code);
          if (!takst) return null;
          const { max } = repetition(takst);
          return (
            <span key={code} className={`tk-bill-line${pairs.some((p) => p.includes(code)) ? " warn" : ""}`} title={takst.name}>
              <strong>{code}</strong>
              {max > 1 && (
                <>
                  <button type="button" aria-label={`Færre av ${code}`} disabled={count <= 1} onClick={() => onCount(code, count - 1)}>−</button>
                  <span aria-label={`Antall ${code}`}>{count}</span>
                  <button type="button" aria-label={`Flere av ${code}`} disabled={count >= max} onClick={() => onCount(code, count + 1)}>+</button>
                </>
              )}
              <button type="button" aria-label={`Fjern ${code}`} onClick={() => onCount(code, 0)}>×</button>
            </span>
          );
        })}
      </div>
      <div className="tk-bill-sum">
        <span>Honorar <strong>{kr(sum.honorar)}</strong></span>
        <span>Refusjon <strong>{kr(sum.refusjon)}</strong></span>
        <span>Egenandel <strong>{kr(sum.egenandel)}</strong></span>
        <span className="tk-bill-actions">
          <button type="button" onClick={copy}>{copied === "ok" ? "Kopiert" : copied === "failed" ? "Kunne ikke kopiere" : "Kopier koder"}</button>
          <button type="button" onClick={onClear}>Tøm</button>
        </span>
      </div>
      {lines.length > 1 && <p className={`tk-bill-status${pairs.length ? " warn" : ""}`} role="status">
        {pairs.length
          ? `Ugyldig kombinasjon: ${pairs.map(([a, b]) => `${a} og ${b}`).join(", ")}`
          : "Ingen av takstene er oppført som ugyldige sammen. Andre vilkår må du vurdere selv."}
      </p>}
    </section>
  );
}
