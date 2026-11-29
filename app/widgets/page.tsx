import { redirect } from "next/navigation";

// The old widget page is now the Lenker tab; /widgets opens the Widgets tab.
export default function WidgetsPage() {
  redirect("/?fane=widgets");
}
