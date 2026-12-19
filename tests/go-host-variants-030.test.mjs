import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DESKTOP_030, GO_HOST_030, GO_HOST_VARIANTS } from "../lib/go-host-variants.js";
import { ALL_PATCHES, applyReplacementsToText, diagnosePatchText, goHostEra, patchStatus, targetFiles } from "../lib/core.js";

const GO_030_IDS = [13, 14, 18, 35, 40, 55, 60, 62, 72, 74, 87, 88];
const RETIRED_030_IDS = [56, 77];

function withGoHost(forced, fn) {
  const prev = process.env.DSH_PURGE_GO_HOST;
  process.env.DSH_PURGE_GO_HOST = forced;
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.DSH_PURGE_GO_HOST;
    else process.env.DSH_PURGE_GO_HOST = prev;
  }
}

async function withGoHostAsync(forced, fn) {
  const prev = process.env.DSH_PURGE_GO_HOST;
  process.env.DSH_PURGE_GO_HOST = forced;
  try {
    return await fn();
  } finally {
    if (prev === undefined) delete process.env.DSH_PURGE_GO_HOST;
    else process.env.DSH_PURGE_GO_HOST = prev;
  }
}

function fixture(version) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-go-era-"));
  const aiBase = path.join(dir, "@deepseek-ai");
  fs.mkdirSync(path.join(aiBase, "dsh"), { recursive: true });
  fs.writeFileSync(path.join(aiBase, "dsh", "package.json"), JSON.stringify({ name: "@deepseek-ai/dsh", version }));
  return aiBase;
}

function rmFixture(aiBase) {
  fs.rmSync(path.dirname(aiBase), { recursive: true, force: true });
}

test("0.3 适配层覆盖升级后失配的补丁（新变体 + 目标文件重映射）", () => {
  for (const id of GO_030_IDS) {
    const entry = GO_HOST_030[id];
    assert.ok(entry, `#${id} 缺 0.3 适配项`);
    assert.ok(entry.variants === undefined || Array.isArray(entry.variants), `#${id} variants 形状不对`);
    assert.ok((entry.variants && entry.variants.length > 0) || Array.isArray(entry.goFiles) || entry.softSettle, `#${id} 既无变体也无目标重映射`);
  }
  assert.deepEqual(GO_HOST_030[55].goFiles, ["llm-deepseek"]);
  assert.deepEqual(GO_HOST_030[60].goFiles, ["tool-registry-ptc", "tool-registry-ptc-types"]);
  assert.deepEqual(GO_HOST_030[62].goFiles, ["dsh-tools-shared"]);
  assert.ok(GO_HOST_030[88].softSettle, "#88 严格判定已并入 #87 产物");
  for (const id of RETIRED_030_IDS) assert.equal(GO_HOST_030[id].retiredOn030, true);
});

test("0.3 变体的 pattern 替换自己的原文样本后判为 applied", () => {
  const modern = fixture("0.3.0-rc.2");
  try {
    withGoHost("1", () => {
      assert.equal(goHostEra(modern), "030"); // 锁定代际后再走 patchReplacements
      for (const id of GO_030_IDS) {
        const patch = ALL_PATCHES.find((p) => p.id === id);
        const entry = GO_HOST_030[id];
        if (!patch || !entry || !Array.isArray(entry.variants) || entry.variants.length === 0) continue;
        // 87 / 62 是一条补丁配多条锚点（#87 先改开头再改结尾，拼接成样本）
        const sample = entry.variants.map((v) => v.pattern).join("\n");
        const out = applyReplacementsToText(sample, patch, "host.js");
        assert.equal(out.changed, true, `#${id} 0.3 变体没匹配上自己的原文`);
        assert.equal(diagnosePatchText(out.text, patch, "host.js").outcome, "applied", `#${id} 替换后不算已生效`);
      }
    });
  } finally {
    rmFixture(modern);
  }
});

test("0.3 变体不在 0.2 手机上误触发（legacy 代际不合并 GO_HOST_030）", () => {
  const patch = ALL_PATCHES.find((p) => p.id === 87);
  const sample = GO_HOST_030[87].variants.map((v) => v.pattern).join("\n");
  const fakeLegacy = fixture("0.2.2-rc.1");
  try {
    withGoHost("1", () => {
      // 把宿主定位到 0.2.2 引擎，GO_HOST_030 不应被合并进来
      assert.equal(goHostEra(fakeLegacy), "legacy");
      const out = applyReplacementsToText(sample, patch, "host.js");
      assert.equal(out.changed, false, "0.2 引擎不应套用 0.3 变体");
    });
  } finally {
    rmFixture(fakeLegacy);
  }
});

test("版本闸门：0.3.0-rc.2 识别为 030，0.2.2-rc.1 为 legacy", () => {
  const modern = fixture("0.3.0-rc.2");
  const legacy = fixture("0.2.2-rc.1");
  try {
    withGoHost("1", () => {
      assert.equal(goHostEra(modern), "030");
      assert.equal(goHostEra(modern), "030");
      assert.equal(goHostEra(legacy), "legacy");
    });
    withGoHost("0", () => {
      assert.equal(goHostEra(modern), "030", "桌面 0.3 也走 030 代际（DESKTOP_030）");
      assert.equal(goHostEra(legacy), "legacy", "桌面 0.2.2 保持 legacy");
    });
  } finally {
    rmFixture(modern);
    rmFixture(legacy);
  }
});

test("0.3 手机上已由新宿主覆盖的 rewind 旧补丁按已完成结算", async () => {
  const modern = fixture("0.3.0-rc.2");
  const legacy = fixture("0.2.2-rc.1");
  try {
    await withGoHostAsync("1", async () => {
      const modernStatus = await patchStatus(modern);
      for (const id of RETIRED_030_IDS) assert.equal(modernStatus[id], "applied", `#${id} 在 0.3 上应结算`);
      const legacyStatus = await patchStatus(legacy);
      for (const id of RETIRED_030_IDS) assert.notEqual(legacyStatus[id], "applied", `#${id} 在 0.2 上不应被结算`);
    });
  } finally {
    rmFixture(modern);
    rmFixture(legacy);
  }
});

test("旧适配表保持不变（0.2 变体仍在 GO_HOST_VARIANTS 原处）", () => {
  assert.ok(GO_HOST_VARIANTS[62].variants[0].pattern.includes("approval === void 0"));
  assert.ok(!GO_HOST_030[14].variants[0].replace.includes("displayReason: {"));
});

test("DESKTOP_030：桌面 0.3 的变体、目标重映射与结算项齐全", () => {
  assert.deepEqual(DESKTOP_030[32].goFiles, ["harness-dev-context"]);
  assert.deepEqual(DESKTOP_030[53].goFiles, ["harness-dev-context"]);
  assert.ok(DESKTOP_030[53].replaceBase);
  assert.deepEqual(DESKTOP_030[54].goFiles, ["deliverable-file-references"]);
  assert.deepEqual(DESKTOP_030[60].goFiles, ["tool-registry-ptc", "tool-registry-ptc-types"]);
  assert.deepEqual(DESKTOP_030[62].goFiles, ["dsh-tools-shared"]);
  assert.equal(DESKTOP_030[17].variants.length, 1);
  assert.equal(DESKTOP_030[74].variants.length, 1);
  assert.ok(DESKTOP_030[80].softSettle);
  assert.ok(DESKTOP_030[88].softSettle);
  for (const id of RETIRED_030_IDS) assert.equal(DESKTOP_030[id].retiredOn030, true);
});

test("DESKTOP_030：桌面 0.3 变体自样本替换后判 applied，且不套用到手机/桌面 0.2", () => {
  const progress = fixture("0.3.0-rc.2");
  const legacy = fixture("0.2.2-rc.1");
  try {
    withGoHost("0", () => {
      assert.equal(goHostEra(progress), "030");
      targetFiles(progress); // 锁定当前 aiBase，与运行时一致
      for (const id of [13, 14, 17, 18, 35, 40, 55, 62, 72, 74, 87]) {
        const patch = ALL_PATCHES.find((p) => p.id === id);
        const entry = DESKTOP_030[id];
        // #17 的 markers 要求 writeIntent / editIntent 两处标记都在；样本补上 write 那行
        const prefix = id === 17 ? "\t// [dsh-purge] observation bypass: writes are unconditional.\n" : "";
        const sample = prefix + entry.variants.map((v) => v.pattern).join("\n");
        const out = applyReplacementsToText(sample, patch, "desk.js");
        assert.equal(out.changed, true, `桌面 0.3 #${id} 变体没匹配上自己的原文`);
        assert.equal(diagnosePatchText(out.text, patch, "desk.js").outcome, "applied", `桌面 0.3 #${id} 替换后不算已生效`);
      }
      // 桌面 0.2.2 不启用 0.3 桌面变体
      assert.equal(goHostEra(legacy), "legacy");
      targetFiles(legacy);
      const patch = ALL_PATCHES.find((p) => p.id === 74);
      const sample = DESKTOP_030[74].variants[0].pattern;
      const out = applyReplacementsToText(sample, patch, "desk.js");
      assert.equal(out.changed, false, "桌面 0.2 不应套用 0.3 桌面变体");
    });
  } finally {
    rmFixture(progress);
    rmFixture(legacy);
  }
});

test("桌面 0.3 的 retired 补丁在 patchStatus 里按已完成结算，桌面 0.2 不结算", async () => {
  const modern = fixture("0.3.0-rc.2");
  const legacy = fixture("0.2.2-rc.1");
  try {
    await withGoHostAsync("0", async () => {
      const modernStatus = await patchStatus(modern);
      for (const id of RETIRED_030_IDS) assert.equal(modernStatus[id], "applied", `桌面 0.3 #${id} 应结算`);
      const legacyStatus = await patchStatus(legacy);
      for (const id of RETIRED_030_IDS) assert.notEqual(legacyStatus[id], "applied", `桌面 0.2 #${id} 不应结算`);
    });
  } finally {
    rmFixture(modern);
    rmFixture(legacy);
  }
});
