"use client";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "./client";

/** `near` is the full address line, for pages that need the town as well as the name. */
export interface Spot { name: string; lat: number; lon: number; near?: string }
interface Place { title: string; label: string; lat: number; lon: number }

/** Search box for hospitals and areas in India, with keyboard support. */
export function PlaceInput({ label, hint, value, onChange, placeholder }: { label: string; hint?: string; value: Spot | null; onChange: (s: Spot | null) => void; placeholder?: string }) {
  const id = useId(), [text, setText] = useState(value?.name ?? ""), [list, setList] = useState<Place[]>([]), [at, setAt] = useState(0), [msg, setMsg] = useState("");
  const typed = useRef(false);
  const [seen, setSeen] = useState(value);
  if (value !== seen) { setSeen(value); if (value) setText(value.name); }

  useEffect(() => {
    if (!typed.current || text.trim().length < 3) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const { places } = await api<{ places: Place[] }>("/api/places", "POST", { q: text.trim() });
        if (live) { setList(places); setAt(0); setMsg(places.length ? "" : "Nothing found. Try the area or city name."); }
      } catch (e) { if (live) { setList([]); setMsg((e as Error).message); } }
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [text]);

  function pick(p: Place) { typed.current = false; setText(p.title); setList([]); setMsg(""); onChange({ name: p.title.slice(0, 160), lat: p.lat, lon: p.lon, near: p.label.slice(0, 300) }); }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="input" role="combobox" aria-expanded={list.length > 0} aria-controls={`${id}-l`} aria-autocomplete="list" aria-activedescendant={list.length ? `${id}-${at}` : undefined}
        value={text} placeholder={placeholder} autoComplete="off" maxLength={100}
        onChange={(e) => { typed.current = true; setText(e.target.value); if (value) onChange(null); if (e.target.value.trim().length < 3) { setList([]); setMsg(""); } }}
        onBlur={() => setTimeout(() => setList([]), 150)}
        onKeyDown={(e) => {
          if (!list.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setAt((at + 1) % list.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAt((at + list.length - 1) % list.length); }
          else if (e.key === "Enter") { e.preventDefault(); pick(list[at]!); }
          else if (e.key === "Escape") setList([]);
        }} />
      {list.length > 0 && <ul className="options" id={`${id}-l`} role="listbox" aria-label={label}>
        {list.map((p, i) => <li key={i} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => { e.preventDefault(); pick(p); }}>{p.title}<span>{p.label === p.title ? "" : p.label.replace(`${p.title}, `, "")}</span></li>)}
      </ul>}
      {(msg || hint) && <small className="hint" role={msg ? "status" : undefined}>{msg || hint}</small>}
    </div>
  );
}
