import type { Metadata } from "next";
import Link from "next/link";
import { CircleArt } from "@/components/circle-art";
import { MyCircles } from "@/components/circles";
export const metadata: Metadata = { title: "Thalassemia circles", description: "A small group of donors takes turns for one child with thalassemia, so parents do not have to search for blood every month." };
const STEPS = [
  ["The family makes a circle", "The child's blood group, how often, and the hospital. Never the child's full name."],
  ["Donors join with a link", "Friends, colleagues, or matching donors who live near the hospital."],
  ["We work out the turns", "Each donor rests for the full safe gap. If someone says no, the turn moves to the next person."],
];
export default function Page() {
  return (
    <div className="wrap stack" style={{ "--g": "clamp(40px, 6vw, 72px)", paddingTop: 28, paddingBottom: 80 } as React.CSSProperties}>
      <div className="two circlehero">
        <div className="stack" style={{ "--g": "20px" } as React.CSSProperties}>
          <h1>A few donors, taking turns for one child</h1>
          <p className="lead">Children with severe thalassemia need blood every two to five weeks, all their lives. In a circle, each donor gives only a few times a year, and parents stop searching every month.</p>
          <div className="row"><Link className="btn main" href="/circles/new">Start a circle</Link><Link className="btn line" href="/donate">Give blood in a circle</Link></div>
        </div>
        <div style={{ display: "grid", placeItems: "center" }}><CircleArt want={8} have={6} group="B+" turn={2} size={340} /></div>
      </div>
      <MyCircles />
      <ol className="next">{STEPS.map(([a, b], i) => <li key={a}><h2 style={{ fontSize: 26 }}>{i + 1}. {a}</h2><p>{b}</p></li>)}</ol>
      <p className="note" style={{ maxWidth: 760 }}>Parents, brothers and sisters should not give blood to the child, because it can cause problems, above all if the child later needs a transplant from them. Please ask people outside the close family.</p>
    </div>
  );
}
