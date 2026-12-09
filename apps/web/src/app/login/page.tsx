"use client";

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
      <main className="flex flex-1 items-center justify-center py-24 text-zinc-500">
        Redirecting…
      </main>
    );
  }

  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col justify-center gap-8 px-6 py-16">
      <div className="text-center">
        <h1 className="text-2xl font-bold">Sign in</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Use Google to connect your fantasy team and save targets.
        </p>
      </div>

      {!clientId ? (
        <div className="rounded-lg border border-amber-800/50 bg-amber-950/30 p-4 text-sm text-amber-200">
          Set <code className="text-amber-100">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> in{" "}
          <code className="text-amber-100">apps/web/.env.local</code> (same value as API{" "}
          <code className="text-amber-100">GOOGLE_CLIENT_ID</code>).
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
            theme="filled_black"
            shape="pill"
            text="signin_with"
          />
        </div>
      )}

      {error && (
        <p className="text-center text-sm text-red-400" role="alert">
          {error}
        </p>
      )}

      <div className="text-center">
        <Link href="/players">
          <Button variant="ghost">Browse players without signing in</Button>
        </Link>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex flex-1 items-center justify-center py-24 text-zinc-500">
          Loading…
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
