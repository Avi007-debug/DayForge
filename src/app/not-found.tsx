import Link from "next/link";
import { Button } from "@/components/ui";
export default function NotFound() { return <main className="grid min-h-dvh place-content-center gap-4 px-5 text-center"><h1>This page doesn&apos;t exist</h1><Button asChild><Link href="/">Go to today</Link></Button></main>; }
