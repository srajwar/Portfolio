// Page preview for the hover cards on the Work tab.
// GET /api/preview?u=<published article URL> returns { title, description, image }.
// Only the sites the portfolio links to are fetched, and every redirect is checked too.

const ALLOWED_ORIGINS = ["https://srajwar.github.io", "https://shubham-rajwar-portfolio.vercel.app"];
const HOSTS = new Set([
  "snu.edu.in",
  "www.msruas.ac.in",
  "apollouniversity.edu.in",
  "www.bmu.edu.in",
  "bmu.edu.in",
  "www.ims-ghaziabad.ac.in",
  "nuv.ac.in",
  "headstart.biz",
  "thegrowthtrack.com",
  "www.sharda.ac.in"
]);
const MAX_BYTES = 400000;

function okUrl(u) {
  try {
    const x = new URL(u);
    return x.protocol === "https:" && !x.port && HOSTS.has(x.hostname) ? x : null;
  } catch (e) {
    return null;
  }
}

function decode(t) {
  return String(t || "")
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function meta(html, names) {
  for (const n of names) {
    const a = new RegExp('<meta[^>]+(?:property|name)=["\']' + n + '["\'][^>]*content=["\']([^"\']*)', "i").exec(html);
    if (a) return decode(a[1]);
    const b = new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + n + '["\']', "i").exec(html);
    if (b) return decode(b[1]);
  }
  return "";
}

async function fetchPage(start) {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    let r;
    try {
      r = await fetch(url.href, { redirect: "manual", signal: ctrl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; PortfolioPreview/1.0)", Accept: "text/html" } });
    } finally {
      clearTimeout(timer);
    }
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      const next = okUrl(new URL(r.headers.get("location"), url).href);
      if (!next) throw new Error("redirect off-list");
      url = next;
      continue;
    }
    if (!r.ok) throw new Error("status " + r.status);
    if (!/html/i.test(r.headers.get("content-type") || "")) throw new Error("not html");
    const reader = r.body.getReader();
    let got = 0, chunks = [];
    while (got < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      // the head is all we need
      if (Buffer.concat(chunks).toString("utf8").includes("</head>")) break;
    }
    try { reader.cancel(); } catch (e) {}
    return { html: Buffer.concat(chunks).toString("utf8"), url };
  }
  throw new Error("too many redirects");
}

module.exports = async function handler(req, res) {
  const origin = req.headers.origin || "";
  if (ALLOWED_ORIGINS.includes(origin)) { res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin"); }
  if (req.method === "OPTIONS") { res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS"); return res.status(204).end(); }
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return res.status(403).json({ error: "origin" });

  const target = okUrl(String((req.query && req.query.u) || ""));
  if (!target) return res.status(400).json({ error: "url" });

  try {
    const { html, url } = await fetchPage(target);
    const titleTag = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
    const title = meta(html, ["og:title", "twitter:title"]) || decode(titleTag && titleTag[1]);
    const description = meta(html, ["og:description", "description", "twitter:description"]);
    let image = meta(html, ["og:image", "og:image:url", "twitter:image"]);
    if (image) {
      try { image = new URL(image, url).href; } catch (e) { image = ""; }
      if (!/^https:/.test(image)) image = "";
    }
    res.setHeader("Cache-Control", "public, s-maxage=604800, stale-while-revalidate=86400");
    return res.status(200).json({ title: title.slice(0, 200), description: description.slice(0, 320), image });
  } catch (e) {
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    return res.status(502).json({ error: "fetch" });
  }
};
