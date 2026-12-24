"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import * as client from "@/lib/api";
import type { Me } from "@/types/api";

interface Auth {
  user: Me | null;
  status: "loading" | "ready" | "error";
  retry: () => void;
  setUser: (user: Me) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [status, setStatus] = useState<Auth["status"]>("loading");
  const queryClient = useQueryClient();
  const router = useRouter();

  const restore = useCallback(() => {
    client.restoreSession().then(
      (me) => {
        setUser(me);
        setStatus("ready");
      },
      () => setStatus("error"),
    );
  }, []);

  const end = useCallback(() => {
    setUser(null);
    queryClient.clear(); // keyingi foydalanuvchi oldingisining ma'lumotini ko'rmasin
    router.replace("/erp/login");
  }, [queryClient, router]);

  useEffect(() => {
    client.setSessionLostHandler(end);
    restore();
  }, [end, restore]);

  const value = useMemo<Auth>(
    () => ({
      user,
      status,
      retry: () => {
        setStatus("loading");
        restore();
      },
      setUser,
      logout: async () => {
        await client.logout();
        end();
      },
    }),
    [user, status, restore, end],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}

/** Sanalgan ruxsatlardan kamida bittasi bormi. Asosiy tekshiruv baribir serverda. */
export function useCan(...codes: string[]): boolean {
  const { user } = useAuth();
  return codes.some((code) => user?.permissions.includes(code));
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth faqat AuthProvider ichida ishlaydi");
  return auth;
}
