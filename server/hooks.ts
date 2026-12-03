const formulas = [
  ["العد التنازلي", (topic: string) => `لديك 15 ثانية فقط لتنجو من ${topic}… ماذا ستفعل أولاً؟`],
  ["الرقم الصادم", (topic: string) => `أكثر من 80% يفشلون في ${topic} لأنهم يرتكبون هذا الخطأ في البداية.`],
  ["الاختيار المستحيل", (topic: string) => `إن كان عليك اختيار طريق واحد في ${topic}: الماء أم الضوء؟`],
  ["السر المخفي", (topic: string) => `العلامة الصغيرة التي تجاهلها الجميع كشفت الحقيقة في ${topic}.`],
  ["السؤال المباشر", (topic: string) => `هل ستنجو من ${topic} إذا انقطع كل شيء الآن؟`],
] as const;
export function generateHooks(topic: string, short = false, context = "") { const contextBoost = context.trim() ? 1 : 0; return formulas.map(([formula, build], index) => ({ id: `hook-${index + 1}`, formula, text: short ? `${build(topic).slice(0, 105)} 🔁` : build(topic), score: Math.min(100, 96 - index * 3 + contextBoost), loopPoint: short ? "0:02" : undefined })); }
