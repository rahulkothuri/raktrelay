"use client";
import { useState, type ReactNode } from "react";
import { Icon } from "./art";

export interface Pin { lat: number; lon: number; label: string; old?: boolean }
const W = 640, H = 480;
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
/** Size of the whole world in map pixels. AWS counts 256-pixel tiles at double density, so one zoom step less here. */
const world = (z: number) => 256 * 2 ** (z - 1);

export function project(lat: number, lon: number, c: { lat: number; lon: number }, z: number) {
  const x = ((lon - c.lon) / 360) * world(z), y = ((mercY(c.lat) - mercY(lat)) / (2 * Math.PI)) * world(z);
  return { x: 50 + (x / W) * 100, y: 50 + (y / H) * 100 };
}
export const kmToPercent = (km: number, lat: number, z: number) => ((km / (40075 * Math.cos((lat * Math.PI) / 180))) * world(z) * 100) / W;

/** A plain picture from Amazon Location with our own pins on top. No map script runs on the visitor's phone. */
export function AreaMap({ lat, lon, pins = [], rings = [], label, children }: { lat: number; lon: number; pins?: Pin[]; rings?: { km: number; next?: boolean }[]; label: string; children?: ReactNode }) {
  const [broken, setBroken] = useState(false);
  const c = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
  const reach = Math.max(0, ...rings.map((r) => r.km));
  let z = 14;
  while (z > 9 && (kmToPercent(reach, lat, z) > 42 || pins.some((p) => { const q = project(p.lat, p.lon, c, z); return q.x < 22 || q.x > 78 || q.y < 26 || q.y > 84; }))) z--;
  const me = project(lat, lon, c, z);
  return (
    <div className="map" role="img" aria-label={label}>
      <div className="sheet">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {!broken && <img src={`/api/map?lat=${c.lat}&lon=${c.lon}&z=${z}`} alt="" width={W} height={H} onError={() => setBroken(true)} />}
        {rings.map((r) => { const w = kmToPercent(r.km, lat, z) * 2; return <span key={r.km} className={r.next ? "ring next-ring" : "ring"} style={{ left: `${me.x}%`, top: `${me.y}%`, width: `${w}%`, aspectRatio: 1 }} />; })}
        {pins.map((p, i) => { const q = project(p.lat, p.lon, c, z); return q.x > 0 && q.x < 100 && q.y > 0 && q.y < 100 ? <span key={i} className={p.old ? "pin old" : "pin"} style={{ left: `${q.x}%`, top: `${q.y}%` }}>{p.label}</span> : null; })}
        <span className="hosp" style={{ left: `${me.x}%`, top: `${me.y}%` }}><Icon name="plus" size={22} width={3} /></span>
      </div>
      {!broken && <span className="credit">Map © HERE</span>}
      {children}
    </div>
  );
}
