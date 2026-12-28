import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";
export default function Page() { return <Suspense><AuthForm mode="login" /></Suspense>; }
