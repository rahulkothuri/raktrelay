import type { Metadata } from "next";
import { CirclePage } from "@/components/circle-page";
/** Nothing about the child goes into the title, because it shows in chat apps when the link is shared. */
export const metadata: Metadata = { title: "Thalassemia circle", description: "Join a small group of donors who take turns for one child.", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) { return <CirclePage token={(await params).token} />; }
