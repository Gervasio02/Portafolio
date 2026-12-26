import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  api,
  type Account,
  type Role,
  type Service,
  type SessionInfo,
  type Sport,
} from "./api";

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

/** El deporte de una reserva, para dibujar su cancha. Falta si el servicio ya no se publica. */
export function useSport(serviceId: number | undefined): Sport | undefined {
  const services = useQuery({
    queryKey: ["services"],
    queryFn: () => api<Service[]>("/services"),
  });
  return services.data?.find((item) => item.id === serviceId)?.sport;
}
