import type { Metadata } from "next";
import { CircleForm } from "@/components/circles";
export const metadata: Metadata = { title: "Start a circle" };
export default function Page() { return <CircleForm />; }
