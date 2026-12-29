import { AuthFrame } from "@/components/auth-frame";
import { ResetForm } from "@/components/password-forms";
export const metadata = { title: "Choose a new password" };
/** Outside the (auth) group, so that the link also works on a device that is still signed in. */
export default function Page() { return <AuthFrame><ResetForm /></AuthFrame>; }
