import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type Channel = { id: string; name: string; handle: string; timezone: string; active: boolean; connectionMode?: "manual" | "oauth" | "api-key"; hasApiKey?: boolean };
export type PlanItem = { id: string; channelId: string; title: string; type: "long" | "short"; publishAt: string; stage: "فكرة" | "قيد الإنتاج" | "غير مدرج 24 ساعة" | "مجدول" | "منشور"; checklist: Record<string, boolean>; metrics: { ctr: number; watchHours: number; views: number; subscribers: number } };
const ROOT = path.resolve(process.env.MEDIA_ROOT || path.join(process.cwd(), "runtime-media"));
const CHANNELS_PATH = path.join(ROOT, "channels.json");
const PLAN_PATH = path.join(ROOT, "publishing-plan.json");
const starterChannels: Channel[] = [{ id: "will-survive-ar", name: "هل ستنجو؟", handle: "@WillYouSurvive_AR", timezone: "Asia/Riyadh", active: true }];
const starterPlan: PlanItem[] = [
  { id: "mon-main", channelId: "will-survive-ar", title: "حلقة البقاء الأسبوعية", type: "long", publishAt: "الاثنين · 7:00 م", stage: "مجدول", checklist: { "فحص غير مدرج 24 ساعة": true, "العنوان أقل من 55 حرفاً": true, "صورة مصغرة من 3 كلمات": true, "فصول تبدأ 00:00": false, "15 وسم": false, "تعليق عربي مثبت": false, "رابط فيديو مرتبط للـShorts": false }, metrics: { ctr: 0, watchHours: 0, views: 0, subscribers: 0 } },
  { id: "wed-short", channelId: "will-survive-ar", title: "Short مرتبط · 01", type: "short", publishAt: "الأربعاء · 7:00 م", stage: "قيد الإنتاج", checklist: { "فحص غير مدرج 24 ساعة": false, "العنوان أقل من 55 حرفاً": true, "صورة مصغرة من 3 كلمات": false, "فصول تبدأ 00:00": false, "15 وسم": false, "تعليق عربي مثبت": false, "رابط فيديو مرتبط للـShorts": false }, metrics: { ctr: 0, watchHours: 0, views: 0, subscribers: 0 } },
  { id: "fri-short", channelId: "will-survive-ar", title: "Short مرتبط · 02", type: "short", publishAt: "الجمعة · 7:00 م", stage: "فكرة", checklist: {}, metrics: { ctr: 0, watchHours: 0, views: 0, subscribers: 0 } },
  { id: "sun-short", channelId: "will-survive-ar", title: "Short مرتبط · 03", type: "short", publishAt: "الأحد · 7:00 م", stage: "فكرة", checklist: {}, metrics: { ctr: 0, watchHours: 0, views: 0, subscribers: 0 } },
];
async function load<T>(file: string, fallback: T): Promise<T> { try { return JSON.parse(await readFile(file, "utf8")) as T; } catch { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, JSON.stringify(fallback, null, 2)); return fallback; } }
async function save(file: string, value: unknown) { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, JSON.stringify(value, null, 2)); return value; }
export const listChannels = () => load(CHANNELS_PATH, starterChannels);
export const listPlan = () => load(PLAN_PATH, starterPlan);
export async function updatePlanItem(id: string, patch: Partial<PlanItem>) { const items = await listPlan(); return save(PLAN_PATH, items.map((item) => item.id === id ? { ...item, ...patch } : item)); }
export async function upsertChannel(input: Partial<Channel> & { name: string; handle: string }) { const channels = await listChannels(); const item = { id: input.id || `channel-${Date.now()}`, name: input.name, handle: input.handle, timezone: input.timezone || "Asia/Riyadh", active: input.active !== false, connectionMode: input.connectionMode || "manual", hasApiKey: Boolean(input.hasApiKey) }; return save(CHANNELS_PATH, [item, ...channels.filter((channel) => channel.id !== item.id)]); }
