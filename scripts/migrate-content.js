const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const srcRoot = path.join(root, "src");

const SECTION_LABEL = {
  foundation: "Foundation",
  architecture: "Architecture",
  engineering: "Engineering",
  sandbox: "Sandbox",
  "machine-learning": "Machine Learning",
};

const SOURCES = [
  { dir: "_foundation", section: "foundation" },
  { dir: "_architecture", section: "architecture" },
  { dir: "_engineering", section: "engineering" },
  { dir: "_sandbox", section: "sandbox" },
  { dir: "_posts", section: "machine-learning" },
];

const EXTRA = [
  {
    file: "MasterDataArchitecture.md",
    section: "architecture",
    slug: "MasterDataArchitecture",
  },
  {
    file: "DataRetentionPolicies.md",
    section: "architecture",
    slug: "DataRetentionPolicies",
  },
];

function parseFrontMatter(text) {
  if (!text.startsWith("---")) {
    return { data: {}, body: text };
  }
  const end = text.indexOf("\n---", 3);
  if (end === -1) {
    return { data: {}, body: text };
  }
  const raw = text.slice(3, end).trim();
  const body = text.slice(end + 4).replace(/^\r?\n/, "");
  const data = {};
  const lines = raw.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const match = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!match) {
      i += 1;
      continue;
    }
    const key = match[1];
    let value = match[2];
    if (value === "" || value === "|" || value === ">") {
      const items = [];
      i += 1;
      while (i < lines.length && /^\s+- /.test(lines[i])) {
        items.push(lines[i].replace(/^\s+-\s+/, "").replace(/^['"]|['"]$/g, ""));
        i += 1;
      }
      data[key] = items;
      continue;
    }
    if (
      (value.startsWith("'") && value.endsWith("'")) ||
      (value.startsWith('"') && value.endsWith('"'))
    ) {
      value = value.slice(1, -1);
    }
    data[key] = value;
    i += 1;
  }
  return { data, body };
}

function yamlQuote(value) {
  const text = String(value);
  if (/[:#{}[\],&*?|<>=!%@`]/.test(text) || text.includes("\n") || text.includes("'")) {
    return JSON.stringify(text);
  }
  return text;
}

function slugFromPermalink(permalink, section, filename) {
  if (permalink) {
    const cleaned = permalink.replace(/\/+$/, "");
    const parts = cleaned.split("/").filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return path.basename(filename, path.extname(filename));
}

function buildFrontMatter(data, section, slug) {
  const lines = ["---"];
  lines.push(`title: ${yamlQuote(data.title || slug)}`);
  lines.push("layout: layouts/piece.njk");
  lines.push(`section: ${section}`);
  lines.push(`sectionLabel: ${yamlQuote(SECTION_LABEL[section])}`);
  lines.push(`permalink: /${section}/${slug}/`);
  if (data.excerpt) lines.push(`excerpt: ${yamlQuote(data.excerpt)}`);
  if (data.date) lines.push(`date: ${yamlQuote(data.date)}`);
  if (data.venue) lines.push(`venue: ${yamlQuote(data.venue)}`);
  if (data.type) lines.push(`type: ${yamlQuote(data.type)}`);
  if (data.location) lines.push(`location: ${yamlQuote(data.location)}`);
  if (Array.isArray(data.tags) && data.tags.length) {
    lines.push("tags:");
    for (const tag of data.tags) lines.push(`  - ${yamlQuote(tag)}`);
  }
  const redirects = new Set();
  if (Array.isArray(data.redirect_from)) {
    for (const item of data.redirect_from) redirects.add(item);
  }
  if (data.permalink && data.permalink !== `/${section}/${slug}`) {
    redirects.add(data.permalink);
    redirects.add(data.permalink.replace(/\/+$/, ""));
    redirects.add(`${data.permalink.replace(/\/+$/, "")}/`);
  }
  // Keep common Academic Pages aliases by section history
  const legacyRoots = {
    foundation: ["portfolio"],
    architecture: ["publication", "publications"],
    engineering: ["talks"],
    sandbox: ["teaching"],
    "machine-learning": ["posts", "year-archive"],
  };
  for (const rootName of legacyRoots[section] || []) {
    redirects.add(`/${rootName}/${slug}`);
    redirects.add(`/${rootName}/${slug}/`);
  }
  if (redirects.size) {
    lines.push("redirect_from:");
    for (const item of [...redirects].sort()) {
      if (!item || item === `/${section}/${slug}` || item === `/${section}/${slug}/`) continue;
      lines.push(`  - ${yamlQuote(item)}`);
    }
  }
  lines.push("---", "");
  return lines.join("\n");
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function migrateFile(sourcePath, section, forcedSlug) {
  const text = fs.readFileSync(sourcePath, "utf8");
  const { data, body } = parseFrontMatter(text);
  if (!data.title && path.basename(sourcePath).startsWith("Storage-Bucket")) {
    return null;
  }
  const slug = forcedSlug || slugFromPermalink(data.permalink, section, sourcePath);
  const outDir = path.join(srcRoot, section);
  ensureDir(outDir);
  const outPath = path.join(outDir, `${slug}.md`);
  const cleanedBody = body
    .replace(/\{\%\s*include\s+base_path\s*\%\}/g, "")
    .replace(/\{\%.*?\%\}/g, "")
    .replace(/\{\{.*?\}\}/g, "");
  fs.writeFileSync(outPath, `${buildFrontMatter(data, section, slug)}${cleanedBody.trim()}\n`, "utf8");
  return outPath;
}

let count = 0;
for (const source of SOURCES) {
  const dir = path.join(root, source.dir);
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".md")) continue;
    const migrated = migrateFile(path.join(dir, name), source.section);
    if (migrated) count += 1;
  }
}

for (const item of EXTRA) {
  const sourcePath = path.join(root, item.file);
  if (!fs.existsSync(sourcePath)) continue;
  migrateFile(sourcePath, item.section, item.slug);
  count += 1;
}

console.log(`Migrated ${count} markdown files into src/`);
