import Navbar from "@/components/Navbar";

/**
 * The site navbar is rendered per page (not in the root layout), and the
 * Aresria views never included it. This segment layout restores the shared
 * header for the worldline selector, each world's gacha, and the admin pages.
 */
export default function AresriaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <Navbar />
      <div className="flex-1">{children}</div>
    </>
  );
}
