"use client";

import { memo, useState } from "react";
import type { Takst } from "@/app/utils/takstkartotek";
import { TAKST_BY_CODE, amounts, combination, kr, repetition } from "@/app/utils/takstoppslag";

interface Props {
  takst: Takst;
  open: boolean;
  favorite: boolean;
  inBill: boolean;
  /** Code in the bill that this takst cannot be combined with. */
  blockedBy: string | null;
  /** Shown when the hit is outside the chosen filter. */
  outside: boolean;
  /** Codes in the chosen filter, listed first among the combinations. */
  relevant: Set<string>;
  onToggle: (code: string) => void;
  onFavorite: (code: string) => void;
  onBill: (code: string) => void;
  onLookup: (code: string) => void;
}

/** One takst: amounts at a glance, wording and combinations when opened. */
function TakstRad({ takst, open, favorite, inBill, blockedBy, outside, relevant, onToggle, onFavorite, onBill, onLookup }: Props) {
  const a = amounts(takst);
  const detailsId = `takst-${takst.code}`;
  return (
    <li className={`tk-row${open ? " open" : ""}${blockedBy ? " blocked" : ""}`}>
      <div className="tk-row-line">
        <button type="button" className="tk-row-main" aria-expanded={open} aria-controls={detailsId} onClick={() => onToggle(takst.code)}>
          <span className="tk-code">{takst.code}</span>
          <span className="tk-name">
            {takst.name}{" "}
            {blockedBy && <span className="tk-tag warn">Ikke med {blockedBy}</span>}
            {outside && <span className="tk-tag">Utenfor filteret</span>}
          </span>
          <span className="tk-amount total" data-label="Hon.">{kr(a.honorar)}</span>
          <span className="tk-amount" data-label="Ref.">{kr(a.refusjon)}</span>
          <span className="tk-amount" data-label="Egen.">{kr(a.egenandel)}</span>
          <span className="tk-rep">{repetition(takst).text}</span>
        </button>
        <button
          type="button"
          className={`tk-icon${favorite ? " on" : ""}`}
          aria-pressed={favorite}
          aria-label={`Favoritt: ${takst.code}`}
          title={favorite ? "Fjern fra favoritter" : "Legg til i favoritter"}
          onClick={() => onFavorite(takst.code)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" />
          </svg>
        </button>
        <button
          type="button"
          className={`tk-icon${inBill ? " on" : ""}`}
          aria-pressed={inBill}
          aria-label={`Regning: ${takst.code}`}
          title={inBill ? "Fjern fra regningen" : "Legg til i regningen"}
          onClick={() => onBill(takst.code)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={inBill ? "M5 12.5l4.5 4.5L19 7.5" : "M12 5v14M5 12h14"} />
          </svg>
        </button>
      </div>
      {open && (
        <div className="tk-details" id={detailsId}>
          <p className="tk-wording">{takst.ord}</p>
          <Combinations takst={takst} relevant={relevant} onLookup={onLookup} />
        </div>
      )}
    </li>
  );
}

export default memo(TakstRad);

function Combinations({ takst, relevant, onLookup }: { takst: Takst; relevant: Set<string>; onLookup: (code: string) => void }) {
  const [showAll, setShowAll] = useState(false);
  const c = combination(takst);
  if (c.kind === "none") return <p className="tk-comb-title">Ingen ugyldige kombinasjoner er oppført</p>;
  if (c.kind === "all") return <p className="tk-comb-title">Kan ikke kombineres med andre takster</p>;

  const near = c.codes.filter((code) => relevant.has(code));
  const shown = showAll || near.length === 0 ? c.codes : near;
  const hidden = c.codes.length - shown.length;
  return (
    <>
      <p className="tk-comb-title">{c.kind === "only" ? "Kan bare kombineres med" : "Kan ikke kombineres med"}</p>
      <div className="tk-comb">
        {shown.map((code) => {
          const other = TAKST_BY_CODE.get(code);
          return other ? (
            <button key={code} type="button" title={other.name} onClick={() => onLookup(code)}>
              {code}
            </button>
          ) : (
            <span key={code} title="Ikke med i dette kartoteket">{code}</span>
          );
        })}
        {hidden > 0 && (
          <button type="button" className="more" onClick={() => setShowAll(true)}>
            Vis {hidden} til utenfor filteret
          </button>
        )}
      </div>
    </>
  );
}
