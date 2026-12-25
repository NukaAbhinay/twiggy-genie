import { proxyToBackend } from "@/lib/proxy";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => proxyToBackend(req, "/health");
