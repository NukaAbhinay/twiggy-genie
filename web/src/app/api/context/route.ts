import { getGenieContext } from "@/lib/context";

/**
 * GET /api/context?city=Pune&latlng=18.52,73.85
 * Public, no secrets: current weather (Open-Meteo, keyless), IST meal slot and 3 suggestion chips.
 * Always answers 200; if the weather API is unreachable the weather part is marked unavailable.
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const [lat, lng] = (sp.get("latlng") ?? "").split(",").map((v) => (v.trim() === "" ? NaN : Number(v)));
  const ctx = await getGenieContext({
    city: sp.get("city"),
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
  });
  return Response.json(ctx, { headers: { "Cache-Control": "private, max-age=60" } });
}
