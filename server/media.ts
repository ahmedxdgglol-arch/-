import { execFile } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { normalizeArabicForTts } from "../shared/arabicTts";

const execFileAsync = promisify(execFile);
const MEDIA_ROOT = path.resolve(process.env.MEDIA_ROOT || path.join(process.cwd(), "runtime-media"));
const PUBLIC_MEDIA_PREFIX = "/api/media/files";

export type MediaScene = { id: string; text?: string; prompt?: string; imageUrl?: string; audioUrl?: string; sfxUrl?: string; duration?: number; score?: number };
export type MediaFile = { sceneId?: string; kind: string; url: string; path: string; duration?: number; width?: number; height?: number };
export type ExportOptions = { aspect?: "16:9" | "9:16"; outputName?: string; captions?: boolean; learnedRules?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Normalize browser payloads before any media worker or dependency sees them. */
export function normalizeMediaScenes(input: unknown): MediaScene[] {
  if (!Array.isArray(input)) return [];
  return input.filter(isRecord).map((item, index) => {
    const duration = Number(item.duration);
    const score = Number(item.score);
    return {
      id: typeof item.id === "string" && item.id.trim() ? item.id : String(index + 1).padStart(3, "0"),
      text: typeof item.text === "string" ? item.text : undefined,
      prompt: typeof item.prompt === "string" ? item.prompt : undefined,
      imageUrl: typeof item.imageUrl === "string" ? item.imageUrl : undefined,
      audioUrl: typeof item.audioUrl === "string" ? item.audioUrl : undefined,
      sfxUrl: typeof item.sfxUrl === "string" ? item.sfxUrl : undefined,
      duration: Number.isFinite(duration) && duration > 0 ? Math.min(duration, 3600) : 3,
      score: Number.isFinite(score) ? score : undefined,
    };
  });
}

function safePart(value: string) { return value.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 64) || "asset"; }
function jobDir(jobId: string) { return path.join(MEDIA_ROOT, safePart(jobId)); }
function publicUrl(jobId: string, filename: string) { return `${PUBLIC_MEDIA_PREFIX}/${encodeURIComponent(safePart(jobId))}/${encodeURIComponent(filename)}`; }
async function ensureJobDir(jobId: string) { const dir = jobDir(jobId); await mkdir(dir, { recursive: true }); return dir; }

async function probe(filePath: string) {
  const { stdout } = await execFileAsync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=width,height", "-of", "json", filePath]);
  const parsed = JSON.parse(stdout) as { format?: { duration?: string }; streams?: Array<{ width?: number; height?: number }> };
  const stream = parsed.streams?.find((item) => item.width || item.height);
  return { duration: Number(parsed.format?.duration || 0), width: stream?.width, height: stream?.height };
}
async function downloadTo(url: string, destination: string) {
  const response = await fetch(url, { headers: { "User-Agent": "WillYouSurvive-AI-Studio/1.0" } });
  if (!response.ok) throw new Error(`Remote asset failed (${response.status})`);
  await writeFile(destination, Buffer.from(await response.arrayBuffer()));
}
async function renderTts(text: string, voice: string, rate: string, destination: string) {
  await execFileAsync("python3", [path.resolve(process.cwd(), "server/media/tts_worker.py"), "--text", text, "--voice", voice, "--rate", rate, "--output", destination], { maxBuffer: 1024 * 1024 });
  return probe(destination);
}

async function renderFallbackAudio(text: string, destination: string) {
  const duration = Math.max(2, Math.min(12, text.trim().split(/\s+/).filter(Boolean).length * 0.34));
  await execFileAsync("ffmpeg", ["-y", "-f", "lavfi", "-i", "sine=frequency=180:sample_rate=44100", "-t", String(duration), "-af", "volume=0.035,afade=t=in:st=0:d=0.15,afade=t=out:st=" + Math.max(0.2, duration - 0.2) + ":d=0.2", "-codec:a", "libmp3lame", "-b:a", "128k", destination], { maxBuffer: 1024 * 1024 });
  return probe(destination);
}

async function renderFallbackImage(destination: string, width: number, height: number, index: number) {
  const svgPath = `${destination}.fallback.svg`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#111827"/><stop offset=".52" stop-color="#26374c"/><stop offset="1" stop-color="#0b1018"/></linearGradient><radialGradient id="r"><stop stop-color="#d48b3c" stop-opacity=".34"/><stop offset="1" stop-color="#d48b3c" stop-opacity="0"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${Math.round(width * .72)}" cy="${Math.round(height * .3)}" r="${Math.round(Math.min(width, height) * .45)}" fill="url(#r)"/><path d="M0 ${height * .8} Q ${width * .25} ${height * .65} ${width * .5} ${height * .82} T ${width} ${height * .74} V ${height} H0Z" fill="#080d14" opacity=".65"/><circle cx="${Math.round(width * .5)}" cy="${Math.round(height * .52)}" r="${Math.round(Math.min(width, height) * .08)}" fill="#f3f4f6"/><path d="M${width * .39} ${height * .62} Q ${width * .5} ${height * .54} ${width * .61} ${height * .62} L${width * .68} ${height * .92} H${width * .32}Z" fill="#687386"/><path d="M${width * .4} ${height * .47} Q ${width * .5} ${height * .37} ${width * .6} ${height * .47} L${width * .57} ${height * .39} H${width * .43}Z" fill="#b67a32"/><text x="50%" y="92%" fill="#ffffff" opacity=".45" font-family="sans-serif" font-size="${Math.max(18, Math.round(width / 32))}" text-anchor="middle">SCENE ${index + 1}</text></svg>`;
  await writeFile(svgPath, svg, "utf8");
  await execFileAsync("ffmpeg", ["-y", "-i", svgPath, "-frames:v", "1", "-q:v", "3", destination], { maxBuffer: 1024 * 1024 });
}

export async function generateAudio(jobId: string, scenes: MediaScene[], options?: { voice?: string; rate?: string; skillsContext?: string; learnedRules?: string }): Promise<MediaFile[]> {
  const dir = await ensureJobDir(jobId); const voice = options?.voice || "ar-SA-HamedNeural"; const rate = options?.rate || "+0%"; const files: MediaFile[] = [];
  for (const scene of scenes) { if (!scene.text?.trim()) continue; const normalizedText = normalizeArabicForTts(scene.text.trim()); const filename = `scene-${safePart(scene.id)}.mp3`; const destination = path.join(dir, filename); let metadata; try { metadata = await renderTts(normalizedText, voice, rate, destination); } catch (error) { console.warn("[Media] Edge-TTS failed; using playable fallback audio:", error instanceof Error ? error.message : error); metadata = await renderFallbackAudio(normalizedText, destination); } files.push({ sceneId: scene.id, kind: "voiceover", url: publicUrl(jobId, filename), path: destination, duration: metadata.duration }); }
  return files;
}

export async function importAudio(jobId: string, base64: string, filename = "voiceover-imported.mp3", sceneId = "001"): Promise<MediaFile> {
  const dir = await ensureJobDir(jobId); const extension = path.extname(filename).toLowerCase() === ".wav" ? ".wav" : ".mp3"; const safeName = `imported-voice${extension}`; const destination = path.join(dir, safeName); await writeFile(destination, Buffer.from(base64.replace(/^data:audio\/[^;]+;base64,/, ""), "base64")); const metadata = await probe(destination); return { sceneId, kind: "imported-voiceover", url: publicUrl(jobId, safeName), path: destination, duration: metadata.duration };
}

export async function saveUploadedAsset(jobId: string, sceneId: string, base64: string, filename: string, kind: "audio" | "sfx"): Promise<MediaFile> {
  const dir = await ensureJobDir(jobId); const extension = path.extname(filename).toLowerCase() === ".wav" ? ".wav" : ".mp3"; const safeName = `${kind}-${safePart(sceneId)}${extension}`; const destination = path.join(dir, safeName); await writeFile(destination, Buffer.from(base64.replace(/^data:[^;]+;base64,/, ""), "base64")); const metadata = await probe(destination); return { sceneId, kind: kind === "audio" ? "voiceover" : "sfx", url: publicUrl(jobId, safeName), path: destination, duration: metadata.duration };
}

function formatSrtTime(seconds: number) { const ms = Math.max(0, Math.round(seconds * 1000)); const h = Math.floor(ms / 3600000); const m = Math.floor((ms % 3600000) / 60000); const s = Math.floor((ms % 60000) / 1000); return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; }
export async function writeWordSrt(jobId: string, scenes: MediaScene[], filename = "subtitles.srt") {
  const dir = await ensureJobDir(jobId); let cursor = 0; let index = 1; const blocks: string[] = [];
  for (const scene of scenes) { const words = (scene.text || "").trim().split(/\s+/).filter(Boolean); const duration = Math.max(1.5, Number(scene.duration || 3)); const step = duration / Math.max(1, words.length); words.forEach((word, wordIndex) => { const start = cursor + wordIndex * step; const end = cursor + (wordIndex + 1) * step; blocks.push(`${index++}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${word}\n`); }); cursor += duration; }
  const destination = path.join(dir, filename); await writeFile(destination, blocks.join("\n"), "utf8"); return { path: destination, url: publicUrl(jobId, filename), duration: cursor };
}

export async function generateSfx(jobId: string, scenes: MediaScene[]): Promise<MediaFile[]> {
  const dir = await ensureJobDir(jobId); const files: MediaFile[] = [];
  for (const scene of scenes) { const duration = Math.max(1.5, Number(scene.duration || 3)); const filename = `scene-${safePart(scene.id)}.wav`; const destination = path.join(dir, filename); const filter = `anoisesrc=color=pink:amplitude=0.028:duration=${duration},lowpass=f=1200,afade=t=in:st=0:d=0.3,afade=t=out:st=${Math.max(0.3, duration - 0.3)}:d=0.3`; await execFileAsync("ffmpeg", ["-y", "-f", "lavfi", "-i", filter, "-ar", "44100", "-ac", "2", destination], { maxBuffer: 1024 * 1024 }); files.push({ sceneId: scene.id, kind: "sfx", url: publicUrl(jobId, filename), path: destination, duration }); }
  return files;
}

export async function generateImages(jobId: string, scenes: MediaScene[], options?: { aspect?: "16:9" | "9:16"; seed?: number; characterPrompt?: string; stylePrompt?: string; skillsContext?: string; learnedRules?: string }): Promise<MediaFile[]> {
  const dir = await ensureJobDir(jobId); const aspect = options?.aspect || "16:9"; const width = aspect === "9:16" ? 720 : 1280; const height = aspect === "9:16" ? 1280 : 720; const sourceWidth = 768; const sourceHeight = 432; const seed = Number.isFinite(options?.seed) ? Number(options?.seed) : 4217;
  const characterPrompt = options?.characterPrompt || "BEANIE, minimalist stick figure, round white head, two small black dot eyes, brown mustard-yellow knit beanie hat, grey hoodie, thin black-line body"; const stylePrompt = options?.stylePrompt || "hand-drawn ink-outline illustration, painterly muted cinematic colors, dramatic lighting, soft vignette"; const files: MediaFile[] = [];
  for (const [index, scene] of scenes.entries()) {
    const prompt = [characterPrompt, stylePrompt, options?.skillsContext || "", options?.learnedRules || "", scene.prompt || scene.text || `survival scene ${index + 1}`, "cinematic composition, no text, no watermark"].filter(Boolean).join(", "); const filename = `scene-${safePart(scene.id)}.jpg`; const destination = path.join(dir, filename); const candidates = [prompt.slice(0, 235), "BEANIE survival scene, hand-drawn ink outline, muted cinematic colors, dramatic light, no text", "BEANIE survival scene, cinematic, no text"]; let lastError: unknown;
    for (const candidate of candidates) { const baseUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(candidate)}?width=${sourceWidth}&height=${sourceHeight}&seed=${seed + index}&nologo=true`; for (const model of ["flux", "turbo"]) { try { await downloadTo(`${baseUrl}&model=${model}`, destination); lastError = undefined; break; } catch (error) { lastError = error; } } if (!lastError) break; }
    if (lastError) { console.warn("[Media] Image providers failed; using procedural no-watermark fallback:", lastError instanceof Error ? lastError.message : lastError); await renderFallbackImage(destination, sourceWidth, sourceHeight, index); }
    const resizedPath = `${destination}.resized.jpg`; await execFileAsync("ffmpeg", ["-y", "-i", destination, "-vf", `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`, "-q:v", "3", resizedPath], { maxBuffer: 1024 * 1024 }); await copyFile(resizedPath, destination); files.push({ sceneId: scene.id, kind: "scene-image", url: publicUrl(jobId, filename), path: destination, width, height });
  }
  return files;
}

async function writeConcat(items: Array<{ path: string }>, destination: string) { await writeFile(destination, `${items.map((file) => `file '${file.path.replaceAll("'", "'\\''")}'`).join("\n")}\n`, "utf8"); }
async function materializeAsset(assetUrl: string, dir: string) { const parsed = new URL(assetUrl, "http://local"); const filename = path.basename(decodeURIComponent(parsed.pathname)); const destination = path.join(dir, filename); if (parsed.pathname.startsWith(`${PUBLIC_MEDIA_PREFIX}/`)) { const relative = decodeURIComponent(parsed.pathname.slice(`${PUBLIC_MEDIA_PREFIX}/`.length)); const source = path.resolve(MEDIA_ROOT, relative); if (!source.startsWith(MEDIA_ROOT)) throw new Error("Invalid media path"); await copyFile(source, destination); } else if (/^https?:$/.test(parsed.protocol)) await downloadTo(assetUrl, destination); else throw new Error(`Unsupported media URL: ${assetUrl}`); return destination; }

export async function exportMp4(jobId: string, scenes: MediaScene[], options?: ExportOptions): Promise<MediaFile> {
  const dir = await ensureJobDir(jobId); const aspect = options?.aspect || "16:9"; const width = aspect === "9:16" ? 1080 : 1920; const height = aspect === "9:16" ? 1920 : 1080; const imageFiles: Array<{ scene: MediaScene; path: string }> = []; for (const scene of scenes.filter((item) => item.imageUrl)) imageFiles.push({ scene, path: await materializeAsset(scene.imageUrl!, dir) }); if (!imageFiles.length) throw new Error("Generate images before exporting a video");
  const audioFiles: Array<{ scene: MediaScene; path: string }> = []; for (const scene of scenes.filter((item) => item.audioUrl)) audioFiles.push({ scene, path: await materializeAsset(scene.audioUrl!, dir) }); const sfxFiles: Array<{ scene: MediaScene; path: string }> = []; for (const scene of scenes.filter((item) => item.sfxUrl)) sfxFiles.push({ scene, path: await materializeAsset(scene.sfxUrl!, dir) });
  const inputs: string[] = []; const filters: string[] = []; const durations = imageFiles.map(({ scene }) => Math.max(1.5, Number(scene.duration || 3))); imageFiles.forEach(({ path: imagePath }, index) => { inputs.push("-framerate", "30", "-loop", "1", "-t", String(durations[index]), "-i", imagePath); filters.push(`[${index}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,zoompan=z='min(1+on*0.0008,1.10)':d=1:s=${width}x${height}:fps=30,setsar=1,format=yuv420p,vignette=PI/5[v${index}]`); }); filters.push(`${imageFiles.map((_, index) => `[v${index}]`).join("")}concat=n=${imageFiles.length}:v=1:a=0,setsar=1[vout]`);
  const outputName = options?.outputName || `${safePart(jobId)}-${aspect.replace(":", "x")}.mp4`; const outputPath = path.join(dir, outputName); const hasVoice = audioFiles.length > 0; const hasSfx = sfxFiles.length > 0; const hasAudio = hasVoice || hasSfx; const totalDuration = durations.reduce((sum, value) => sum + value, 0); const captions = options?.captions ? await writeWordSrt(jobId, scenes) : undefined; if (!hasVoice) inputs.push("-f", "lavfi", "-t", String(totalDuration), "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  if (hasVoice) { const voiceList = path.join(dir, "audio-concat.txt"); await writeConcat(audioFiles, voiceList); inputs.push("-f", "concat", "-safe", "0", "-i", voiceList); if (hasSfx) { const sfxList = path.join(dir, "sfx-concat.txt"); await writeConcat(sfxFiles, sfxList); inputs.push("-f", "concat", "-safe", "0", "-i", sfxList); filters.push(`[${imageFiles.length}:a]volume=1.0[voice]`, `[${imageFiles.length + 1}:a]volume=0.20[sfx]`, `aevalsrc=0.018*sin(2*PI*110*t):s=44100:d=${totalDuration}[drone]`, `[voice][sfx][drone]amix=inputs=3:duration=first:weights='1 0.2 0.12',loudnorm=I=-16:TP=-1.5[aout]`); } else { filters.push(`[${imageFiles.length}:a]volume=1.0[voice]`, `aevalsrc=0.018*sin(2*PI*110*t):s=44100:d=${totalDuration}[drone]`, `[voice][drone]amix=inputs=2:duration=first:weights='1 0.12',loudnorm=I=-16:TP=-1.5[aout]`); } } else if (hasSfx) { const sfxList = path.join(dir, "sfx-concat.txt"); await writeConcat(sfxFiles, sfxList); inputs.push("-f", "concat", "-safe", "0", "-i", sfxList); filters.push(`[${imageFiles.length}:a]volume=0.08[silence]`, `[${imageFiles.length + 1}:a]volume=0.20[sfx]`, `aevalsrc=0.018*sin(2*PI*110*t):s=44100:d=${totalDuration}[drone]`, `[silence][sfx][drone]amix=inputs=3:duration=first:weights='1 0.2 0.12',loudnorm=I=-16:TP=-1.5[aout]`); }
  const videoLabel = captions ? "[vcaption]" : "[vout]"; if (captions) filters.push(`[vout]subtitles='${captions.path.replaceAll("'", "'\\''")}':force_style='FontName=Cairo,FontSize=24,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=4,Alignment=2,MarginV=120'[vcaption]`); const args = ["-y", ...inputs, "-filter_complex", filters.join(";"), "-map", videoLabel]; if (hasAudio) args.push("-map", "[aout]"); else args.push("-shortest"); args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "192k", outputPath); await execFileAsync("ffmpeg", args, { maxBuffer: 2 * 1024 * 1024 }); const metadata = await probe(outputPath); return { kind: "mp4", url: publicUrl(jobId, outputName), path: outputPath, duration: metadata.duration, width: metadata.width, height: metadata.height };
}

export async function exportProjectZip(jobId: string, scenes: MediaScene[], scriptText?: string): Promise<MediaFile> {
  const dir = await ensureJobDir(jobId); const packageDir = path.join(dir, "project-assets"); await mkdir(packageDir, { recursive: true }); const files: string[] = [];
  for (const [index, scene] of scenes.entries()) {
    const number = String(index + 1).padStart(3, "0");
    if (scene.imageUrl) { const source = await materializeAsset(scene.imageUrl, dir); const destination = path.join(packageDir, `${number}.png`); await execFileAsync("ffmpeg", ["-y", "-i", source, "-frames:v", "1", destination], { maxBuffer: 1024 * 1024 }); files.push(destination); }
    if (scene.audioUrl) { const source = await materializeAsset(scene.audioUrl, dir); const destination = path.join(packageDir, `${number}-voice${path.extname(source) || ".mp3"}`); await copyFile(source, destination); files.push(destination); }
    if (scene.sfxUrl) { const source = await materializeAsset(scene.sfxUrl, dir); const destination = path.join(packageDir, `${number}-sfx${path.extname(source) || ".wav"}`); await copyFile(source, destination); files.push(destination); }
  }
  const scriptPath = path.join(packageDir, "script.txt"); await writeFile(scriptPath, scriptText || scenes.map((scene) => scene.text || "").join("\n"), "utf8"); files.push(scriptPath);
  const captions = await writeWordSrt(jobId, scenes); const srtPath = path.join(packageDir, "subtitles.srt"); await copyFile(captions.path, srtPath); files.push(srtPath);
  const outputName = `${safePart(jobId)}-project-assets.zip`; const outputPath = path.join(dir, outputName); await execFileAsync("zip", ["-j", "-q", outputPath, ...files], { maxBuffer: 1024 * 1024 }); return { kind: "project-zip", url: publicUrl(jobId, outputName), path: outputPath };
}

export async function runAutonomousPipeline(jobId: string, scenes: MediaScene[], options?: { aspect?: "16:9" | "9:16"; captions?: boolean; characterPrompt?: string; stylePrompt?: string; skillsContext?: string; learnedRules?: string; voice?: string }) {
  const aspect = options?.aspect || "16:9";
  const pipelineScenes = (aspect === "9:16" ? scenes.map((scene) => ({ ...scene, duration: 6 })) : scenes).slice(0, 240);
  if (!pipelineScenes.length) throw new Error("At least one valid scene is required");
  const images = await generateImages(`${jobId}-images`, pipelineScenes, { aspect, seed: 4217, characterPrompt: options?.characterPrompt, stylePrompt: options?.stylePrompt, skillsContext: options?.skillsContext, learnedRules: options?.learnedRules });
  const audio = await generateAudio(`${jobId}-audio`, pipelineScenes, { voice: options?.voice, skillsContext: options?.skillsContext, learnedRules: options?.learnedRules });
  const sfx = await generateSfx(`${jobId}-sfx`, pipelineScenes);
  const imageByScene = new Map(images.map((file) => [file.sceneId, file])); const audioByScene = new Map(audio.map((file) => [file.sceneId, file])); const sfxByScene = new Map(sfx.map((file) => [file.sceneId, file]));
  const assembled = pipelineScenes.map((scene) => ({ ...scene, imageUrl: imageByScene.get(scene.id)?.url, audioUrl: audioByScene.get(scene.id)?.url, sfxUrl: sfxByScene.get(scene.id)?.url }));
  const video = await exportMp4(jobId, assembled, { aspect, captions: Boolean(options?.captions), outputName: `${safePart(jobId)}-${aspect === "9:16" ? "short" : "long"}.mp4`, learnedRules: options?.learnedRules });
  return { images, audio, sfx, video, scenes: assembled };
}

export async function repurposeShorts(jobId: string, scenes: MediaScene[], options?: { count?: number; skillsContext?: string; learnedRules?: string }) { const picks = [...scenes].sort((a, b) => Number(b.score || 0) - Number(a.score || 0)).slice(0, options?.count || 3); const result: MediaFile[] = []; for (const [index, scene] of picks.entries()) { const shortId = `${safePart(scene.id)}-short-${index + 1}`; const shortScene = { ...scene, id: shortId, duration: 30, prompt: `${scene.prompt || scene.text || "survival moment"}, vertical short-form hook, high tension` }; const image = await generateImages(`${jobId}-short-${index + 1}`, [shortScene], { aspect: "9:16", seed: 8700 + index, skillsContext: options?.skillsContext, learnedRules: options?.learnedRules }); const audio = scene.text ? await generateAudio(`${jobId}-short-${index + 1}`, [{ ...shortScene, text: `هل ستنجو؟ ${scene.text}` }], { skillsContext: options?.skillsContext, learnedRules: options?.learnedRules }) : []; const sfx = await generateSfx(`${jobId}-short-${index + 1}`, [shortScene]); const video = await exportMp4(`${jobId}-short-${index + 1}`, [{ ...shortScene, imageUrl: image[0]?.url, audioUrl: audio[0]?.url, sfxUrl: sfx[0]?.url, duration: 30 }], { aspect: "9:16", outputName: `short-${index + 1}.mp4`, learnedRules: options?.learnedRules }); result.push({ ...video, sceneId: scene.id, kind: "short-mp4" }); } return result; }

export { MEDIA_ROOT, publicUrl };
