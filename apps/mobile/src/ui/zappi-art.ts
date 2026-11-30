/**
 * A vector illustration of the host's charger, drawn from the maker's published
 * dimensions and product views (no photos or logos). Ported from the mock-ups'
 * <nd-zappi> element; returns an SVG document for react-native-svg's SvgXml.
 *
 * - v2: Zappi v2 / v2.1, shield-shaped shell with a grey fascia, LCD, four
 *   buttons, a lightning-flash light, then the socket or the holstered plug.
 * - glo: Zappi GLO, a screen-free pill with a smoked strip and a round holster.
 *   Always tethered.
 */
export type ZappiModel = "v2" | "glo";
export type ZappiFinish = "white" | "black";
export type ZappiState = "available" | "busy" | "offline" | "fault";
export type ZappiSize = "lg" | "md" | "sm";

export interface ZappiOptions {
  readonly model: ZappiModel;
  readonly finish: ZappiFinish;
  readonly state: ZappiState;
  readonly size: ZappiSize;
  readonly tethered: boolean;
  /** Unique per drawing, so gradient and filter ids never collide. */
  readonly id: string;
}

/** Box sizes in points, so layouts never jump. */
export const ZAPPI_BOX = {
  lg: { width: 260, height: 340 },
  md: { width: 120, height: 160 },
  sm: { width: 44, height: 60 },
} as const;

const LIGHT = { available: "#3ddc97", busy: "#f2a33a", fault: "#ff6b5e", offline: "#3ddc97" };

interface Finish {
  f0: string;
  f1: string;
  f2: string;
  side0: string;
  side1: string;
  rim: string;
  edge: string;
  shade: string;
  fa0: string;
  fa1: string;
  fa2: string;
  faEdge: string;
  faHi: string;
  bolt: string;
  strip0: string;
  strip1: string;
  grille: string;
  bez0: string;
  bez1: string;
}

const FIN: Record<ZappiFinish, Finish> = {
  white: {
    f0: "#fbfbfc",
    f1: "#e7e9ec",
    f2: "#c3c7cc",
    side0: "#a4a8ae",
    side1: "#7d8187",
    rim: "rgba(255,255,255,.95)",
    edge: "rgba(0,0,0,.18)",
    shade: "rgba(20,24,30,.20)",
    fa0: "#a9acb0",
    fa1: "#8a8d92",
    fa2: "#74777c",
    faEdge: "rgba(0,0,0,.28)",
    faHi: "rgba(255,255,255,.45)",
    bolt: "rgba(255,255,255,.62)",
    strip0: "#d9dbde",
    strip1: "#b8bbc0",
    grille: "rgba(40,44,50,.38)",
    bez0: "#eef0f2",
    bez1: "#b9bdc2",
  },
  black: {
    f0: "#3a3c41",
    f1: "#222327",
    f2: "#141518",
    side0: "#2a2b2f",
    side1: "#0c0d0e",
    rim: "rgba(255,255,255,.28)",
    edge: "rgba(255,255,255,.10)",
    shade: "rgba(0,0,0,.35)",
    fa0: "#7f8287",
    fa1: "#62656a",
    fa2: "#4a4d52",
    faEdge: "rgba(0,0,0,.45)",
    faHi: "rgba(255,255,255,.22)",
    bolt: "rgba(255,255,255,.42)",
    strip0: "#1c1d20",
    strip1: "#08090a",
    grille: "rgba(0,0,0,.7)",
    bez0: "#4a4c51",
    bez1: "#151618",
  },
};

const CX = 126;
const BOLT = "M2.2-8.2 -5 1.4H-.4L-2 8.4 5.2-1.6H.6Z";
const V2_BODY =
  "M42 92C42 46 80 18 126 18C172 18 210 46 210 92L210 156C210 178 202 182 202 200L202 252Q202 262 193 264L133 280.6Q126 282.6 119 280.6L59 264Q50 262 50 252L50 200C50 182 42 178 42 156Z";
const V2_FASCIA =
  "M85 92A41 41 0 0 1 167 92L167 222C167 236 141 252 131 258.6Q126 261.6 121 258.6C111 252 85 236 85 222Z";
const GLO_BODY = "M62.5 81.5A63.5 63.5 0 0 1 189.5 81.5L189.5 216.5A63.5 63.5 0 0 1 62.5 216.5Z";

function plug(x: number, y: number, len: number, w: number, id: string): string {
  const t = w / 2;
  const b = w * 0.36;
  return `<g>
    <path d="M${x - t} ${y}Q${x - t} ${y - t * 1.05} ${x} ${y - t * 1.05}Q${x + t} ${y - t * 1.05} ${x + t} ${y}L${x + b + 1} ${y + len}Q${x} ${y + len + 4} ${x - b - 1} ${y + len}Z" fill="url(#${id}pl)"/>
    <path d="M${x - t + 1.5} ${y}Q${x - t + 1.5} ${y - t * 0.9} ${x} ${y - t * 0.9}" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M${x - t * 0.55} ${y + len * 0.1}L${x - b * 0.7} ${y + len * 0.82}" stroke="rgba(255,255,255,.16)" stroke-width="2.2" stroke-linecap="round"/>
    <rect x="${x - b * 0.55}" y="${y + len * 0.38}" width="${b * 1.1}" height="${len * 0.3}" rx="${b * 0.5}" fill="rgba(0,0,0,.35)"/>
    <path d="M${x - b + 1} ${y + len}L${x - b * 0.62} ${y + len + 12}H${x + b * 0.62}L${x + b - 1} ${y + len}Z" fill="#141517"/>
    <path d="M${x - b * 0.62 + 0.5} ${y + len + 3}H${x + b * 0.62 - 0.5}M${x - b * 0.62 + 0.8} ${y + len + 6.5}H${x + b * 0.62 - 0.8}M${x - b * 0.62 + 1.1} ${y + len + 10}H${x + b * 0.62 - 1.1}" stroke="rgba(255,255,255,.09)" stroke-width="1"/>
  </g>`;
}

function coil(id: string, sm: boolean): string {
  const w = sm ? 9 : 7;
  const loop = (o: number, by: number) =>
    `M${66 - o} 176C${44 - o} 182 ${30 - o} 206 ${30 - o} 240C${30 - o} 290 70 ${by} 126 ${by}C182 ${by} ${230 + o} 290 ${230 + o} 240C${230 + o} 206 ${214 + o} 182 ${194 + o} 176`;
  const stroke = (d: string) =>
    `<path d="${d}" fill="none" stroke="#111214" stroke-width="${w}" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="url(#${id}cb)" stroke-width="${w * 0.42}" stroke-linecap="round" transform="translate(-${w * 0.18} -${w * 0.2})" opacity=".9"/>`;
  return `<g>${stroke(loop(0, 314))}${stroke(loop(5, 322))}</g>`;
}

function tail(x: number, y: number, sm: boolean): string {
  const w = sm ? 9 : 7;
  const d = `M${x} ${y}C${x} ${y + 14} ${x + 4} ${y + 24} ${x + 26} ${y + 30}C${x + 50} ${y + 36} ${x + 80} ${y + 24} ${x + 96} ${y + 2}`;
  return (
    `<path d="${d}" fill="none" stroke="#111214" stroke-width="${w}" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="rgba(255,255,255,.13)" stroke-width="${w * 0.36}" stroke-linecap="round" transform="translate(-1.3 -1)"/>`
  );
}

function defs(id: string, F: Finish): string {
  const lin = (name: string, x2: string, y2: string, stops: string) =>
    `<linearGradient id="${id}${name}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops}</linearGradient>`;
  const stop = (o: string, c: string, op = "1") =>
    `<stop offset="${o}" stop-color="${c}" stop-opacity="${op}"/>`;
  return `<defs>
    ${lin("fr", "1", ".35", stop("0", F.f0) + stop(".55", F.f1) + stop("1", F.f2))}
    ${lin("sd", "1", "0", stop("0", F.side0) + stop("1", F.side1))}
    ${lin("vs", "0", "1", stop(".35", "#000", "0") + stop("1", F.shade))}
    ${lin("fa", ".6", "1", stop("0", F.fa0) + stop(".6", F.fa1) + stop("1", F.fa2))}
    ${lin("st", "1", "0", stop("0", F.strip0) + stop("1", F.strip1))}
    ${lin("bz", ".4", "1", stop("0", F.bez0) + stop("1", F.bez1))}
    ${lin("pl", "1", "0", stop("0", "#3a3c40") + stop(".45", "#26272a") + stop("1", "#101113"))}
    ${lin("cb", "0", "1", stop("0", "#fff", ".16") + stop("1", "#fff", ".05"))}
    <radialGradient id="${id}rc" cx=".42" cy=".38" r=".7">${stop("0", "#2a2b2e") + stop(".7", "#0d0e0f") + stop("1", "#050506")}</radialGradient>
    <radialGradient id="${id}fl" cx=".5" cy=".5" r=".5">${stop("0", "#000", ".75") + stop(".6", "#000", ".35") + stop("1", "#000", "0")}</radialGradient>
    <radialGradient id="${id}fh" cx=".5" cy=".5" r=".5">${stop("0", "#fff", ".07") + stop("1", "#fff", "0")}</radialGradient>
    <filter id="${id}b1" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="2.2"/></filter>
    <filter id="${id}b2" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="6"/></filter>
    <filter id="${id}b3" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="12"/></filter>
    <filter id="${id}sh" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter>
  </defs>`;
}

/** The unit's own light: spill behind it, bloom, the lit glyph and a hot core. */
function light(o: ZappiOptions, x: number, y: number, s: number, clip: string, extra = ""): string {
  if (o.state === "offline") return "";
  const c = LIGHT[o.state];
  const id = o.id;
  return `<g>
    <g clip-path="url(#${clip})"><ellipse fill="${c}" cx="${x}" cy="${y + 4}" rx="${Math.min(30 * s, 40)}" ry="${Math.min(27 * s, 36)}" opacity=".5" filter="url(#${id}b3)"/>${extra.replaceAll("{c}", c)}</g>
    <g transform="translate(${x} ${y}) scale(${s})">
      <path fill="${c}" d="${BOLT}" filter="url(#${id}b2)" opacity=".95" transform="scale(1.35)"/>
      <path fill="${c}" d="${BOLT}" filter="url(#${id}b1)"/>
      <path fill="${c}" d="${BOLT}"/>
      <path d="${BOLT}" fill="#fff" opacity=".42" transform="scale(.62)"/>
    </g>
  </g>`;
}

function floor(id: string): string {
  return `<ellipse cx="${CX + 4}" cy="330" rx="98" ry="8" fill="url(#${id}fh)"/><ellipse cx="${CX + 4}" cy="330" rx="74" ry="5" fill="url(#${id}fl)"/>`;
}

function drawV2(o: ZappiOptions, F: Finish): string {
  const { id, size, tethered } = o;
  const sm = size === "sm";
  const md = size === "md";
  const s = sm ? 2.6 : md ? 1.7 : 1.35;
  const lcd = sm
    ? ""
    : `<rect x="105" y="80" width="42" height="26" rx="2.5" fill="#15191b" stroke="rgba(0,0,0,.45)" stroke-width="1.2"/>
      <rect x="107" y="82" width="38" height="22" rx="1.5" fill="#1b2225"/>
      <path d="M107.5 82.5H144.5" stroke="rgba(255,255,255,.14)" stroke-width="1"/>
      ${md ? "" : `<g fill="rgba(150,190,200,.26)"><rect x="110" y="86" width="9" height="3" rx=".8"/><rect x="133" y="86" width="9" height="3" rx=".8"/><rect x="117" y="92" width="18" height="5" rx="1"/><rect x="110" y="100" width="14" height="2" rx=".8"/><rect x="128" y="100" width="14" height="2" rx=".8"/></g>`}`;
  const btn = (x: number, g: string) =>
    `<circle cx="${x}" cy="115.5" r="4.4" fill="#eceef0" stroke="rgba(0,0,0,.3)" stroke-width=".8"/>` +
    (md
      ? ""
      : `<path d="${g}" fill="none" stroke="#5d6166" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round"/>`);
  const buttons = sm
    ? ""
    : `<g>${btn(111, "M109 114h4M109 115.5h4M109 117h4")}${btn(121, "M119 114.4l2 2.2 2-2.2")}${btn(131, "M129 116.6l2-2.2 2 2.2")}${btn(141, "M141 113.5v4M139 115.5h4")}</g>`;
  const bezel = `<circle cx="126" cy="195" r="27.5" fill="url(#${id}bz)" stroke="${F.faEdge}" stroke-width="1"/>`;
  const socket = tethered
    ? `${bezel}<circle cx="126" cy="195" r="22" fill="url(#${id}rc)"/>${plug(126, 197, 66, 30, id)}`
    : `${bezel}<circle cx="126" cy="195" r="22.5" fill="${F.fa2}" opacity=".9"/>
      <path d="M126 173.5a21.5 21.5 0 1 1 0 43a21.5 21.5 0 1 1 0-43Z" fill="url(#${id}fa)" stroke="rgba(0,0,0,.35)" stroke-width="1"/>
      <path d="M112 182a18 18 0 0 1 28 0" fill="none" stroke="${F.faHi}" stroke-width="1.4" stroke-linecap="round"/>
      <rect x="119" y="211" width="14" height="6" rx="3" fill="${F.fa2}" stroke="rgba(0,0,0,.3)" stroke-width=".8"/>
      <path d="M118 166.5h16" stroke="rgba(0,0,0,.35)" stroke-width="2" stroke-linecap="round"/>`;
  return `${floor(id)}${tethered ? coil(id, sm) : ""}
    <path d="${V2_BODY}" transform="translate(4 7)" fill="#000" opacity=".55" filter="url(#${id}sh)"/>
    <path d="${V2_BODY}" transform="translate(8 0)" fill="url(#${id}sd)"/>
    <path d="${V2_BODY}" fill="url(#${id}fr)"/>
    <path d="${V2_BODY}" fill="url(#${id}vs)"/>
    <path d="${V2_BODY}" fill="none" stroke="${F.edge}" stroke-width="1"/>
    <path d="M45 150V92C45 50 82 21.5 126 21.5C150 21.5 172 30 186 44" fill="none" stroke="${F.rim}" stroke-width="2" stroke-linecap="round" opacity=".8"/>
    <clipPath id="${id}fc"><path d="${V2_FASCIA}"/></clipPath>
    <path d="${V2_FASCIA}" transform="translate(1.5 2)" fill="rgba(0,0,0,.3)" filter="url(#${id}b1)"/>
    <path d="${V2_FASCIA}" fill="url(#${id}fa)"/>
    <path d="${V2_FASCIA}" fill="none" stroke="${F.faEdge}" stroke-width="1.2"/>
    <path d="M87.5 150V92A38.5 38.5 0 0 1 150 62" fill="none" stroke="${F.faHi}" stroke-width="1.2" stroke-linecap="round"/>
    ${lcd}${buttons}
    <path d="${BOLT}" transform="translate(126 142) scale(${s})" fill="${F.bolt}"/>
    ${light(o, 126, 142, s, `${id}fc`)}
    ${socket}
    ${tethered ? tail(126, 275, sm) : ""}`;
}

function drawGlo(o: ZappiOptions, F: Finish): string {
  const { id, size } = o;
  const sm = size === "sm";
  const md = size === "md";
  const s = sm ? 2.3 : md ? 1.35 : 1.1;
  let dots = "";
  if (!sm) {
    const cols: [number, number, number][] = md
      ? [
          [19, 66, 136],
          [26, 72, 130],
        ]
      : [
          [18.5, 60, 142],
          [23.5, 64, 138],
          [28.5, 70, 132],
          [33.5, 80, 122],
        ];
    const step = md ? 5.5 : 4.4;
    const r = md ? 1.1 : 0.95;
    for (const [dx, y0, y1] of cols) {
      for (let y = y0; y <= y1; y += step) {
        dots += `<circle cx="${CX - dx}" cy="${y}" r="${r}"/><circle cx="${CX + dx}" cy="${y}" r="${r}"/>`;
      }
    }
    dots = `<g fill="${F.grille}">${dots}</g>`;
  }
  const tap =
    sm || md
      ? ""
      : `<path d="M122.5 30.5a5 5 0 0 1 0 5M125.5 29a8 8 0 0 1 0 8M128.5 27.5a11 11 0 0 1 0 11" fill="none" stroke="${F.grille}" stroke-width="1.1" stroke-linecap="round" transform="translate(-1 0)"/>`;
  const segGlow = `<rect fill="{c}" x="114" y="46" width="24" height="38" rx="12" opacity=".22"/>`;
  return `${floor(id)}${coil(id, sm)}
    <clipPath id="${id}gc"><path d="${GLO_BODY}"/></clipPath>
    <path d="${GLO_BODY}" transform="translate(4 7)" fill="#000" opacity=".55" filter="url(#${id}sh)"/>
    <path d="${GLO_BODY}" transform="translate(10 1)" fill="url(#${id}sd)"/>
    <path d="${GLO_BODY}" fill="url(#${id}fr)"/>
    <path d="${GLO_BODY}" fill="url(#${id}vs)"/>
    <path d="${GLO_BODY}" fill="none" stroke="${F.edge}" stroke-width="1"/>
    <path d="M65.5 160V81.5A60.5 60.5 0 0 1 162 33" fill="none" stroke="${F.rim}" stroke-width="2" stroke-linecap="round" opacity=".85"/>
    ${tap}${dots}
    <rect x="114" y="46" width="24" height="106" rx="12" fill="url(#${id}st)" stroke="rgba(0,0,0,.4)" stroke-width="1"/>
    <path d="M116.5 140V58A9.5 9.5 0 0 1 126 48.5" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="1" stroke-linecap="round"/>
    <path d="M116 87H136" stroke="rgba(0,0,0,.45)" stroke-width="1"/><path d="M116 88H136" stroke="rgba(255,255,255,.08)" stroke-width="1"/>
    <path d="${BOLT}" transform="translate(126 65) scale(${s * 0.9})" fill="${F.bolt}"/>
    ${light(o, 126, 65, s * 0.9, `${id}gc`, segGlow)}
    <circle cx="126" cy="216" r="50" fill="url(#${id}bz)" stroke="rgba(0,0,0,.4)" stroke-width="1"/>
    <path d="M82 206A44.5 44.5 0 0 1 150 178" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.4" stroke-linecap="round"/>
    <circle cx="126" cy="216" r="41" fill="url(#${id}rc)" stroke="rgba(0,0,0,.6)" stroke-width="1.5"/>
    <circle cx="126" cy="216" r="34" fill="none" stroke="rgba(255,255,255,.05)" stroke-width="1.5"/>
    ${plug(126, 210, 66, 34, id)}
    ${tail(126, 288, sm)}`;
}

/** The SVG document for one charger drawing. */
export function zappiXml(o: ZappiOptions): string {
  const F = FIN[o.finish];
  const body = o.model === "glo" ? drawGlo(o, F) : drawV2(o, F);
  return `<svg viewBox="0 0 260 340" preserveAspectRatio="xMidYMid meet">${defs(o.id, F)}${body}</svg>`;
}
