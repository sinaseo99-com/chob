import { PanelPage, panelMeta, panelParams } from "@/panels/PanelPage";

export const dynamicParams = false;
export const generateStaticParams = () => panelParams("panel");
export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }) { return panelMeta("panel", (await params).slug); }
export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) { return <PanelPage area="panel" slug={(await params).slug} />; }
