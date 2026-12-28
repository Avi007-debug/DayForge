"use client";
import { Button } from "@/components/ui";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main className="grid min-h-dvh place-content-center gap-4 px-5 text-center"><h1>This page hit a problem</h1><p className="text-muted">Your data is safe. Reload to continue.</p><Button onClick={reset}>Reload</Button></main>; }
