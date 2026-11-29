import { catalogJs, fetchCatalog } from "@/lib/catalog-server";
import { fetchArticles, toKitArticle } from "@/lib/content-server";
export const dynamic = "force-dynamic";
export async function GET() {
  try { const [c, a] = await Promise.all([fetchCatalog(), fetchArticles()]); return new Response(catalogJs(c, a.map(toKitArticle)), { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" } }); }
  catch { return new Response("window.KH=null;", { status: 503, headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" } }); }
}
