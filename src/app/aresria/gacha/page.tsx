import { redirect } from "next/navigation";

/** Legacy gacha URL → worldline selection. */
export default function AresriaGachaRedirect() {
  redirect("/aresria");
}
