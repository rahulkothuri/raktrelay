import type { Metadata } from "next";
import { CampsPage } from "@/components/camps";
export const metadata: Metadata = { title: "Blood camps", description: "Upcoming blood donation camps in every state of India, from the government list." };
export default function Page() { return <CampsPage />; }
