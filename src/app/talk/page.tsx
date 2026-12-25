import type { Metadata } from "next";
import { Talk } from "@/components/talk";
export const metadata: Metadata = { title: "Talk to RaktRelay", description: "Say what blood you need in Hindi or English, and hear the nearest blood centres that list it." };
export default function Page() { return <Talk />; }
