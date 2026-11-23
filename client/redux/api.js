import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import { clearStoredSession, isAuthenticated } from "../auth/auth-helper.js";

const rawBaseQuery = fetchBaseQuery({
  baseUrl: "/api/",
  prepareHeaders: (headers) => {
    const session = isAuthenticated();
    if (session?.token) headers.set("Authorization", `Bearer ${session.token}`);
    return headers;
  },
});

const baseQuery = async (args, api, extraOptions) => {
  const hadSession = Boolean(isAuthenticated());
  const result = await rawBaseQuery(args, api, extraOptions);
  if (result?.error?.status === 401 && hadSession) {
    clearStoredSession();
    if (typeof window !== "undefined") {
      const pathname = window.location?.pathname || "";
      if (pathname !== "/signin" && !pathname.startsWith("/kiosk")) {
        window.location.assign("/signin");
      }
    }
  }
  return result;
};

export const api = createApi({
  reducerPath: "api",
  refetchOnMountOrArgChange: true,
  baseQuery,
  tagTypes: ["events", "users", "rooms", "settings", "cards", "kioskDevices", "setupStatus", "access", "audit"],
  endpoints: () => ({}),
});
