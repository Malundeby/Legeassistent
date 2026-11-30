"use client";

import { useRef, useState, type ReactNode } from "react";
import PdfUtfyller, {
  type LocalPdf,
} from "@/app/components/skjema/PdfUtfyller";
import { MAX_UPLOAD_BYTES, checkPdfUpload } from "@/app/utils/pdfSkjema";

/**
 * Opens a PDF from the user's own machine in the form filler. The file is read
 * into memory in the browser; it is never uploaded, and nothing is stored.
 */
export default function EgenPdf({
  workerSrc,
  children,
}: {
  workerSrc: string;
  children?: ReactNode;
}) {
  const [file, setFile] = useState<LocalPdf | null>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const open = async (f: File | undefined) => {
    setError("");
    if (!f) return;
    const problem = checkPdfUpload(
      f.name,
      f.type,
      f.size,
      new Uint8Array(await f.slice(0, 1024).arrayBuffer()),
    );
    if (problem) {
      setError(problem);
      return;
    }
    setFile({ bytes: new Uint8Array(await f.arrayBuffer()), name: f.name });
  };

  if (file)
    return (
      <PdfUtfyller
        file={file}
        workerSrc={workerSrc}
        onClose={() => setFile(null)}
      />
    );

  return (
    <main>
      {children}
      <div
        className={`section egen-pdf${over ? " over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void open(e.dataTransfer.files?.[0]);
        }}
      >
        <style>{`.egen-pdf{margin-top:20px;border:2px dashed var(--border,#ccd);text-align:center;padding:28px 16px}
.egen-pdf.over{border-color:var(--primary,#2563eb);background:rgba(37,99,235,.05)}
.egen-pdf p{margin:8px 0}.egen-pdf button.cta-link{border:0;cursor:pointer}.egen-pdf .muted{font-size:13px;opacity:.75}`}</style>
        <p style={{ marginTop: 0 }}>
          <strong>Åpne en PDF fra maskinen din</strong> for å legge på signatur,
          stempel, tekst og kryss.
        </p>
        <p>
          <button
            type="button"
            className="cta-link"
            onClick={() => inputRef.current?.click()}
          >
            Velg PDF
          </button>{" "}
          eller dra filen hit.
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(e) => {
            void open(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {error && (
          <p className="pu-error" role="alert" style={{ color: "#b91c1c" }}>
            {error}
          </p>
        )}
        <p className="muted">
          Bare PDF, inntil {MAX_UPLOAD_BYTES / 1024 / 1024} MB. Filen åpnes i
          nettleseren din og sendes ikke til Legeassistent. Ingenting lagres.
          Word-filer må lagres som PDF først.
        </p>
      </div>
    </main>
  );
}
