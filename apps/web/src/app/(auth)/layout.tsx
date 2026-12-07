import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { BRAND } from "@/lib/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <div className="hidden w-[44%] flex-col justify-between border-r border-border bg-panel p-10 lg:flex">
        <Link href="/" aria-label={`${BRAND.name} home`}>
          <Logo markClassName="h-7 w-7" />
        </Link>
        <div className="max-w-md">
          <h1 className="text-2xl font-semibold tracking-tight">Build skills. Break things. Master engineering.</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Every lab gives you a private Linux environment with its own Docker Engine. Run real commands, break things, fix them, and get validated on the actual state of your environment.
          </p>
          <div className="mt-8 overflow-hidden rounded-lg border border-border bg-bg font-mono text-xs leading-6">
            <div className="flex h-7 items-center gap-1.5 border-b border-border px-3">
              <span className="h-2 w-2 rounded-full bg-subtle/50" />
              <span className="h-2 w-2 rounded-full bg-subtle/50" />
              <span className="h-2 w-2 rounded-full bg-subtle/50" />
            </div>
            <div className="px-4 py-3">
              <div>
                <span className="text-info">lab@opsforge</span>:<span className="text-ok">~/lab</span>$ docker network create app-net
              </div>
              <div className="text-muted">9f3c1d2e8b7a…</div>
              <div>
                <span className="text-info">lab@opsforge</span>:<span className="text-ok">~/lab</span>$ docker run -d --name api --network app-net nginx:alpine
              </div>
              <div className="text-muted">c41a09e77f12…</div>
              <div>
                <span className="text-info">lab@opsforge</span>:<span className="text-ok">~/lab</span>$ <span className="animate-pulseDot">▍</span>
              </div>
            </div>
          </div>
        </div>
        <div className="text-2xs text-subtle">Beginner → Intermediate → Advanced → Expert</div>
      </div>
      <div className="flex flex-1 items-center justify-center p-6">{children}</div>
    </div>
  );
}
