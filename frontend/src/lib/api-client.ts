import { env } from "./env";
import { supabase } from "./supabase";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function accessToken(): Promise<string | null> {
  const { data } = await supabase().auth.getSession(); // refreshes the token when it is about to expire
  return data.session?.access_token ?? null;
}

/** Ends the session on this device. A full page load also clears all health data held in memory. */
export async function signOut(): Promise<void> {
  await supabase().auth.signOut({ scope: "local" });
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the full reload is the point
  window.location.assign("/login");
}

async function toError(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => null)) as {
    error?: { code: string; message: string; details?: unknown };
  } | null;
  const error = body?.error;
  return new ApiError(
    response.status,
    error?.code ?? "unknown",
    error?.message ?? "Something went wrong. Please try again.",
    error?.details,
  );
}

/** Every call to the FrailtyMap API goes through here. */
export async function api<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const token = await accessToken();
  if (!token) {
    await signOut();
    throw new ApiError(401, "unauthorized", "Please sign in again.");
  }

  let response: Response;
  try {
    response = await fetch(`${env.apiUrl}/api/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "offline", "We could not connect. Please check your internet and try again.");
  }

  if (response.status === 401) await signOut();
  if (!response.ok) throw await toError(response);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}
