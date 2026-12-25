import { proxyToBackend } from "@/lib/proxy";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => proxyToBackend(req, "/api/eval/token");
