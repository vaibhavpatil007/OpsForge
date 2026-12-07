"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { post } from "@/lib/api";
import { Button, ErrorBox } from "@/components/ui";
import { BRAND } from "@/lib/brand";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await post(`/api/auth/${mode}`, mode === "login" ? { email, password } : { email, password, displayName });
      const next = new URLSearchParams(window.location.search).get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full max-w-sm space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{mode === "login" ? "Sign in" : "Create your account"}</h2>
        <p className="mt-1 text-xs text-muted">{mode === "login" ? "Continue where you left off." : "Your progress, labs and notes are saved to your account."}</p>
      </div>
      {mode === "register" && (
        <label className="block space-y-1.5">
          <span className="label">Name</span>
          <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={80} autoComplete="name" />
        </label>
      )}
      <label className="block space-y-1.5">
        <span className="label">Email</span>
        <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
      </label>
      <label className="block space-y-1.5">
        <span className="label">Password</span>
        <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} />
        {mode === "register" && <span className="text-2xs text-subtle">At least 8 characters.</span>}
      </label>
      {error !== null && <ErrorBox error={error} />}
      <Button type="submit" variant="primary" size="md" className="w-full" loading={loading}>
        {mode === "login" ? "Sign in" : "Create account"}
      </Button>
      <p className="text-center text-xs text-muted">
        {mode === "login" ? (
          <>
            New to {BRAND.name}? <Link className="text-accent hover:underline" href="/register">Create an account</Link>
          </>
        ) : (
          <>
            Already have an account? <Link className="text-accent hover:underline" href="/login">Sign in</Link>
          </>
        )}
      </p>
    </form>
  );
}
