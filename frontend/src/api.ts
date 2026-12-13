export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = options.body !== undefined;
  const res = await fetch(path, {
    method: options.method ?? (hasBody ? "POST" : "GET"),
    headers: hasBody ? { "content-type": "application/json" } : undefined,
    body: hasBody ? JSON.stringify(options.body) : undefined,
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Gabim ${res.status}`);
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
