export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers)
  headers.set("content-type", "application/json")
  return new Response(JSON.stringify(data), { ...init, headers })
}

export async function readJson<T>(request: Request): Promise<T> {
  return (await request.json()) as T
}

export function notFound(): Response {
  return json({ detail: "Not found" }, { status: 404 })
}
