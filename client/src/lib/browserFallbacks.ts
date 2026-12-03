export function renderBeanieFallbackImage(sceneIndex: number, width = 720, height = 1280) {
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d"); if (!context) throw new Error("Canvas fallback unavailable");
  const gradient = context.createLinearGradient(0, 0, width, height); gradient.addColorStop(0, "#111827"); gradient.addColorStop(.55, "#26374c"); gradient.addColorStop(1, "#080d14"); context.fillStyle = gradient; context.fillRect(0, 0, width, height);
  const glow = context.createRadialGradient(width * .72, height * .25, 10, width * .72, height * .25, width * .58); glow.addColorStop(0, "rgba(212,139,60,.42)"); glow.addColorStop(1, "rgba(212,139,60,0)"); context.fillStyle = glow; context.fillRect(0, 0, width, height);
  context.fillStyle = "rgba(8,13,20,.7)"; context.beginPath(); context.moveTo(0, height * .8); context.quadraticCurveTo(width * .3, height * .65, width * .55, height * .8); context.quadraticCurveTo(width * .8, height * .68, width, height * .75); context.lineTo(width, height); context.lineTo(0, height); context.fill();
  context.fillStyle = "#f3f4f6"; context.beginPath(); context.arc(width * .5, height * .48, Math.min(width, height) * .075, 0, Math.PI * 2); context.fill();
  context.fillStyle = "#687386"; context.beginPath(); context.moveTo(width * .38, height * .58); context.quadraticCurveTo(width * .5, height * .51, width * .62, height * .58); context.lineTo(width * .69, height * .9); context.lineTo(width * .31, height * .9); context.closePath(); context.fill();
  context.fillStyle = "#b67a32"; context.beginPath(); context.roundRect(width * .4, height * .34, width * .2, height * .09, 18); context.fill();
  context.fillStyle = "#151a22"; context.beginPath(); context.arc(width * .47, height * .48, 5, 0, Math.PI * 2); context.arc(width * .53, height * .48, 5, 0, Math.PI * 2); context.fill();
  context.fillStyle = "rgba(255,255,255,.55)"; context.font = `${Math.max(20, Math.round(width / 25))}px sans-serif`; context.textAlign = "center"; context.fillText(`BEANIE · SCENE ${sceneIndex + 1}`, width / 2, height * .95);
  return canvas.toDataURL("image/png");
}

export function playProceduralFoley(kind: "rain" | "thunder" | "heartbeat" | "wind" | "suspense", duration = 2) {
  const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return false;
  const audioContext = new AudioContextCtor(); const oscillator = audioContext.createOscillator(); const gain = audioContext.createGain();
  const frequencies = { rain: 1800, thunder: 55, heartbeat: 72, wind: 240, suspense: 110 }; oscillator.frequency.value = frequencies[kind]; oscillator.type = kind === "rain" ? "sawtooth" : "sine"; gain.gain.setValueAtTime(.0001, audioContext.currentTime); gain.gain.exponentialRampToValueAtTime(kind === "thunder" ? .18 : .045, audioContext.currentTime + .08); gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + duration); oscillator.connect(gain).connect(audioContext.destination); oscillator.start(); oscillator.stop(audioContext.currentTime + duration); window.setTimeout(() => void audioContext.close(), (duration + .3) * 1000); return true;
}
