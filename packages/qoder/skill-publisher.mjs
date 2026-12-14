import { resourceNames, assertResource } from "../domain/isolation.mjs";
import { createHash } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import { unzipSync } from "fflate";
const BASE = "https://api.qoder.com.cn/api/v1/cloud";
const paths = [
  "SKILL.md",
  "references/inspiration.md",
  "references/shopping.md",
  "references/outfits.md",
];
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fingerprint = (files) =>
  hash(
    JSON.stringify(
      files
        .map((f) => [f.path, hash(normalize(f.bytes))])
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
export function normalize(bytes) {
  return Buffer.from(
    Buffer.from(bytes).toString("utf8").replace(/\r\n?/g, "\n"),
  );
}
export async function loadStyleSkill() {
  const name = resourceNames().skill;
  const files = await Promise.all(
    paths.map(async (path) => {
      const file = new URL(
        `./skills/muse-style-discovery/${path}`,
        import.meta.url,
      );
      if (!(await lstat(file)).isFile())
        throw new Error("Skill uploads must contain regular files only");
      return {
        path: `${name}/${path}`,
        bytes: Buffer.from(
          normalize(await readFile(file))
            .toString()
            .replaceAll("muse-style-discovery", name),
        ),
      };
    }),
  );
  if (!files[0].bytes.toString().startsWith(`---\nname: ${name}\n`))
    throw new Error("Skill name and directory must agree");
  for (const f of files) {
    if (
      f.bytes.length > 256000 ||
      /\b(?:ei|sk|pat|sat)[-_][A-Za-z0-9_-]{16,}/.test(f.bytes.toString())
    )
      throw new Error(
        "Skill file too large or contains a credential-like value",
      );
  }
  return pack(name, files);
}
export function skillForm(pkg, create = false) {
  checkPackage(pkg);
  const body = new FormData();
  for (const f of pkg.files)
    body.append(
      "files",
      new Blob([f.bytes], { type: "text/markdown" }),
      f.path,
    );
  if (create) {
    body.append("display_title", pkg.name);
    body.append(
      "metadata",
      JSON.stringify({ muse_app: "muse-mobile", muse_skill: pkg.name }),
    );
  }
  forms.set(body, { name: pkg.name, files: body.getAll("files") });
  return body;
}
export function archiveMatches(bytes, pkg) {
  if (bytes.length > 2 * 1024 * 1024)
    throw new Error("Unexpected Skill archive size");
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (entry) => {
      total += entry.originalSize;
      if (total > 1024 * 1024 || entry.originalSize > 256000)
        throw new Error("Unexpected expanded Skill size");
      return !entry.name.endsWith("/");
    },
  });
  // Compare file contents, not ZIP timestamps/compression or mutable Skill metadata.
  return (
    fingerprint(
      Object.entries(files).map(([path, bytes]) => ({ path, bytes })),
    ) === pkg.fingerprint
  );
}
const inventories = new WeakMap();
function allowPath(client, path, body) {
  const names = resourceNames(),
    inventory = inventories.get(client);
  const [, kind, id, ...rest] = path.split("?")[0].split("/");
  if (
    !["agents", "environments", "skills", "models"].includes(kind) ||
    path.includes("..") ||
    (id !== undefined &&
      (!inventory.has(kind + "/" + id) ||
        (rest.length &&
          (kind !== "skills" ||
            !/^versions(?:\/\d+(?:\/content)?)?$/.test(rest.join("/"))))))
  )
    throw new Error("arch-a unverified Qoder target");
  if (body === undefined) return;
  if (kind === "skills") {
    const form = forms.get(body);
    if (
      !form ||
      (id && skillOwners.get(client)?.get(id) !== form.name) ||
      (!id && body.get("display_title") !== form.name) ||
      body.getAll("files").length !== form.files.length ||
      body.getAll("files").some((f, i) => f !== form.files[i])
    )
      throw new Error("arch-a invalid Skill upload");
  } else if (kind === "agents") {
    if (!id || body.name !== undefined) assertResource(body.name, names.agent);
    if (
      !Array.isArray(body.skills) ||
      ![1, 9].includes(body.skills.length) ||
      body.skills.some(
        (b) =>
          !inventory.has("skills/" + b.skill_id) || !/^\d+$/.test(b.version),
      )
    )
      throw new Error("arch-a unverified Agent Skill");
  } else if (kind === "environments" && !id)
    assertResource(body.name, names.environment);
  else throw new Error("arch-a disallowed write");
}
export class PublishClient {
  constructor(token, fetchImpl = globalThis.fetch) {
    inventories.set(this, new Set());
    skillOwners.set(this, new Map());
    this.token = token;
    this.fetch = fetchImpl;
  }
  async request(path, body, binary = false) {
    allowPath(this, path, body);
    const write = body !== undefined;
    let response;
    try {
      response = await this.fetch(BASE + path, {
        method: write ? "POST" : "GET",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...(write && !(body instanceof FormData)
            ? { "Content-Type": "application/json" }
            : {}),
        },
        ...(write
          ? { body: body instanceof FormData ? body : JSON.stringify(body) }
          : {}),
      });
    } catch {
      throw Object.assign(
        new Error(
          "Qoder connection interrupted; reconcile the saved journal before another write",
        ),
        { uncertain: write },
      );
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw Object.assign(
        new Error(`Qoder HTTP ${response.status}; no automatic retry`),
        {
          status: response.status,
          uncertain:
            write &&
            ![400, 401, 403, 404, 409, 413, 422].includes(response.status),
        },
      );
    }
    let result;
    try {
      const reader = response.body.getReader(),
        parts = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 2 * 1024 * 1024) {
          await reader.cancel();
          throw new Error("Response too large");
        }
        parts.push(Buffer.from(value));
      }
      const bytes = Buffer.concat(parts);
      result = binary ? bytes : JSON.parse(bytes.toString());
    } catch {
      throw Object.assign(
        new Error("Qoder response unreadable; reconcile the journal"),
        { uncertain: write },
      );
    }
    if (write && ["/agents", "/environments", "/skills"].includes(path)) {
      const kind = path.slice(1),
        row = result.data ?? result;
      if (kind === "skills") {
        skillId(row.id);
        if (row.name !== undefined)
          assertResource(row.name, forms.get(body).name);
        skillOwners.get(this).set(row.id, forms.get(body).name);
      } else checkResource(kind, row, body.name);
      inventories.get(this).add(kind + "/" + row.id);
    }
    return result;
  }
  async list(path) {
    const all = [],
      seen = new Set();
    let page;
    do {
      const r = await this.request(
        path +
          (path.includes("?") ? "&" : "?") +
          "limit=100" +
          (page ? "&page=" + encodeURIComponent(page) : ""),
      );
      if (!Array.isArray(r.data))
        throw new Error("Qoder list response invalid");
      all.push(...r.data);
      page = r.has_more ? r.next_page : null;
      if (r.has_more && !page)
        throw new Error("Qoder pagination cursor missing");
      if (page && seen.has(page))
        throw new Error("Qoder pagination cursor repeated");
      if (page) seen.add(page);
    } while (page);
    return all;
  }
}
const skillId = (id) => {
  if (!/^skill_[A-Za-z0-9_-]+$/.test(id ?? ""))
    throw new Error("Invalid Skill id");
  return id;
};
const version = (value) => {
  if (typeof value !== "string" || !/^\d+$/.test(value))
    throw new Error("Skill version must be a pinned numeric string");
  return value;
};
export async function publishStyleSkill({
  client,
  pkg,
  journal,
  persist,
  configuredId,
}) {
  checkPackage(pkg);
  const state = journal.skill;
  if (state?.status === "dispatching" && state.fingerprint !== pkg.fingerprint)
    throw new Error(
      "Unconfirmed Skill upload has different content; reconcile it first",
    );
  let id = configuredId || state?.id;
  if (
    state?.status === "dispatching" &&
    configuredId &&
    state.id &&
    configuredId !== state.id
  )
    throw new Error("Unconfirmed Skill upload belongs to a different resource");
  id = (await selectResource(client, "skills", pkg.name, id))?.id;
  async function confirm(id, v) {
    const meta = await client.request(
      `/skills/${skillId(id)}/versions/${version(v)}`,
    );
    if (
      meta.name !== pkg.name ||
      meta.directory !== pkg.name ||
      meta.skill_id !== id ||
      meta.version !== v
    )
      throw new Error("Skill version readback mismatch");
    if (
      !archiveMatches(
        await client.request(
          `/skills/${id}/versions/${v}/content`,
          undefined,
          true,
        ),
        pkg,
      )
    )
      throw new Error("Uploaded Skill content does not match local files");
    journal.skill = {
      status: "confirmed",
      id,
      version: v,
      fingerprint: pkg.fingerprint,
    };
    await persist();
    return { type: "custom", skill_id: id, version: v };
  }
  if (id) {
    skillId(id);
    const versions = await client.list(`/skills/${id}/versions`);
    if (
      !versions.length ||
      versions.some(
        (v) =>
          v.name !== pkg.name || v.directory !== pkg.name || v.skill_id !== id,
      )
    )
      throw new Error("Configured Skill belongs to a different skill name");
    for (const v of versions) {
      if (
        archiveMatches(
          await client.request(
            `/skills/${id}/versions/${version(v.version)}/content`,
            undefined,
            true,
          ),
          pkg,
        )
      )
        return confirm(id, v.version);
    }
    if (state?.status === "dispatching")
      throw new Error(
        "Previous Skill upload still unconfirmed; no second upload sent",
      );
  } else if (state?.status === "dispatching")
    throw new Error(
      "Previous Skill creation still unconfirmed; no second create sent",
    );
  journal.skill = {
    status: "dispatching",
    id: id ?? null,
    fingerprint: pkg.fingerprint,
  };
  await persist();
  let result;
  try {
    result = await client.request(
      id ? `/skills/${id}/versions` : "/skills",
      skillForm(pkg, !id),
    );
  } catch (e) {
    if (e.uncertain === false) {
      journal.skill.status = "rejected";
      await persist();
    }
    throw e;
  }
  if (result.name !== undefined) assertResource(result.name, pkg.name);
  if (result.directory !== undefined)
    assertResource(result.directory, pkg.name);
  id = skillId(id ?? result.id);
  const v = result.version ?? result.latest_version;
  // Save returned identifiers before any readback; GET failure never discards the receipt.
  journal.skill = { ...journal.skill, id, version: v };
  await persist();
  return confirm(id, v);
}

const idPatterns = {
  agents: /^agent_[A-Za-z0-9_-]+$/,
  environments: /^env_[A-Za-z0-9_-]+$/,
  skills: /^skill_[A-Za-z0-9_-]+$/,
};
export function checkResource(kind, resource, name, id) {
  if (!idPatterns[kind]?.test(resource?.id) || (id && resource.id !== id))
    throw new Error("arch-a Qoder ID mismatch");
  assertResource(
    resource.name ?? (kind === "skills" ? resource.display_title : undefined),
    name,
  );
  if (kind === "skills") {
    for (const field of [
      resource.display_title,
      resource.metadata?.muse_skill,
      resource.directory,
    ])
      if (field !== undefined) assertResource(field, name);
  }
  return resource;
}
// Never dereference a configured or journal ID before matching the A name in inventory.
export async function selectResource(client, kind, name, id) {
  const expected = {
    agents: resourceNames().agent,
    environments: resourceNames().environment,
    skills: allowedNames().includes(name) ? name : resourceNames().skill,
  };
  assertResource(name, expected[kind]);
  const list = await client.list(
    kind === "skills" ? "/skills?source=custom" : "/" + kind,
  );
  const matches = list.filter((x) =>
    id
      ? x.id === id
      : x.name === name ||
        (kind === "skills" &&
          (x.display_title === name || x.metadata?.muse_skill === name)),
  );
  if (matches.length > 1 || (!matches.length && id))
    throw new Error("arch-a Qoder resource ambiguous or missing");
  if (!matches.length) return null;
  const item = checkResource(kind, matches[0], name, id);
  inventories.get(client)?.add(kind + "/" + item.id);
  if (kind === "skills") {
    skillOwners.get(client)?.set(item.id, name);
    return item;
  }
  const result = await client.request("/" + kind + "/" + item.id);
  return checkResource(kind, result.data ?? result, name, item.id);
}
export async function preflight(client, env, journal = {}) {
  const names = resourceNames(env);
  const agent = await selectResource(
    client,
    "agents",
    names.agent,
    env.QODER_AGENT_ID || journal.agents?.id,
  );
  const environment = await selectResource(
    client,
    "environments",
    names.environment,
    env.QODER_ENVIRONMENT_ID || journal.environments?.id,
  );
  const skill = await selectResource(
    client,
    "skills",
    names.skill,
    env.QODER_STYLE_SKILL_ID || journal.skill?.id,
  );
  if (
    agent?.skills?.some(
      (s) => !skill || s.type !== "custom" || s.skill_id !== skill.id,
    )
  )
    throw new Error("arch-a unverified Skill binding");
  if (agent?.skills?.length) {
    if (agent.skills.length !== 1)
      throw new Error("arch-a ambiguous Skill binding");
    const pinned = version(agent.skills[0].version);
    const meta = await client.request(
      "/skills/" + skill.id + "/versions/" + pinned,
    );
    assertResource(meta.name, names.skill);
    if (
      meta.skill_id !== skill.id ||
      meta.version !== pinned ||
      meta.directory !== names.skill
    )
      throw new Error("arch-a Skill mismatch");
  }
  return { agent, environment, skill };
}
export async function verifyBindings(
  env,
  client = new PublishClient(env.QODER_ACCESS_TOKEN),
) {
  if (
    !env.QODER_AGENT_ID ||
    !env.QODER_ENVIRONMENT_ID ||
    !env.QODER_STYLE_SKILL_ID
  )
    throw new Error("arch-a Qoder bindings incomplete");
  const { agent } = await preflight(client, env);
  if (
    agent.version !== Number(env.QODER_AGENT_VERSION) ||
    agent.skills?.length !== 1 ||
    agent.skills[0].version !== env.QODER_STYLE_SKILL_VERSION
  )
    throw new Error("arch-a Qoder version mismatch");
}

import { checkSkillTools } from "./tool-registry.mjs";
const logicalSkills =
  "fashion-discovery outfit-composition personal-stylist proactive-stylist shopping-advisor size-consultant style-intelligence trend-research virtual-tryon".split(
    " ",
  );
const allowedNames = () => [
  resourceNames().skill,
  ...[...logicalSkills, "router"].map((n) => "muse-arch-a-" + n),
];
const forms = new WeakMap(),
  skillOwners = new WeakMap(),
  verified = new Map();
function checkPackage(pkg) {
  if (
    !allowedNames().includes(pkg.name) ||
    pkg.fingerprint !== fingerprint(pkg.files) ||
    verified.get(pkg.name) !== pkg.fingerprint
  )
    throw Error("arch-a unverified Skill package");
}
function pack(name, files) {
  if (
    new Set(files.map((f) => f.path)).size !== files.length ||
    !files[0].bytes.toString().startsWith("---\nname: " + name + "\n")
  )
    throw Error("Invalid Skill tree");
  for (const f of files)
    if (
      f.bytes.length > 256000 ||
      /\b(?:ei|sk|pat|sat)[-_][A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9_.-]{12,}|(?:password|api[_-]?key|token)\s*[:=]\s*["']?[\w-]{12,}/i.test(
        f.bytes.toString(),
      )
    )
      throw Error("Unsafe Skill content");
  const pkg = { name, files, fingerprint: fingerprint(files) };
  verified.set(name, pkg.fingerprint);
  return pkg;
}
export async function archPackages(mode = "single") {
  const packages = [];
  for (const key of logicalSkills) {
    const base = new URL("./skills-a/" + key + "/", import.meta.url),
      name = "muse-arch-a-" + key;
    const m = JSON.parse(
      await readFile(new URL("manifest.json", base), "utf8"),
    );
    const files = [];
    for (const entry of m.uploadFiles ?? m.uploadAllowlist) {
      const path = entry.path ?? entry;
      if (!/^(SKILL|references\/[a-z0-9-]+)\.md$/.test(path))
        throw Error("Invalid allowlist");
      const url = new URL(path, base);
      if (
        !(await lstat(url)).isFile() ||
        (await lstat(base)).isSymbolicLink() ||
        (await lstat(new URL(".", url))).isSymbolicLink()
      )
        throw Error("Invalid file");
      const source = normalize(await readFile(url));
      const expected =
        entry.sha256 ?? m.readFiles?.find((x) => x.path === path)?.sha256;
      if (!expected || hash(source) !== expected)
        throw Error("Manifest hash mismatch " + key + "/" + path);
      const text = source.toString();
      checkSkillTools(m, text);
      files.push({
        path: name + "/" + path,
        bytes: Buffer.from(
          text.replace("name: " + key + "\n", "name: " + name + "\n"),
        ),
      });
    }
    packages.push(pack(name, files));
  }
  if (mode === "multi") return packages;
  if (mode !== "single") throw Error("Unknown routing mode");
  const name = "muse-arch-a-router";
  const index = [
    "---",
    "name: " + name,
    "description: MUSE 搭配、选购、发现、试穿与个人风格服务",
    "---",
    "按本轮目标仅读取匹配的入口及必要参考。未声明的工具不可用，禁止绕行。",
  ];
  const refs = [];
  for (const pkg of packages) {
    const key = pkg.name.slice("muse-arch-a-".length);
    index.push(
      "- [ " +
        key +
        " ](references/" +
        key +
        "/SKILL.md) " +
        pkg.files[0].bytes.toString().match(/^description: (.+)/m)?.[1],
    );
    for (const f of pkg.files)
      refs.push({
        path: f.path.replace(pkg.name + "/", name + "/references/" + key + "/"),
        bytes: f.bytes,
      });
  }
  return [
    pack(name, [
      { path: name + "/SKILL.md", bytes: Buffer.from(index.join("\n") + "\n") },
      ...refs,
    ]),
  ];
}

// Only return an activatable group after every immutable archive has passed readback.
// Callers persist the entire journal; an interrupted group never changes the active pointer.
export async function publishArchGroup({
  client,
  mode = "single",
  journal,
  persist,
}) {
  const packages = await archPackages(mode);
  const bindings = [];
  journal.archPackages ??= {};
  for (const pkg of packages) {
    const part = (journal.archPackages[pkg.name] ??= {});
    const binding = await publishStyleSkill({
      client,
      pkg,
      journal: part,
      persist: () => persist(journal),
    });
    bindings.push({ ...binding, name: pkg.name, fingerprint: pkg.fingerprint });
  }
  const release = { mode, bindings };
  journal.previousRelease = journal.activeRelease;
  journal.activeRelease = release;
  await persist(journal);
  return structuredClone(release);
}
export async function verifyArchRelease(client, release) {
  const names = release.mode === "multi" ? logicalSkills : ["router"];
  if (
    !["single", "multi"].includes(release.mode) ||
    release.bindings.length !== names.length
  )
    throw Error("Incomplete Skill release");
  for (const [i, b] of release.bindings.entries()) {
    assertResource(b.name, "muse-arch-a-" + names[i]);
    await selectResource(client, "skills", b.name, skillId(b.skill_id));
    const path = "/skills/" + b.skill_id + "/versions/" + version(b.version);
    const meta = await client.request(path);
    if (
      meta.name !== b.name ||
      meta.directory !== b.name ||
      meta.version !== b.version ||
      meta.skill_id !== b.skill_id ||
      !archiveMatches(
        await client.request(path + "/content", undefined, true),
        b,
      )
    )
      throw Error("Skill snapshot mismatch");
  }
  return release.bindings.map(({ skill_id, version }) => ({
    type: "custom",
    skill_id,
    version,
  }));
}
