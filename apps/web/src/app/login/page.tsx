"use client";

import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import { GoogleLogin } from "@react-oauth/google";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function LoginForm() {
  const { user, loginWithGoogleIdToken } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/my-team";
  const [error, setError] = useState<string | null>(null);
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (user) {
      router.replace(next);
    }
  }, [user, next, router]);

  if (user) {
    return (
      <PageShell className="flex items-center justify-center py-24 text-center text-muted">
        Redirecting…
      </PageShell>
    );
  }

  return (
    <PageShell narrow className="flex flex-col justify-center gap-8 py-16">
      <div className="text-center">
        <h1 className="page-title justify-center text-center">Sign in</h1>
        <p className="mt-2 text-sm text-muted">
          Use Google to connect your fantasy team and save targets.
        </p>
      </div>

      {!clientId ? (
        <div className="rounded-lg border border-amber-600/40 bg-amber-50 p-4 text-sm text-amber-950">
          Set <code className="font-mono text-ink">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> in{" "}
          <code className="font-mono text-ink">apps/web/.env.local</code> (same value as API{" "}
          <code className="font-mono text-ink">GOOGLE_CLIENT_ID</code>).
        </div>
      ) : (
        <div className="flex justify-center">
          <GoogleLogin
            onSuccess={async (res) => {
              if (!res.credential) {
                setError("No credential returned from Google");
                return;
              }
              setError(null);
              try {
                await loginWithGoogleIdToken(res.credential);
                router.push(next);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Login failed");
              }
            }}
            onError={() => setError("Google sign-in failed")}
            useOneTap
            theme="outline"
            shape="rectangular"
            text="signin_with"
          />
        </div>
      )}

      {error && (
        <p className="text-center text-sm text-red-700" role="alert">
          {error}
        </p>
      )}

      <div className="text-center">
        <Link href="/players">
          <Button variant="ghost">Browse players without signing in</Button>
        </Link>
      </div>
    </PageShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <PageShell className="flex items-center justify-center py-24 text-center text-muted">
          Loading…
        </PageShell>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
