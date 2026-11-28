import { catalogJs, fetchCatalog } from "@/lib/catalog-server";
export const dynamic = "force-dynamic";
export async function GET() {
  try { return new Response(catalogJs(await fetchCatalog()), { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" } }); }
  catch { return new Response("window.KH=null;", { status: 503, headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" } }); }
}
