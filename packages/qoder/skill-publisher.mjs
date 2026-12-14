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
  return { name, files, fingerprint: fingerprint(files) };
}
export function skillForm(pkg, create = false) {
  assertResource(pkg.name, resourceNames().skill);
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
    if (
      !(body instanceof FormData) ||
      !body.getAll("files").length ||
      body
        .getAll("files")
        .some((f) => !paths.some((p) => f.name === names.skill + "/" + p)) ||
      (!id && body.get("display_title") !== names.skill)
    )
      throw new Error("arch-a invalid Skill upload");
  } else if (kind === "agents") {
    if (!id || body.name !== undefined) assertResource(body.name, names.agent);
    if (
      body.skills?.length !== 1 ||
      !inventory.has("skills/" + body.skills[0].skill_id)
    )
      throw new Error("arch-a unverified Agent Skill");
  } else if (kind === "environments" && !id)
    assertResource(body.name, names.environment);
  else throw new Error("arch-a disallowed write");
}
export class PublishClient {
  constructor(token, fetchImpl = globalThis.fetch) {
    inventories.set(this, new Set());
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
          assertResource(row.name, resourceNames().skill);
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
  assertResource(pkg.name, resourceNames().skill);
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
    skills: resourceNames().skill,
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
  if (kind === "skills") return item;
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
