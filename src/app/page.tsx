import Link from "next/link";
import { Bag, Icon, Ring } from "@/components/art";
import { CampsPreview } from "@/components/camps";
import { CircleArt } from "@/components/circle-art";
import { QuickSearch, WhoCanGive } from "@/components/landing";

const STEPS = [
  ["You ask once", "Choose the blood group, how many units, and the hospital."],
  ["We check blood centres", "Government stock lists, nearest first, with how old each listing is."],
  ["We ask donors nearby", "Matching donors within 5 km, then 15, then 40, until someone says yes."],
  ["You see who is coming", "One link for the whole family, updated as it happens."],
];
const TUBE = "M1030 436C1030 610 820 632 560 632H190C40 632 30 792 180 792H1290";

export default function Home() {
  return (
    <>
      <div className="hero">
        <svg className="wide-tube" aria-hidden="true" width="1440" height="860" viewBox="0 0 1440 860" style={{ top: 0, left: "50%", marginLeft: -720 }}>
          <circle cx="1050" cy="250" r="235" fill="#fcedee" />
          <path d={TUBE} fill="none" stroke="#f5cdd2" strokeWidth="16" strokeLinecap="round" /><path d={TUBE} fill="none" stroke="#eda6b0" strokeWidth="7" strokeLinecap="round" />
          <path className="flow" d={TUBE} fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 46" />
          <Bag x={905} y={76} scale={1} />
        </svg>
        <section className="wrap copy">
          <h1>Someone nearby can give the blood you need.</h1>
          <p className="lead" style={{ maxWidth: 560 }}>Tell us the blood group and the hospital. We check blood centres first, then ask donors near you until someone says yes.</p>
          <QuickSearch />
          <p className="ortalk"><Link href="/talk" className="btn soft sm"><Icon name="mic" size={20} />Talk to RaktRelay</Link><span className="muted">Hindi or English, no typing</span></p>
          <div className="bubble" aria-hidden="true"><span className="face">R</span><span><strong>Yes, I can come</strong><br /><span className="muted small">Donor, 3.2 km away</span></span></div>
        </section>
        <div className="phone-only" aria-hidden="true">
          <svg width="390" height="378" viewBox="0 0 390 378" style={{ position: "static", margin: "6px 0 0" }}>
            <circle cx="215" cy="160" r="150" fill="#fcedee" />
            <path d="M215 290C215 372 40 318 40 378" fill="none" stroke="#f5cdd2" strokeWidth="13" /><path d="M215 290C215 372 40 318 40 378" fill="none" stroke="#eda6b0" strokeWidth="6" />
            <Bag x={130} y={42} scale={0.68} />
          </svg>
        </div>
        <ol className="wrap steps" aria-label="How it works">{STEPS.map(([a, b], i) => <li key={a}><span className="dot">{i + 1}</span><div><h3>{a}</h3><p>{b}</p></div></li>)}</ol>
      </div>

      <section className="band wrap"><WhoCanGive /></section>

      <section className="sect wrap two camps-split top-align">
        <div className="stack"><h2>Give at a camp near you</h2><p className="lead">Upcoming camps in every state, straight from the government list.</p><div className="row"><Link href="/camps" className="btn soft">See all camps</Link><Link href="/camps/host" className="btn line">Host a camp</Link></div></div>
        <CampsPreview />
      </section>

      <section className="wrap two" style={{ paddingBottom: "clamp(48px, 8vw, 100px)" }}>
        <div className="stack">
          <h2>Give when someone near you needs it</h2>
          <p className="lead">Sign up once. We ask only when your group matches, the hospital is close enough for you, and it is safe for you to give again.</p>
          <p className="lead">Your name and number stay hidden until you say yes. There are no points or prizes, because giving blood should never be paid.</p>
          <Link href="/donate" className="btn soft" style={{ alignSelf: "start" }}>Become a donor</Link>
        </div>
        <figure className="panel row" style={{ margin: 0, "--g": "26px" } as React.CSSProperties}>
          <Ring part={43 / 120} label="77" sub="days" size={170} />
          <figcaption className="grow" style={{ minWidth: 200 }}><h3>We count the days for you</h3><p className="muted" style={{ marginTop: 6 }}>90 days for men and 120 for women. Until then we do not ask, so you can rest.</p></figcaption>
        </figure>
      </section>

      <section className="band wrap two circlehero">
        <div className="stack">
          <h2>A few donors, one child</h2>
          <p className="lead">A child with severe thalassemia needs blood every two to five weeks. In a circle, a small group takes turns, and we work out whose turn is safe and next.</p>
          <div className="row"><Link href="/circles" className="btn soft" style={{ background: "#fff" }}>How circles work</Link></div>
        </div>
        <div style={{ display: "grid", placeItems: "center" }}><CircleArt want={8} have={6} group="B+" turn={2} /></div>
      </section>
    </>
  );
}
