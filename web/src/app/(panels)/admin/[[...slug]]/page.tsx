import { PanelPage, panelMeta, panelParams } from "@/panels/PanelPage";

export const dynamicParams = false;
export const generateStaticParams = () => panelParams("admin");
export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }) { return panelMeta("admin", (await params).slug); }
export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) { return <PanelPage area="admin" slug={(await params).slug} />; }
