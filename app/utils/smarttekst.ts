/** Smart text and formatting in phrases. The code itself is shared with the browser extension. */
import "../../extension/smart.js";

export interface SmartPrompt {
  key: string;
  type: "felt" | "valg" | "valgfri";
  label: string;
  /** valg: the alternatives. */
  options?: string[];
  /** valgfri: the sentence that can be included. */
  text?: string;
}
export type SmartValues = Record<string, string | number | boolean | undefined>;
export interface SmartPhrase {
  prompts: SmartPrompt[];
  errors: string[];
  /** Finished text, still with formatting marks and possibly a cursor mark. */
  render(values?: SmartValues): string;
  missing(values?: SmartValues): number;
}
interface Smart {
  CURSOR: string;
  parse(text: string, now?: Date): SmartPhrase;
  plain(markup: string): string;
  html(markup: string): string;
  hasFormat(markup: string): boolean;
  visible(markup: string): string;
}

const smart = (globalThis as unknown as { LASmart: Smart }).LASmart;
export const parseSmart = smart.parse;
export const plainText = smart.plain;
/** Escaped HTML with only our own tags, safe for dangerouslySetInnerHTML. */
export const richHtml = smart.html;
export const hasFormat = smart.hasFormat;
export const withoutCursor = (text: string) => text.replaceAll(smart.CURSOR, "");
