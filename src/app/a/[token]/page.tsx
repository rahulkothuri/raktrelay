import type { Metadata } from "next";
import { Answer } from "@/components/answer";
export const metadata: Metadata = { title: "Can you give blood?", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) { return <Answer token={(await params).token} />; }
