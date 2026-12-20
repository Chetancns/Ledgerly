import { useEffect } from "react";
import { useRouter } from "next/router";
import { useAuth } from "@/hooks/useAuth";

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { status, checkSession } = useAuth();
  const isPublic = ["/login", "/signup", "/demo", "/404", "/500", "/_error"].includes(router.pathname) ||
    router.pathname.startsWith("/auth/");

  useEffect(() => {
    if (!isPublic && status === "unknown") void checkSession();
    if (!isPublic && status === "unauthenticated") void router.replace("/login");
  }, [checkSession, isPublic, router, status]);

  if (isPublic || status === "authenticated") return <>{children}</>;

  return (
    <main className="flex min-h-screen items-center justify-center px-6" aria-live="polite">
      <div className="max-w-md text-center">
        {status === "unavailable" ? (
          <>
            <h1 className="text-xl font-semibold">Unable to connect</h1>
            <p className="mt-3">The backend may be waking up or temporarily unavailable. Your session has not been cleared.</p>
            <button type="button" className="mt-5 rounded bg-blue-600 px-4 py-2 text-white" onClick={() => void checkSession()}>
              Try again
            </button>
          </>
        ) : (
          <p>Checking your session. The backend may take a moment to wake up.</p>
        )}
      </div>
    </main>
  );
}
