import { redirect } from "next/navigation";

/** Legacy admin URL → fantasy worldline admin. */
export default function AresriaAdminRedirect() {
  redirect("/aresria/w/aresria/admin");
}
