const offline =
  "No hay conexión con TaskFlow. Revisa tu internet; lo intentaremos de nuevo.";
const down =
  "TaskFlow no está respondiendo. Espera unos segundos y vuelve a intentar.";

function failure(message, status = 0, code) {
  return Object.assign(new Error(message), { status, code });
}

// Las pestañas comparten la cookie de renovación, que se usa una sola vez:
// el bloqueo evita que dos la gasten al mismo tiempo y una quede fuera.
const oneTabAtATime = (action) =>
  globalThis.navigator?.locks
    ? navigator.locks.request("taskflow-refresh", action)
    : action();

export function createApi() {
  let token;
  let userId;
  let refreshing;
  const client = {
    request,
    refresh,
    signIn,
    logout,
    adopt,
    // La app lo reemplaza para volver al ingreso cuando la sesión termina.
    onExpired: () => {},
  };

  async function request(
    path,
    { method = "GET", body, protectedRoute = true, retry = true, signal } = {},
  ) {
    let res;
    try {
      res = await fetch(`/api${path}`, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        signal,
        headers: {
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(protectedRoute && token
            ? { Authorization: `Bearer ${token}` }
            : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      if (error.name === "AbortError") throw error;
      throw failure(offline);
    }
    if (res.status === 401 && protectedRoute) {
      const expired = failure(
        "Tu sesión terminó. Vuelve a ingresar.",
        401,
        "EXPIRED",
      );
      if (!retry) {
        client.onExpired(expired.message);
        throw expired;
      }
      try {
        await refresh();
      } catch (error) {
        if (error.status === 401) client.onExpired(error.message);
        throw error;
      }
      return request(path, { method, body, retry: false, signal });
    }
    if (res.status === 204) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok) throw failure(data?.error || down, res.status, data?.code);
    if (data === null) throw failure(down, res.status);
    return data;
  }

  function adopt(result) {
    token = result.accessToken;
    userId = result.user.id;
    return result.user;
  }

  async function signIn(mode, values) {
    return adopt(
      await request(`/auth/${mode}`, {
        method: "POST",
        body: values,
        protectedRoute: false,
      }),
    );
  }

  function refresh() {
    refreshing ??= oneTabAtATime(async () => {
      const result = await request("/auth/refresh", {
        method: "POST",
        protectedRoute: false,
      });
      if (userId && result.user.id !== userId)
        throw failure(
          "Se ingresó con otra cuenta en este navegador. Vuelve a ingresar para continuar.",
          401,
          "EXPIRED",
        );
      return adopt(result);
    }).finally(() => {
      refreshing = undefined;
    });
    return refreshing;
  }

  function forget() {
    token = undefined;
    userId = undefined;
  }
  client.forget = forget;

  async function logout() {
    await request("/auth/logout", { method: "POST", protectedRoute: false });
    forget();
  }

  return client;
}

export const api = createApi();
