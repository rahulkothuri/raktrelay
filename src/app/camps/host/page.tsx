import type { Metadata } from "next";
import { HostForm } from "@/components/host";
export const metadata: Metadata = { title: "Host a blood camp", description: "Plan a blood donation camp in India: see the team and beds you need, find a licensed blood centre nearby, and let people choose a time." };
export default function Page() { return <HostForm />; }
