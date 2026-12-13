import AresriaGachaView from "@/components/AresriaGachaView";

export default async function AresriaWorldGachaPage({
  params,
}: {
  params: Promise<{ worldId: string }>;
}) {
  const { worldId } = await params;
  return <AresriaGachaView worldId={decodeURIComponent(worldId)} />;
}
