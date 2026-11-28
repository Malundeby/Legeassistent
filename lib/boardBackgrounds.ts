/**
 * Ready-made backgrounds for the Lenker board: plain colours, gradients and a
 * few calm pictures drawn as SVG (so they load instantly and need no image
 * files). `dark` means light text reads better on it.
 */

export interface BoardBackground {
  id: string;
  label: string;
  group: "farge" | "gradient" | "bilde";
  css: string;
  dark?: boolean;
}

const svg = (body: string, w = 1600, h = 900) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}' preserveAspectRatio='xMidYMid slice'>${body}</svg>`
  )}") center / cover no-repeat`;

const mountains = svg(`
  <defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#cfe0ef'/><stop offset='1' stop-color='#f4efe6'/></linearGradient></defs>
  <rect width='1600' height='900' fill='url(#s)'/>
  <circle cx='1180' cy='250' r='90' fill='#fbe7c6' opacity='.8'/>
  <path d='M0 560 L220 380 L380 500 L560 300 L760 520 L940 360 L1120 540 L1320 340 L1600 520 L1600 900 L0 900Z' fill='#a9c2d8'/>
  <path d='M0 660 L180 520 L360 640 L520 500 L700 650 L900 520 L1080 660 L1280 540 L1460 640 L1600 580 L1600 900 L0 900Z' fill='#7f9fbd'/>
  <path d='M0 760 L200 660 L420 760 L640 660 L860 770 L1080 680 L1300 770 L1600 690 L1600 900 L0 900Z' fill='#56789b'/>`);

const waves = svg(`
  <rect width='1600' height='900' fill='#e8f1f3'/>
  <path d='M0 520 C260 460 420 600 700 540 S1200 440 1600 520 L1600 900 L0 900Z' fill='#cfe3e6'/>
  <path d='M0 620 C300 560 520 700 820 630 S1300 560 1600 640 L1600 900 L0 900Z' fill='#b3d3d8'/>
  <path d='M0 730 C280 680 560 790 860 730 S1340 670 1600 740 L1600 900 L0 900Z' fill='#95c1c8'/>`);

const contours = svg(
  `<rect width='1600' height='900' fill='#f3f0e8'/>` +
    Array.from({ length: 14 }, (_, i) => {
      const r = 60 + i * 55;
      return `<ellipse cx='${1150 - i * 6}' cy='${300 + i * 8}' rx='${r * 1.4}' ry='${r}' fill='none' stroke='#d8cfbd' stroke-width='2' opacity='${0.9 - i * 0.04}'/>`;
    }).join("") +
    Array.from({ length: 9 }, (_, i) => {
      const r = 40 + i * 50;
      return `<ellipse cx='260' cy='${720 - i * 4}' rx='${r * 1.3}' ry='${r}' fill='none' stroke='#ddd5c4' stroke-width='2'/>`;
    }).join("")
);

const dawn = svg(`
  <defs><linearGradient id='d' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#f7d9c4'/><stop offset='.55' stop-color='#f4e9dc'/><stop offset='1' stop-color='#e2e7df'/></linearGradient></defs>
  <rect width='1600' height='900' fill='url(#d)'/>
  <circle cx='800' cy='560' r='160' fill='#f9c9a3' opacity='.7'/>
  <path d='M0 620 C300 560 600 600 800 590 S1300 560 1600 620 L1600 900 L0 900Z' fill='#c8d4c3'/>
  <path d='M0 700 C360 650 700 720 1000 690 S1400 660 1600 700 L1600 900 L0 900Z' fill='#a9bba5'/>`);

const night = svg(
  `<defs><linearGradient id='n' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#1d2a3f'/><stop offset='1' stop-color='#3a4a63'/></linearGradient></defs>
  <rect width='1600' height='900' fill='url(#n)'/>` +
    Array.from({ length: 60 }, (_, i) => `<circle cx='${(i * 263) % 1600}' cy='${(i * 137) % 520}' r='${(i % 3) + 1}' fill='#fff' opacity='${0.25 + (i % 4) * 0.12}'/>`).join("") +
    `<path d='M0 700 L260 560 L470 680 L700 520 L940 690 L1180 560 L1400 680 L1600 600 L1600 900 L0 900Z' fill='#141d2c'/>`
);

export const BOARD_BACKGROUNDS: BoardBackground[] = [
  { id: "standard", label: "Standard", group: "farge", css: "transparent" },
  { id: "lys", label: "Lys grå", group: "farge", css: "#eef1f4" },
  { id: "sand", label: "Sand", group: "farge", css: "#efe8dc" },
  { id: "salvie", label: "Salvie", group: "farge", css: "#e3ebe2" },
  { id: "himmel", label: "Himmel", group: "farge", css: "#e2ecf6" },
  { id: "skifer", label: "Skifer", group: "farge", css: "#3b4554", dark: true },
  { id: "g-morgen", label: "Morgen", group: "gradient", css: "linear-gradient(135deg,#fde8d7 0%,#e7eefc 100%)" },
  { id: "g-hav", label: "Hav", group: "gradient", css: "linear-gradient(135deg,#d7eef1 0%,#c6d7ee 100%)" },
  { id: "g-eng", label: "Eng", group: "gradient", css: "linear-gradient(135deg,#e7f3dc 0%,#d3e6e4 100%)" },
  { id: "g-lyng", label: "Lyng", group: "gradient", css: "linear-gradient(135deg,#efe1f1 0%,#dfe4f6 100%)" },
  { id: "g-skumring", label: "Skumring", group: "gradient", css: "linear-gradient(135deg,#2f3c57 0%,#5b4a6e 100%)", dark: true },
  { id: "b-fjell", label: "Fjell", group: "bilde", css: mountains },
  { id: "b-bolger", label: "Bølger", group: "bilde", css: waves },
  { id: "b-kart", label: "Høydekart", group: "bilde", css: contours },
  { id: "b-gry", label: "Morgengry", group: "bilde", css: dawn },
  { id: "b-natt", label: "Natt", group: "bilde", css: night, dark: true }
];

export const backgroundById = (id: string) => BOARD_BACKGROUNDS.find((b) => b.id === id) ?? BOARD_BACKGROUNDS[0];
