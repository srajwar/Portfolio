// Newest Pehle Research videos and Medium articles, for the Projects tab.
// GET /api/latest returns { videos: [...], articles: [...] }, newest first.
// The page ships with a saved list, so an empty answer here just leaves that list in place.

const YOUTUBE_FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=UCH0Ar47SKgfkzFsUZGrYPpA";
const MEDIUM_FEED = "https://medium.com/feed/@shubhamrajwar05";
const MAX_ITEMS = 6;

function decode(t) {
  return String(t || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function pick(xml, re) {
  const m = re.exec(xml);
  return m ? decode(m[1]) : "";
}

// Dates as YYYY-MM-DD in Indian time, the way the page writes them
function day(value) {
  const t = Date.parse(value);
  return Number.isNaN(t) ? "" : new Date(t + 5.5 * 36e5).toISOString().slice(0, 10);
}

function blocks(xml, tag) {
  return xml.match(new RegExp("<" + tag + ">[\\s\\S]*?</" + tag + ">", "g")) || [];
}

function parseVideos(xml) {
  return blocks(xml, "entry").map((e) => {
    const id = pick(e, /<yt:videoId>([\w-]{11})<\/yt:videoId>/);
    const short = /<link[^>]+href="https:\/\/www\.youtube\.com\/shorts\//.test(e);
    return {
      title: pick(e, /<title>([\s\S]*?)<\/title>/),
      url: id && (short ? "https://www.youtube.com/shorts/" + id : "https://www.youtube.com/watch?v=" + id),
      image: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg",
      date: day(pick(e, /<published>([^<]+)<\/published>/)),
      label: short ? "YouTube Short" : "YouTube",
    };
  }).filter((v) => v.title && v.url && v.date).slice(0, MAX_ITEMS);
}

function parseArticles(xml) {
  return blocks(xml, "item").map((e) => {
    const story = /<category>(?:<!\[CDATA\[)?(?:short-story|fiction)\b/i.test(e);
    return {
      title: pick(e, /<title>([\s\S]*?)<\/title>/),
      url: pick(e, /<link>([\s\S]*?)<\/link>/).split("?")[0],
      image: pick(e, /<img[^>]+src="(https:\/\/cdn-images-1\.medium\.com\/[^"]+)"/).replace("/max/1024/", "/max/640/"),
      date: day(pick(e, /<pubDate>([^<]+)<\/pubDate>/)),
      label: story ? "Medium · Short story" : "Medium",
    };
  }).filter((a) => a.title && a.url.startsWith("https://medium.com/") && a.date).slice(0, MAX_ITEMS);
}

async function load(url, parse) {
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; PortfolioFeed/1.0)", Accept: "application/xml,text/xml" },
    });
    if (!r.ok) throw new Error("status " + r.status);
    return parse(await r.text());
  } catch (e) {
    console.error("latest", new URL(url).hostname, e && e.message);
    return [];
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*"); // public feeds, and one cached copy serves both sites
  if (req.method !== "GET") { res.status(405).json({ error: "GET only" }); return; }
  const [videos, articles] = await Promise.all([load(YOUTUBE_FEED, parseVideos), load(MEDIUM_FEED, parseArticles)]);
  // Checked again every 30 minutes; sooner if a feed didn't answer
  const age = videos.length && articles.length ? 1800 : 120;
  res.setHeader("Cache-Control", "public, max-age=300, s-maxage=" + age + ", stale-while-revalidate=86400");
  res.status(200).json({ videos, articles });
};
module.exports.parseVideos = parseVideos;
module.exports.parseArticles = parseArticles;
