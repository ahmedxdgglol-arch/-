import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { MEDIA_ROOT, exportMp4, exportProjectZip, generateAudio, generateImages, generateSfx, importAudio, normalizeMediaScenes, repurposeShorts, runAutonomousPipeline, saveUploadedAsset } from "../media";
import { mkdir } from "node:fs/promises";
import { activeSkillContext, listSkills, removeSkill, replaceSkills, setSkillActive, upsertSkill } from "../skills";
import { generateHooks } from "../hooks";
import { listChannels, listPlan, updatePlanItem, upsertChannel } from "../channels";
import { activeRuleContext, deleteRule, extractRule, getEvolution, optimize, runSandbox, saveProfile, saveRule, updateRule } from "../evolution";
import { sdk } from "./sdk";

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  await mkdir(MEDIA_ROOT, { recursive: true });
  const evolutionUserId = async (req: express.Request) => { try { return (await sdk.authenticateRequest(req)).id; } catch { return undefined; } };
  app.use("/api/media/files", express.static(MEDIA_ROOT, { fallthrough: false, maxAge: "1h" }));
  app.get("/api/skills", async (req, res) => res.json({ skills: await listSkills(await evolutionUserId(req)) }));
  app.post("/api/skills", async (req, res) => res.json({ skill: await upsertSkill(req.body, await evolutionUserId(req)) }));
  app.put("/api/skills/:id/active", async (req, res) => res.json({ skills: await setSkillActive(req.params.id, Boolean(req.body?.active), await evolutionUserId(req)) }));
  app.delete("/api/skills/:id", async (req, res) => res.json({ skills: await removeSkill(req.params.id, await evolutionUserId(req)) }));
  app.post("/api/skills/import", async (req, res) => res.json({ skills: await replaceSkills(Array.isArray(req.body?.skills) ? req.body.skills : [], await evolutionUserId(req)) }));
  app.get("/api/skills/context", async (req, res) => res.json({ context: await activeSkillContext([], await evolutionUserId(req)) }));
  app.get("/api/channels", async (_req, res) => res.json({ channels: await listChannels() }));
  app.post("/api/channels", async (req, res) => res.json({ channels: await upsertChannel(req.body) }));
  app.get("/api/publishing-plan", async (_req, res) => res.json({ items: await listPlan() }));
  app.put("/api/publishing-plan/:id", async (req, res) => res.json({ items: await updatePlanItem(req.params.id, req.body || {}) }));
  app.get("/api/trends", async (req, res) => { const query = String(req.query.q || "البقاء والكوارث").slice(0, 160); try { const [duckResponse, wikiResponse] = await Promise.all([fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`), fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query.replaceAll(" ", "_"))}`)]); const duck = await duckResponse.json() as { AbstractText?: string; AbstractURL?: string; RelatedTopics?: Array<{ Text?: string; FirstURL?: string }> }; const wiki = await wikiResponse.json() as { extract?: string; content_urls?: { desktop?: { page?: string } } }; const items = [{ title: query, snippet: duck.AbstractText || wiki.extract || "نتيجة بحث عامة قابلة للمراجعة", url: duck.AbstractURL || wiki.content_urls?.desktop?.page || "https://duckduckgo.com/", source: duck.AbstractText ? "DuckDuckGo" : "Wikipedia" }, ...(duck.RelatedTopics || []).slice(0, 5).map((item) => ({ title: item.Text?.split(" - ")[0] || "موضوع مرتبط", snippet: item.Text || "", url: item.FirstURL || "https://duckduckgo.com/", source: "DuckDuckGo" }))]; res.json({ query, items }); } catch { res.json({ query, items: [{ title: `اقتراح بحث: ${query}`, snippet: "المصادر السحابية غير متاحة الآن. استخدم هذا الاقتراح ثم تحقّق من الحقائق قبل النشر.", url: "https://www.wikipedia.org/", source: "Fallback" }] }); } });
  app.post("/api/hooks", async (req, res) => { const context = `${String(req.body?.skillsContext || "")}\n${String(req.body?.learnedRules || "")}`.trim(); res.json({ hooks: generateHooks(String(req.body?.topic || "البقاء"), Boolean(req.body?.short), context) }); });
  app.get("/api/evolution", async (req, res) => res.json(await getEvolution(await evolutionUserId(req))));
  app.post("/api/evolution/feedback", async (req, res) => { try { const rule = await extractRule(String(req.body?.message || ""), await evolutionUserId(req)); res.json({ rule }); } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Feedback extraction failed" }); } });
  app.post("/api/evolution/rules", async (req, res) => { try { res.json({ rule: await saveRule(req.body || {}, await evolutionUserId(req)) }); } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Rule save failed" }); } });
  app.put("/api/evolution/rules/:id", async (req, res) => res.json({ rules: await updateRule(req.params.id, req.body || {}, await evolutionUserId(req)) }));
  app.delete("/api/evolution/rules/:id", async (req, res) => res.json({ rules: await deleteRule(req.params.id, await evolutionUserId(req)) }));
  app.post("/api/evolution/profiles", async (req, res) => res.json({ profile: await saveProfile(req.body || {}, await evolutionUserId(req)) }));
  app.post("/api/evolution/optimize", async (req, res) => { const userId = await evolutionUserId(req); return res.json({ change: await optimize(userId), evolution: await getEvolution(userId) }); });
  app.post("/api/evolution/sandbox", async (req, res) => res.json({ sandbox: await runSandbox(String(req.body?.prompt || ""), await evolutionUserId(req)) }));
  app.get("/api/evolution/context", async (req, res) => res.json({ context: await activeRuleContext(await evolutionUserId(req)) }));
  app.post("/api/media/audio", async (req, res) => {
    try {
      const jobId = String(req.body?.jobId || `audio-${Date.now()}`);
      const files = await generateAudio(jobId, Array.isArray(req.body?.scenes) ? req.body.scenes : [], req.body?.options);
      res.json({ jobId, files });
    } catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "Audio generation failed" }); }
  });
  app.post("/api/media/import", async (req, res) => {
    try {
      const jobId = String(req.body?.jobId || `import-${Date.now()}`);
      const lines = String(req.body?.script || "").split(/\r?\n/).map((text) => text.trim()).filter(Boolean);
      const scenes: Array<{ id: string; text: string; prompt: string; duration: number; audioUrl?: string }> = lines.map((text, index) => ({ id: String(index + 1).padStart(3, "0"), text, prompt: text, duration: 3 }));
      const audio = req.body?.audio?.base64 ? [await importAudio(jobId, req.body.audio.base64, String(req.body.audio.name || "voiceover.mp3"), scenes[0]?.id || "001")] : [];
      if (audio[0]) scenes[0] = { ...(scenes[0] || { id: "001", text: "", prompt: "", duration: 3 }), duration: audio[0].duration || 3, audioUrl: audio[0].url };
      res.json({ jobId, scenes, audio });
    } catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "Import failed" }); }
  });
  app.post("/api/media/scene-asset", async (req, res) => {
    try {
      const jobId = String(req.body?.jobId || `scene-asset-${Date.now()}`); const kind = req.body?.kind === "sfx" ? "sfx" : "audio";
      const file = await saveUploadedAsset(jobId, String(req.body?.sceneId || "001"), String(req.body?.base64 || ""), String(req.body?.name || `${kind}.mp3`), kind);
      res.json({ jobId, file });
    } catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "Scene asset upload failed" }); }
  });
  app.post("/api/media/images", async (req, res) => {
    try {
      const jobId = String(req.body?.jobId || `images-${Date.now()}`);
      const files = await generateImages(jobId, Array.isArray(req.body?.scenes) ? req.body.scenes : [], req.body?.options);
      res.json({ jobId, files });
    } catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "Image generation failed" }); }
  });
  app.post("/api/media/sfx", async (req, res) => {
    try {
      const jobId = String(req.body?.jobId || `sfx-${Date.now()}`);
      const files = await generateSfx(jobId, Array.isArray(req.body?.scenes) ? req.body.scenes : []);
      res.json({ jobId, files });
    } catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "SFX generation failed" }); }
  });
  app.post("/api/media/export", async (req, res) => {
    try {
      const jobId = String(req.body?.jobId || `export-${Date.now()}`);
      const file = await exportMp4(jobId, Array.isArray(req.body?.scenes) ? req.body.scenes : [], req.body?.options);
      res.json({ jobId, file });
    } catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "Video export failed" }); }
  });
  app.post("/api/media/project-zip", async (req, res) => {
    try {
      const jobId = String(req.body?.jobId || `project-zip-${Date.now()}`); const file = await exportProjectZip(jobId, Array.isArray(req.body?.scenes) ? req.body.scenes : [], req.body?.scriptText);
      res.json({ jobId, file });
    } catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "Project ZIP export failed" }); }
  });
  app.post("/api/media/shorts", async (req, res) => {
    try {
      const jobId = String(req.body?.jobId || `shorts-${Date.now()}`);
      const files = await repurposeShorts(jobId, Array.isArray(req.body?.scenes) ? req.body.scenes : [], req.body?.options);
      res.json({ jobId, files });
    } catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "Shorts repurposing failed" }); }
  });
  app.post("/api/media/pipeline", async (req, res) => {
    try {
      const jobId = String(req.body?.jobId || `pipeline-${Date.now()}`);
      const result = await runAutonomousPipeline(jobId, normalizeMediaScenes(req.body?.scenes), req.body?.options);
      res.json({ jobId, ...result });
    } catch (error) {
      // Always return JSON. The browser owns the final fallback so a worker/dependency
      // failure from an undefined module export cannot strand the UI.
      res.status(200).json({ jobId: String(req.body?.jobId || "pipeline-fallback"), fallback: true, error: error instanceof Error ? error.message : "Autonomous pipeline failed" });
    }
  });
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  registerOAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found", code: "API_NOT_FOUND" }));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("[API] Unhandled request error", error);
    if (res.headersSent) return;
    res.status(500).json({ error: error instanceof Error ? error.message : "Internal server error", code: "INTERNAL_SERVER_ERROR" });
  });
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}

startServer().catch(error => { console.error(error); process.exit(1); });
