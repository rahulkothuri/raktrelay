import type { ReactNode } from "react";
import type { Group } from "@/lib/blood";

const PATHS = {
  pin: <><path d="M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z" /><circle cx="12" cy="9.500" r="2.500" /></>,
  cal: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M8 3v4M16 3v4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7" /></>,
  phone: <path d="M6 3h3l2 5-2.500 1.500a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z" />,
  ok: <path d="M5 12.500l4.500 4.500L19 7.500" />,
  share: <path d="M12 15V4M8 8l4-4 4 4M5 13v7h14v-7" />,
  drop: <path d="M12 3s6.500 7 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10 12 3 12 3z" />,
  lock: <><rect x="5" y="10" width="14" height="10" rx="3" /><path d="M8 10V8a4 4 0 0 1 8 0v2" /></>,
  home: <path d="M4 11l8-7 8 7v8a1.500 1.500 0 0 1-1.500 1.500H15v-6H9v6H5.500A1.500 1.500 0 0 1 4 19z" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3" /></>,
  bed: <path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 15h18M6 10V7a1.500 1.500 0 0 1 1.500-1.500h9A1.500 1.500 0 0 1 18 7v3" />,
  people: <><circle cx="9" cy="8.500" r="3.500" /><path d="M2.500 20c0-3.800 2.800-6 6.500-6s6.500 2.200 6.500 6M16 5.500a3.500 3.500 0 0 1 0 6.200M18 14.600c2.200.8 3.500 2.700 3.500 5.400" /></>,
  clock: <><circle cx="12" cy="12" r="8.500" /><path d="M12 7.500V12l3 2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
};
export function Icon({ name, size = 22, width = 1.7 }: { name: keyof typeof PATHS; size?: number; width?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">{PATHS[name]}</svg>;
}
/** A real minus sign, so O− never reads as a hyphen. */
export const nice = (g: string) => g.replace("-", "\u2212");
export const abo = (g: string) => g.replace(/[+-]/, "");

export function Tag({ group, size = 56 }: { group: Group | string; size?: number }) {
  return <div className={`tag ${abo(group)}`} style={{ width: size, height: size, borderRadius: Math.max(8, size / 6), fontSize: size * (group.length > 2 ? 0.38 : 0.46) }}><i style={{ height: Math.max(6, size * 0.17) }} /><b>{nice(group)}</b></div>;
}
export function Logo() {
  return <><svg aria-hidden="true" width="31" height="31" viewBox="0 0 30 30"><path d="M10 4s7 7.500 7 12.500a7 7 0 0 1-14 0C3 11.500 10 4 10 4z" fill="#c2203b" /><path d="M21 9s6 6.500 6 10.800a6 6 0 0 1-12 0C15 15.500 21 9 21 9z" fill="#f5cdd2" stroke="#fff" strokeWidth="1.500" /></svg>RaktRelay</>;
}
/** Blood bag, 250 by 350, for use inside an svg. */
export function Bag({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M95 -34h60v34h-60z" fill="none" stroke="#f5cdd2" strokeWidth="7" strokeLinejoin="round" />
      <rect width="250" height="330" rx="42" fill="#fff4f5" stroke="#f5cdd2" strokeWidth="3" />
      <path d="M14 104C60 84 100 124 142 104S214 88 236 100V282a34 34 0 0 1-34 34H48a34 34 0 0 1-34-34z" fill="#f3bcc4" />
      <path d="M14 122C62 140 96 98 144 118S216 132 236 116V282a34 34 0 0 1-34 34H48a34 34 0 0 1-34-34z" fill="#eda6b0" />
      <path d="M30 40c0-8 6-14 14-14" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
      <rect x="42" y="92" width="166" height="170" rx="14" fill="#fff" /><path d="M42 106a14 14 0 0 1 14-14h138a14 14 0 0 1 14 14v18H42z" fill="#3f78cf" />
      <text x="125" y="204" textAnchor="middle" fontSize="76" fill="#2b1821" style={{ fontFamily: "var(--serif)" }}>O+</text>
      <path d="M66 228h118M66 242h74" stroke="#f5cdd2" strokeWidth="5" strokeLinecap="round" /><path d="M68 330v20M182 330v20" stroke="#f5cdd2" strokeWidth="13" strokeLinecap="round" /><path d="M125 328v28" stroke="#eda6b0" strokeWidth="16" strokeLinecap="round" />
    </g>
  );
}
/** Progress ring towards the next safe donation. */
export function Ring({ part, label, sub, size = 150 }: { part: number; label: string; sub: string; size?: number }) {
  const c = 2 * Math.PI * 62;
  return (
    <svg role="img" aria-label={`${label} ${sub}`} width={size} height={size} viewBox="0 0 150 150">
      <circle cx="75" cy="75" r="62" fill="none" stroke="#fff" strokeWidth="13" />
      {part > 0 && <circle cx="75" cy="75" r="62" fill="none" stroke="#eda6b0" strokeWidth="13" strokeLinecap="round" strokeDasharray={`${c * Math.min(1, part)} ${c}`} transform="rotate(-90 75 75)" />}
      <text x="75" y="82" textAnchor="middle" fontSize={label.length > 3 ? 30 : 42} fill="#2b1821" style={{ fontFamily: "var(--serif)" }}>{label}</text>
      <text x="75" y="102" textAnchor="middle" fontSize="15" fill="#6e5862">{sub}</text>
    </svg>
  );
}
export const Note = ({ children }: { children: ReactNode }) => <p className="note">{children}</p>;
