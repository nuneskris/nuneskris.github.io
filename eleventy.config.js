const path = require("path");
const markdownIt = require("markdown-it");

const SECTIONS = [
  "foundation",
  "architecture",
  "engineering",
  "sandbox",
  "ai",
];

module.exports = function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "images": "images" });
  eleventyConfig.addPassthroughCopy({ "files": "files" });
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });
  eleventyConfig.addPassthroughCopy({
    "google24a54eb9031a4830.html": "google24a54eb9031a4830.html",
  });
  eleventyConfig.addPassthroughCopy({
    "googlec05e744c222d9769.html": "googlec05e744c222d9769.html",
  });

  const md = markdownIt({
    html: true,
    linkify: true,
    typographer: true,
  });
  eleventyConfig.setLibrary("md", md);

  eleventyConfig.addFilter("readableDate", (value) => {
    if (!value) return "";
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    });
  });

  eleventyConfig.addFilter("year", (value) => {
    if (!value) return "";
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return String(date.getUTCFullYear());
  });

  eleventyConfig.addFilter("plainExcerpt", (value) => {
    if (!value) return "";
    return String(value)
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  });

  eleventyConfig.addFilter("inGroup", (items, group) =>
    (items || []).filter((item) => item.data.group === group)
  );

  // Previous/next pieces within an ordered series (pieces in one group that all set `order`).
  eleventyConfig.addFilter("seriesNeighbours", (items, url) => {
    const series = (items || [])
      .filter((item) => typeof item.data.order === "number")
      .sort((a, b) => a.data.order - b.data.order);
    const index = series.findIndex((item) => item.url === url);
    if (index === -1) return {};
    return { prev: series[index - 1], next: series[index + 1] };
  });

  eleventyConfig.addFilter("ungrouped", (items, groups) =>
    (items || []).filter((item) => !(groups || []).includes(item.data.group))
  );

  eleventyConfig.addFilter("navActive", (pageUrl, itemUrl) => {
    if (!pageUrl || !itemUrl) return false;
    if (itemUrl === "/") return pageUrl === "/";
    return pageUrl === itemUrl || pageUrl.startsWith(itemUrl);
  });

  for (const section of SECTIONS) {
    eleventyConfig.addCollection(section, (collectionApi) => {
      return collectionApi
        .getFilteredByGlob(`src/${section}/**/*.md`)
        .filter((item) => !item.inputPath.replace(/\\/g, "/").endsWith("/index.md"))
        .sort((a, b) => {
          const aOrder = a.data.order;
          const bOrder = b.data.order;
          if (typeof aOrder === "number" && typeof bOrder === "number" && aOrder !== bOrder) {
            return aOrder - bOrder;
          }
          const aDate = a.date ? a.date.getTime() : 0;
          const bDate = b.date ? b.date.getTime() : 0;
          if (aDate !== bDate) return bDate - aDate;
          return String(a.data.title || "").localeCompare(String(b.data.title || ""));
        });
    });
  }

  eleventyConfig.addCollection("redirects", (collectionApi) => {
    const redirects = [];
    const seen = new Set();
    for (const item of collectionApi.getAll()) {
      const from = item.data.redirect_from;
      if (!from) continue;
      const targets = Array.isArray(from) ? from : [from];
      for (const source of targets) {
        if (!source) continue;
        let normalized = source;
        if (!path.extname(normalized) && !normalized.endsWith("/")) {
          normalized = `${normalized}/`;
        }
        if (normalized === item.url) continue;
        const key = `${normalized}->${item.url}`;
        if (seen.has(key)) continue;
        seen.add(key);
        redirects.push({ from: normalized, to: item.url });
      }
    }
    return redirects;
  });

  return {
    dir: {
      input: "src",
      includes: "_includes",
      data: "_data",
      output: "_site",
    },
    markdownTemplateEngine: false,
    htmlTemplateEngine: "njk",
    templateFormats: ["md", "njk", "html"],
  };
};
