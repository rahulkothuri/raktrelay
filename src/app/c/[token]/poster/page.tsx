import type { Metadata } from "next";
import { Poster } from "@/components/poster";
export const metadata: Metadata = { title: "Camp poster", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) { return <Poster token={(await params).token} />; }
