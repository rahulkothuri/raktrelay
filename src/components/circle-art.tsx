import { nice } from "./art";

/** The circle itself: one seat for each donor, joined by a tube, with the child's blood group in the middle. */
export function CircleArt({ want, have, turn = null, group, size = 300 }: { want: number; have: number; turn?: number | null; group: string; size?: number }) {
  const seats = Math.max(want, have), R = 112, r = Math.min(19, (Math.PI * R) / seats * 0.7), at = (i: number) => { const a = (i / seats) * 2 * Math.PI - Math.PI / 2; return [150 + R * Math.cos(a), 150 + R * Math.sin(a)] as const; };
  return (
    <svg className="ringart" role="img" aria-label={`${have} of ${want} donors in the circle`} width={size} height={size} viewBox="0 0 300 300">
      <circle cx="150" cy="150" r={R} fill="none" stroke="#f5cdd2" strokeWidth="13" /><circle cx="150" cy="150" r={R} fill="none" stroke="#eda6b0" strokeWidth="5" />
      <path d="M150 84s44 47 44 79a44 44 0 0 1-88 0c0-32 44-79 44-79z" fill="#fcedee" stroke="#f5cdd2" strokeWidth="3" />
      <text x="150" y="176" textAnchor="middle" fontSize={group.length > 2 ? 32 : 40} fill="#2b1821" style={{ fontFamily: "var(--serif)" }}>{nice(group)}</text>
      {Array.from({ length: seats }, (_, i) => { const [x, y] = at(i), on = i < have; return <g key={i}><circle cx={x} cy={y} r={r} fill={on ? "#eda6b0" : "#fffbfb"} stroke={i === turn ? "#2b1821" : on ? "#fff" : "#eda6b0"} strokeWidth={3} strokeDasharray={on ? undefined : "4 5"} />{on && <path d={`M${x - r * 0.4} ${y}l${r * 0.3} ${r * 0.32}l${r * 0.5} ${-r * 0.62}`} fill="none" stroke="#2b1821" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" />}</g>; })}
    </svg>
  );
}
