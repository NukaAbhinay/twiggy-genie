const API_ORIGIN = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/+$/, "");

export async function proxyToBackend(req: Request, targetPath: string): Promise<Response> {
  const headers = new Headers();
  for (const key of ["authorization", "content-type", "accept", "mcp-session-id"]) {
    const val = req.headers.get(key);
    if (val) headers.set(key, val);
  }

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const upstream = await fetch(`${API_ORIGIN}${targetPath}`, {
    method: req.method,
    headers,
    body: hasBody ? await req.arrayBuffer() : undefined,
  });

  const outHeaders = new Headers();
  for (const key of ["content-type", "cache-control", "mcp-session-id"]) {
    const val = upstream.headers.get(key);
    if (val) outHeaders.set(key, val);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  });
}
