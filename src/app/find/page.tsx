import type { Metadata } from "next";
import { Find } from "@/components/find";
export const metadata: Metadata = { title: "Find blood", description: "Search live blood stock at licensed blood centres near any hospital in India." };
export default async function Page({ searchParams }: { searchParams: Promise<{ go?: string }> }) { return <Find go={(await searchParams).go === "1"} />; }
