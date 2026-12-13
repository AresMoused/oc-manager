import AresriaAdminView from "@/components/AresriaAdminView";

export default async function AresriaWorldAdminPage({
  params,
}: {
  params: Promise<{ worldId: string }>;
}) {
  const { worldId } = await params;
  return <AresriaAdminView worldId={decodeURIComponent(worldId)} />;
}
