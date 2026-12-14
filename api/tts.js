// TEMPORARY: makes the narration for the four portfolio videos with Gemini's speech model.
// Only the fixed scripts below can be spoken, so this can't be used to read out other text.
// Uses the GEMINI_API_KEY Vercel env var. To be removed once the new audio is in the videos.
const MODELS = [process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts"];
const STYLE = "Narrate the lines below for a short explainer video, as a warm, confident Indian English male voice at a natural, steady pace. Leave a clear one-second pause between lines.";
const SCRIPTS = {
  "how-i-work": [
    "Hi, I'm Shubham Ruj-waar, a Content Strategist and SEO Writer. Here's how I turn a search into a page that ranks.",
    "I start with what people actually search: the words they type, the related searches, and the questions they ask.",
    "Then I build the outline around those questions. Every heading matches a real question, so readers and search engines find the answer fast.",
    "Next, I write the line an AI answer can quote. The answer comes first, in two clear lines, and the detail follows.",
    "Then it climbs, and the clicks follow. This page earned 59,900 Google clicks from January to July 2026.",
    "I'm Shubham Ruj-waar, and I'm open to full-time roles.",
  ],
  "what-is-aeo": [
    "What is AEO? Answer engine optimisation, explained in thirty seconds.",
    "People don't just search any more. They ask.",
    "AI answers pull from pages that answer clearly, and quote the line that answers the question.",
    "So I write answer first: a direct answer in the first two lines, question-style headings, short FAQ answers, and facts with sources.",
    "That's AEO. Pages that both Google and AI can quote. I'm Shubham Ruj-waar.",
  ],
  "refresh-a-page": [
    "Here's how I refresh a page that stopped ranking.",
    "First, the data. Clicks are sliding, and the page is out of date.",
    "Then I fix what's stale: the year, the fees and the dates, and I cut what no longer helps.",
    "Next, I add the questions people ask now, with an intro that answers first.",
    "Then I publish, and watch it recover.",
    "Old pages, new life. I'm Shubham Ruj-waar, Content Strategist and SEO Writer.",
  ],
  "client-and-reader": [
    "Every brief has two readers: the client, and the person searching.",
    "First, I read the brief and list what the client must see. Key messages, the programme, the call to action, the tone.",
    "Then I read the search: what people type and ask. Those questions decide the headings, not the brochure.",
    "Next, I match each client need to a reader question. Anything that serves only the brand moves lower on the page.",
    "Then I write both at once. The answer comes first for the reader, and the client's message sits right where the reader needs it.",
    "Before it goes out, I check it twice: once as the client, once as the reader.",
    "One page that the client signs off and the reader trusts. I'm Shubham Ruj-waar.",
  ],
};
const NAMES = { a: "रजवार", b: "Raj-waar", c: "Rajwaar", d: "Ruj-waar", e: "Rajwar (रजवार)" };
const VOICES = ["Orus", "Alnilam", "Algenib", "Iapetus", "Schedar", "Sadaltager", "Rasalgethi", "Fenrir", "Puck", "Algieba", "Charon"];
let calls = 0, windowStart = Date.now();
function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
const COUNTS = Object.fromEntries(Object.entries(SCRIPTS).filter(([k]) => k !== "name").map(([k, v]) => [k, v.length]));
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const id = String((req.query && req.query.v) || "");
  const voice = VOICES.includes(req.query && req.query.voice) ? req.query.voice : "Charon";
  const nameKey = Object.prototype.hasOwnProperty.call(NAMES, req.query && req.query.name) ? req.query.name : "a";
  const nm = (t) => t.replace(/Ruj-waar/g, NAMES[nameKey]);
  if (id === "name") {
    SCRIPTS.name = ["Hi, I'm Shubham Ruj-waar, a Content Strategist and SEO Writer."];
  }
  if (id === "counts") { res.status(200).json(COUNTS); return; }
  if (!SCRIPTS[id]) { res.status(404).json({ error: "unknown video" }); return; }
  if (Date.now() - windowStart > 3600e3) { windowStart = Date.now(); calls = 0; }
  if (++calls > 60) { res.status(429).json({ error: "too many requests, try in an hour" }); return; }
  const key = process.env.GEMINI_API_KEY;
  if (!key) { res.status(503).json({ error: "speech is not set up" }); return; }
  const ln = req.query && req.query.line !== undefined ? parseInt(req.query.line, 10) : -1;
  if (ln >= SCRIPTS[id].length) { res.status(404).json({ error: "unknown line" }); return; }
  const PREFIXES = ["Say in a warm, confident Indian English male voice, at a natural pace: ", "Read aloud in a warm, confident Indian English male voice: \"", "Narrator, speaking clearly: \""];
  const alt = Math.min(Math.max(parseInt((req.query && req.query.alt) || "0", 10) || 0, 0), PREFIXES.length - 1);
  const text = ln >= 0 ? PREFIXES[alt] + nm(SCRIPTS[id][ln]) + (alt ? '"' : '') : STYLE + "\n\n" + nm(SCRIPTS[id].join("\n\n"));
  let lastErr = "";
  for (const model of MODELS) {
    const t0 = Date.now();
    try {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
        }),
        signal: AbortSignal.timeout(110000),
      });
      const j = await r.json().catch(() => ({}));
      console.log("tts", id, ln, model, r.status, Date.now() - t0 + "ms", r.ok ? "" : ((j.error && j.error.message) || "").slice(0, 300));
      if (!r.ok) { lastErr = model + ": " + r.status + " " + ((j.error && j.error.message) || "").slice(0, 160); continue; }
      const part = (((j.candidates || [])[0] || {}).content || {}).parts || [];
      const audio = part.find((p) => p.inlineData && p.inlineData.data);
      if (!audio) { lastErr = model + ": no audio in reply"; console.log("tts", id, ln, "alt", alt, "no audio", JSON.stringify({f: ((j.candidates || [])[0] || {}).finishReason, t: part.map((p) => (p.text || "").slice(0, 80)), pf: j.promptFeedback}).slice(0, 300)); continue; }
      const m = /rate=(\d+)/.exec(audio.inlineData.mimeType || "");
      const out = wav(Buffer.from(audio.inlineData.data, "base64"), m ? +m[1] : 24000);
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("X-Model", model);
      res.status(200).send(out);
      return;
    } catch (e) { lastErr = model + ": " + String(e && e.message).slice(0, 120); console.log("tts", id, ln, model, "error", String(e && e.name), Date.now() - t0 + "ms"); }
  }
  res.status(502).json({ error: lastErr || "speech failed" });
};
