import { PublicFooter } from "@/features/public/PublicFooter";
import { PublicHeader } from "@/features/public/PublicHeader";

export function ShopShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="text-text min-h-dvh">
      <title>{`${title} · AarogyaHub`}</title>
      <PublicHeader />
      <main className="animate-page mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-8">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
