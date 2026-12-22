import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, type Account, type Role, type SessionInfo } from "./api";

export const useSession = () =>
  useQuery({
    queryKey: ["session"],
    queryFn: () => api<SessionInfo>("/auth/session"),
  });

export function signedIn(cache: QueryClient, account: Account) {
  cache.setQueryData<SessionInfo>(["session"], (current) => ({
    demo_available: current?.demo_available ?? false,
    demo_expires_at: null,
    account,
  }));
  void cache.invalidateQueries();
}

/** Abre el recinto de prueba o, si ya está abierto, cambia de rol dentro de él. */
export function useDemo() {
  const cache = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (role: Role) => api<Account>("/demo", "POST", { role }),
    onSuccess: async (account) => {
      void navigate(account.role === "admin" ? "/admin" : "/");
      // Cambia el recinto completo: nada de lo guardado sirve.
      await cache.resetQueries();
    },
  });
}

export function useLogout() {
  const cache = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api<void>("/auth/logout", "POST"),
    onSuccess: async () => {
      void navigate("/");
      await cache.resetQueries();
    },
  });
}
