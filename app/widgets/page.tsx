import { redirect } from "next/navigation";

// The old widget page is now the Lenker tab; /widgets opens Helsetall.
export default function WidgetsPage() {
  redirect("/?fane=helsetall");
}
