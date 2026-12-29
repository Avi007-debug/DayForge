import { Suspense } from "react";
import { mailReady } from "@/server/mail";
import { AuthForm } from "@/components/auth-form";
export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";
export default function Page() { return <Suspense><AuthForm mode="login" canReset={mailReady()} /></Suspense>; }
