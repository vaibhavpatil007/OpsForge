"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { API_URL } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Logo } from "../brand/Logo";
import { BRAND, IS_UPSTREAM_BRAND } from "@/lib/brand";

const links = [
  { href: "/#top", label: "Home" },
  { href: "/#paths", label: "Learning Paths" },
  { href: "/#labs", label: "Interactive Labs" },
  { href: "/#challenges", label: "Challenges" },
  { href: "/#technologies", label: "Technology Academy" },
  { href: "/about", label: "About" },
];

/** Sticky public navigation. Shows "Dashboard" instead of the auth CTAs when already signed in. */
export function PublicNav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    fetch(`${API_URL}/api/auth/me`, { credentials: "include" })
      .then((r) => setSignedIn(r.ok))
      .catch(() => {});
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={cn("sticky top-0 z-40 border-b transition-colors", scrolled ? "border-border bg-bg/85 backdrop-blur" : "border-transparent bg-transparent")}>
      <nav className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5" aria-label="Main">
        <Link href="/" aria-label={`${BRAND.name} home`}>
          <Logo markClassName="h-7 w-7" />
        </Link>
        <ul className="hidden flex-1 items-center gap-5 lg:flex">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="text-[13px] text-muted transition-colors hover:text-fg">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="ml-auto hidden items-center gap-2 lg:flex">
          {signedIn ? (
            <Link href="/dashboard" className="inline-flex h-8 items-center rounded-md bg-accent px-3.5 text-xs font-medium text-accent-fg hover:bg-accent/90">
              Go to dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className="inline-flex h-8 items-center rounded-md px-3 text-xs font-medium text-muted hover:text-fg">
                Sign in
              </Link>
              <Link href="/register" className="inline-flex h-8 items-center rounded-md bg-accent px-3.5 text-xs font-medium text-accent-fg hover:bg-accent/90">
                Get started
              </Link>
            </>
          )}
        </div>
        <button className="ml-auto rounded p-1.5 text-muted lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Toggle menu" aria-expanded={open}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </nav>
      {open && (
        <div className="border-t border-border bg-bg px-5 py-3 lg:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block py-2 text-sm text-muted">
              {l.label}
            </Link>
          ))}
          <div className="mt-2 flex gap-2">
            <Link href={signedIn ? "/dashboard" : "/login"} className="flex-1 rounded-md border border-border py-2 text-center text-sm">
              {signedIn ? "Dashboard" : "Sign in"}
            </Link>
            {!signedIn && (
              <Link href="/register" className="flex-1 rounded-md bg-accent py-2 text-center text-sm text-accent-fg">
                Get started
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo markClassName="h-7 w-7" />
          <p className="mt-3 max-w-xs text-xs leading-relaxed text-muted">A hands-on DevOps engineering academy: real lab environments, production-inspired challenges and validated projects.</p>
        </div>
        <div>
          <div className="label mb-3">Learn</div>
          <ul className="space-y-2 text-xs text-muted">
            <li><Link className="hover:text-fg" href="/#paths">Learning paths</Link></li>
            <li><Link className="hover:text-fg" href="/#labs">Interactive labs</Link></li>
            <li><Link className="hover:text-fg" href="/#challenges">Challenges</Link></li>
            <li><Link className="hover:text-fg" href="/#interview">Interview preparation</Link></li>
          </ul>
        </div>
        <div>
          <div className="label mb-3">Technologies</div>
          <ul className="space-y-2 text-xs text-muted">
            <li><Link className="hover:text-fg" href="/#technologies">Docker</Link></li>
            <li><Link className="hover:text-fg" href="/#technologies">Kubernetes</Link></li>
            <li><Link className="hover:text-fg" href="/#technologies">CI/CD, Terraform, Ansible <span className="text-subtle">· planned</span></Link></li>
          </ul>
        </div>
        <div>
          <div className="label mb-3">Company</div>
          <ul className="space-y-2 text-xs text-muted">
            <li><Link className="hover:text-fg" href="/about">About</Link></li>
            <li><Link className="hover:text-fg" href="/about#contact">Contact</Link></li>
            <li><Link className="hover:text-fg" href="/privacy">Privacy policy</Link></li>
            <li><Link className="hover:text-fg" href="/terms">Terms of service</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-5 py-4 text-2xs text-subtle">
          <span>
            © {new Date().getFullYear()} {BRAND.operator.name} ·{" "}
            <a className="hover:text-fg" href={BRAND.sourceCodeUrl} target="_blank" rel="noreferrer">
              Source code (AGPL-3.0)
            </a>
            {!IS_UPSTREAM_BRAND && (
              <>
                {" "}· Powered by{" "}
                <a className="hover:text-fg" href="https://github.com/vaibhavpatil007/OpsForge" target="_blank" rel="noreferrer">
                  OpsForge
                </a>
              </>
            )}
          </span>
          <span>Docker and Kubernetes are trademarks of their respective owners. {BRAND.name} is not affiliated with them.</span>
        </div>
      </div>
    </footer>
  );
}
