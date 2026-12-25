import type { Metadata } from "next";
import { StopEmails } from "@/components/stop-emails";
export const metadata: Metadata = { title: "Stop emails", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) { return <StopEmails token={(await params).token} />; }
