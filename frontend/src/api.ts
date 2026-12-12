// A small wrapper over fetch for the backend API. Sends the session cookie and speaks JSON.

/** An error from the API, carrying the HTTP status and the message the server returned. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export interface ApiOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const hasBody = options.body !== undefined;
  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? (hasBody ? "POST" : "GET"),
      credentials: "include",
      headers: hasBody ? { accept: "application/json", "content-type": "application/json" } : { accept: "application/json" },
      body: hasBody ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "Serveri nuk u arrit");
  }
  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = undefined;
    }
  }
  if (!res.ok) {
    const message =
      data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Gabim ${res.status}`;
    throw new ApiError(res.status, message);
  }
  return data as T;
}

export interface PublicConfig {
  chainId: number;
  diplomaRegistry: string;
  institutionRegistry: string;
  rpcPath: string;
  network: string;
  issuer: { did: string; name: string };
  demoMode: boolean;
  demoAccounts: { email: string; role: string; fullName: string }[];
}

let config: Promise<PublicConfig> | undefined;

export function getPublicConfig(): Promise<PublicConfig> {
  config ??= api<PublicConfig>("/api/public/config").catch((e) => {
    config = undefined;
    throw e;
  });
  return config;
}
