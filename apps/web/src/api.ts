export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api';

export type ApiError = {
  status: number;
  message: string;
  data?: unknown;
};

async function parseJsonSafe(response: Response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string | null
): Promise<T> {
  const headers = new Headers(options.headers ?? {});
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    const error: ApiError = {
      status: 0,
      message: `Cannot connect to API (${API_URL}). Make sure backend is running on port 4000.`,
    };
    throw error;
  }

  const data = await parseJsonSafe(response);

  if (!response.ok) {
    const message = (data as { error?: string })?.error ?? response.statusText;
    const error: ApiError = { status: response.status, message, data };
    throw error;
  }

  return data as T;
}
