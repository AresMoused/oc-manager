import { notFound } from "next/navigation";
import AresriaGachaView from "@/components/AresriaGachaView";
import { findWorldline } from "@/lib/aresriaWorldlines";
import { readWorldlineCatalog } from "@/lib/aresriaWorldlinesServer";

export const dynamic = "force-dynamic";

export default async function AresriaWorldGachaPage({
  params,
}: {
  params: Promise<{ worldId: string }>;
}) {
  const { worldId } = await params;
  const id = decodeURIComponent(worldId);
  const catalog = await readWorldlineCatalog();
  const worldline = findWorldline(catalog, id);
  // Deleted or unknown worldlines cannot be opened.
  if (!worldline) notFound();
  return <AresriaGachaView worldId={worldline.id} />;
}
