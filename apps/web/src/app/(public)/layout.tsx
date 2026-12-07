import { PublicFooter, PublicNav } from "@/components/landing/PublicNav";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg">
      <PublicNav />
      <main className="mx-auto max-w-3xl px-5 py-16">{children}</main>
      <PublicFooter />
    </div>
  );
}
