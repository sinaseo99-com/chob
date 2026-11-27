import { notFound } from "next/navigation";
import { SettingsPanel } from "@/components/admin/SettingsPanel";
import { settingsTabs } from "@/lib/admin-config";
export function generateStaticParams() { return Object.keys(settingsTabs).map((tab) => ({ tab })); }
export default async function S({ params }: { params: Promise<{ tab: string }> }) { const { tab } = await params; const c = settingsTabs[tab]; if (!c) notFound(); return (<><h1>{c.title}</h1><p className="adm-lead">{c.lead}</p><SettingsPanel tabs={c.tabs} /></>); }
