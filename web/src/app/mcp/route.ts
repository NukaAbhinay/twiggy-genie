import { proxyToBackend } from "@/lib/proxy";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = (req: Request) => proxyToBackend(req, "/mcp");
export const GET = (req: Request) => proxyToBackend(req, "/mcp");
export const DELETE = (req: Request) => proxyToBackend(req, "/mcp");
