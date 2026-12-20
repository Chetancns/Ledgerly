import { createContext, useCallback, useEffect, useRef, useState } from "react";
import { User } from "@/models/User";
import { login, signup, logout, getCurrentUser } from "@/services/auth";
import { SESSION_EXPIRED_EVENT } from "@/services/api";

type AuthStatus = "unknown" | "checking" | "authenticated" | "unauthenticated" | "unavailable";

type AuthContextValue = {
  user: User | null;
  status: AuthStatus;
  loading: boolean;
  checkSession: () => Promise<void>;
  doLogin: (email: string, password: string) => Promise<User>;
  doSignup: (email: string, password: string, name: string) => Promise<User>;
  logoutapi: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>("unknown");
  const checking = useRef(false);
  const generation = useRef(0);

  useEffect(() => {
    const expireSession = () => {
      generation.current += 1;
      setUser(null);
      setStatus("unauthenticated");
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expireSession);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expireSession);
  }, []);

  const checkSession = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    const currentGeneration = ++generation.current;
    setStatus("checking");
    try {
      const response = await getCurrentUser();
      if (currentGeneration !== generation.current) return;
      const currentUser = response.data.user || null;
      setUser(currentUser);
      setStatus(currentUser ? "authenticated" : "unauthenticated");
    } catch (error) {
      if (currentGeneration !== generation.current) return;
      console.warn("[auth] Session check failed:", error);
      setStatus("unavailable");
    } finally {
      checking.current = false;
    }
  }, []);

  const doLogin = async (email: string, password: string) => {
    const response = await login(email, password);
    generation.current += 1;
    setUser(response.data.user);
    setStatus("authenticated");
    return response.data.user;
  };

  const doSignup = async (email: string, password: string, name: string) => {
    const response = await signup(email, password, name);
    generation.current += 1;
    setUser(response.data.user);
    setStatus("authenticated");
    return response.data.user;
  };

  const logoutapi = async () => {
    await logout();
    generation.current += 1;
    setUser(null);
    setStatus("unauthenticated");
  };

  const refreshUser = async () => {
    try {
      const response = await getCurrentUser();
      const currentUser = response.data.user || null;
      setUser(currentUser);
      setStatus(currentUser ? "authenticated" : "unauthenticated");
      return currentUser;
    } catch (error) {
      console.warn("[auth] Could not refresh user:", error);
      return null;
    }
  };

  return (
    <AuthContext.Provider value={{
      user, status, loading: status === "checking" || status === "unknown",
      checkSession, doLogin, doSignup, logoutapi, refreshUser,
    }}>
      {children}
    </AuthContext.Provider>
  );
}
