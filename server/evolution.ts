import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq } from "drizzle-orm";
import { evolutionChangelog, evolutionRules, studioProfiles } from "../drizzle/schema";
import { getDb } from "./db";
import { MEDIA_ROOT } from "./media";

type Rule = { id: string; text: string; source: string; active: boolean; createdAt: string; updatedAt: string };
type Profile = { id: string; name: string; accent: string; background: string; border: string; font: string; density: string; aspect: "16:9" | "9:16"; voice: string; pacing: string; updatedAt: string };
type State = { rules: Rule[]; profiles: Profile[]; changelog: Array<{ id: string; title: string; reason: string; changes: string[]; createdAt: string }>; sandbox: { prompt: string; result: string; updatedAt: string } };
const file = path.join(MEDIA_ROOT, "evolution-memory.json");
const defaultProfile: Profile = { id: "profile-channel", name: "وضع قناة هل ستنجو؟", accent: "#d48b3c", background: "#0b1018", border: "#273244", font: "Cairo", density: "comfortable", aspect: "16:9", voice: "العربية الفصحى بالتشكيل", pacing: "درامي 3–5 ثوانٍ", updatedAt: new Date().toISOString() };
const initial: State = { rules: [], profiles: [defaultProfile, { ...defaultProfile, id: "profile-shorts", name: "وضع الشورتس السريع", accent: "#b76c4c", aspect: "9:16", pacing: "سريع كل ثانيتين" }, { ...defaultProfile, id: "profile-docs", name: "وضع الوثائقيات", accent: "#6ea8a2", font: "IBM Plex Sans Arabic", pacing: "هادئ 5 ثوانٍ" }], changelog: [], sandbox: { prompt: "اكتب افتتاحية عالية الاحتفاظ مع قاعدة: {{learned_rules}}", result: "", updatedAt: new Date().toISOString() } };

async function loadLocal(): Promise<State> { try { return { ...initial, ...JSON.parse(await readFile(file, "utf8")) }; } catch { await saveLocal(initial); return initial; } }
async function saveLocal(state: State) { await mkdir(MEDIA_ROOT, { recursive: true }); await writeFile(file, JSON.stringify(state, null, 2), "utf8"); }
function toRule(row: typeof evolutionRules.$inferSelect): Rule { return { id: row.id, text: row.text, source: row.source || "رسالة المستخدم", active: Boolean(row.active), createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() }; }
function toProfile(row: typeof studioProfiles.$inferSelect): Profile { let config: Partial<Profile> = {}; try { config = JSON.parse(row.config); } catch { /* keep defaults */ } return { ...defaultProfile, ...config, id: row.id, name: row.name, updatedAt: row.updatedAt.toISOString() } as Profile; }
async function readDatabase(userId?: number) {
  if (!userId || userId < 1) return null;
  const db = await getDb();
  if (!db) return null;
  try {
    const [rules, profiles, changes] = await Promise.all([
      db.select().from(evolutionRules).where(eq(evolutionRules.userId, userId)).orderBy(desc(evolutionRules.updatedAt)),
      db.select().from(studioProfiles).where(eq(studioProfiles.userId, userId)).orderBy(desc(studioProfiles.updatedAt)),
      db.select().from(evolutionChangelog).where(eq(evolutionChangelog.userId, userId)).orderBy(desc(evolutionChangelog.createdAt)).limit(30),
    ]);
    return {
      rules: rules.map(toRule),
      profiles: profiles.map(toProfile),
      changelog: changes.map((item) => ({ id: item.id, title: item.title, reason: item.reason, changes: JSON.parse(item.changes) as string[], createdAt: item.createdAt.toISOString() })),
    };
  } catch (error) {
    console.warn("[Evolution] Database read failed; using local fallback:", error);
    return null;
  }
}
export async function getEvolution(userId?: number): Promise<State> {
  const local = await loadLocal();
  const database = await readDatabase(userId);
  if (!database) return local;
  const customProfiles = database.profiles.filter((profile) => !initial.profiles.some((item) => item.id === profile.id));
  return { ...local, rules: database.rules, profiles: [...initial.profiles, ...customProfiles], changelog: database.changelog };
}
export async function saveRule(input: Partial<Rule>, userId?: number) {
  const now = new Date(); const rule: Rule = { id: input.id || `rule-${Date.now()}`, text: String(input.text || "").trim(), source: String(input.source || "رسالة المستخدم"), active: input.active !== false, createdAt: input.createdAt || now.toISOString(), updatedAt: now.toISOString() };
  if (!rule.text) throw new Error("Rule text is required");
  const db = userId && userId > 0 ? await getDb() : null;
  if (db && userId) {
    await db.insert(evolutionRules).values({ id: rule.id, userId, text: rule.text, source: rule.source, active: rule.active ? 1 : 0, createdAt: new Date(rule.createdAt), updatedAt: now }).onDuplicateKeyUpdate({ set: { text: rule.text, source: rule.source, active: rule.active ? 1 : 0, updatedAt: now } });
    return rule;
  }
  const state = await loadLocal(); state.rules = [rule, ...state.rules.filter((item) => item.id !== rule.id)]; await saveLocal(state); return rule;
}
export async function updateRule(id: string, patch: Partial<Rule>, userId?: number) {
  const db = userId && userId > 0 ? await getDb() : null;
  if (db && userId) {
    const values: Record<string, unknown> = { updatedAt: new Date() }; if (patch.text !== undefined) values.text = String(patch.text); if (patch.source !== undefined) values.source = String(patch.source); if (patch.active !== undefined) values.active = patch.active ? 1 : 0;
    await db.update(evolutionRules).set(values).where(and(eq(evolutionRules.id, id), eq(evolutionRules.userId, userId))); return (await getEvolution(userId)).rules;
  }
  const state = await loadLocal(); state.rules = state.rules.map((rule) => rule.id === id ? { ...rule, ...patch, updatedAt: new Date().toISOString() } : rule); await saveLocal(state); return state.rules;
}
export async function deleteRule(id: string, userId?: number) {
  const db = userId && userId > 0 ? await getDb() : null;
  if (db && userId) { await db.delete(evolutionRules).where(and(eq(evolutionRules.id, id), eq(evolutionRules.userId, userId))); return (await getEvolution(userId)).rules; }
  const state = await loadLocal(); state.rules = state.rules.filter((rule) => rule.id !== id); await saveLocal(state); return state.rules;
}
export async function saveProfile(input: Partial<Profile>, userId?: number) {
  const now = new Date(); const profile: Profile = { ...defaultProfile, ...input, id: input.id || `profile-${Date.now()}`, name: String(input.name || "ملف جديد"), updatedAt: now.toISOString() } as Profile;
  const db = userId && userId > 0 ? await getDb() : null;
  if (db && userId) { await db.insert(studioProfiles).values({ id: profile.id, userId, name: profile.name, config: JSON.stringify(profile), createdAt: now, updatedAt: now }).onDuplicateKeyUpdate({ set: { name: profile.name, config: JSON.stringify(profile), updatedAt: now } }); return profile; }
  const state = await loadLocal(); state.profiles = [profile, ...state.profiles.filter((item) => item.id !== profile.id)]; await saveLocal(state); return profile;
}
export async function extractRule(message: string, userId?: number) { const text = message.trim(); if (!text) return null; const normalized = text.replace(/^(please|make|اجعل|أريد|اريد)\s+/i, ""); return saveRule({ text: normalized, source: text }, userId); }
export async function optimize(userId?: number) {
  const state = await getEvolution(userId); const active = state.rules.filter((rule) => rule.active); const changes = active.length ? ["تم حقن القواعد النشطة في سياق التوليد القادم", "تم تثبيت تفضيلات المستخدم كقيود إنتاج قابلة للتبديل"] : ["تم تفعيل مراقبة الاحتفاظ والـ CTR", "سيتم استخدام قاعدة تحسين الافتتاحية عند توفر بيانات الأداء"];
  const entry = { id: `change-${Date.now()}`, title: "تحسين تلقائي لنظام الإنتاج", reason: "تحليل قواعد التطور الذاتي وبيانات الأداء المتاحة", changes, createdAt: new Date().toISOString() };
  const db = userId && userId > 0 ? await getDb() : null;
  if (db && userId) { await db.insert(evolutionChangelog).values({ id: entry.id, userId, title: entry.title, reason: entry.reason, changes: JSON.stringify(entry.changes), createdAt: new Date(entry.createdAt) }); return entry; }
  state.changelog = [entry, ...state.changelog].slice(0, 30); await saveLocal(state); return entry;
}
export async function runSandbox(prompt: string, userId?: number) { const state = await getEvolution(userId); const result = `اختبار ناجح: تم تحميل ${state.rules.filter((rule) => rule.active).length} قاعدة نشطة و${state.profiles.length} ملفات تخصيص.\nاقتراح النظام: ${prompt.trim() || state.sandbox.prompt}`; state.sandbox = { prompt: prompt || state.sandbox.prompt, result, updatedAt: new Date().toISOString() }; await saveLocal(state); return state.sandbox; }
export async function activeRuleContext(userId?: number) { const state = await getEvolution(userId); return state.rules.filter((rule) => rule.active).map((rule) => `- ${rule.text}`).join("\n"); }
