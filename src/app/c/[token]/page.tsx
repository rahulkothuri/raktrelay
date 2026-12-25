import type { Metadata } from "next";
import { CampPage } from "@/components/camp-page";
import { hourText } from "@/lib/host";
import { campByToken } from "@/lib/server/host";

type Props = { params: Promise<{ token: string }> };
/** The title shows in WhatsApp and other apps when the link is shared. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const base: Metadata = { title: "Blood camp", robots: { index: false, follow: false }, referrer: "no-referrer" };
  const c = await campByToken((await params).token).catch(() => null);
  if (!c) return base;
  const day = new Date(`${c.day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const title = `${c.title} blood camp`, description = c.status === "cancelled" ? "This camp was cancelled." : `${day}, ${hourText(c.from_hour)} to ${hourText(c.to_hour)}, ${c.venue}. Choose your time.`;
  return { ...base, title, description, openGraph: { title, description, siteName: "RaktRelay", type: "website" } };
}
export default async function Page({ params }: Props) { return <CampPage token={(await params).token} />; }
