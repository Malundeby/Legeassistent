import { redirect } from "next/navigation";

// The old widget page is now the Lenker tab; /widgets opens Nyheter og tall.
export default function WidgetsPage() {
  redirect("/?fane=nyheter");
}
