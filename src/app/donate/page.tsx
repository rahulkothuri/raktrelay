import type { Metadata } from "next";
import { Donate } from "@/components/donate";
export const metadata: Metadata = { title: "Give blood", description: "Join as a blood donor. We ask only when someone near you needs your group and it is safe for you to give." };
export default function Page() { return <Donate />; }
