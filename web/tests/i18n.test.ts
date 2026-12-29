import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { enUS } from "../src/i18n/en-US.ts";
import { zhCN, type I18nKey } from "../src/i18n/zh-CN.ts";
import { resolveLocale } from "../src/i18n/types.ts";
import {
  BUILTIN_ORCHESTRATOR_I18N,
  localizeOrchestratorProfile,
} from "../src/i18n/orchestratorProfiles.ts";
import { getHolidayThemeOptions } from "../src/utils/holidayCalendar.ts";

const CJK_RE = /[\u4e00-\u9fff]/;

describe("i18n dictionaries and locale resolution", () => {
  it("keeps 100% key parity and non-empty strings between zh-CN and en-US", () => {
    const zhKeys = Object.keys(zhCN).sort() as I18nKey[];
    const enKeys = Object.keys(enUS).sort() as I18nKey[];
    assert.deepEqual(enKeys, zhKeys);
    for (const k of zhKeys) {
      assert.ok(zhCN[k].trim().length > 0, `zhCN missing text for ${k}`);
      assert.ok(enUS[k].trim().length > 0, `enUS missing text for ${k}`);
    }
  });

  it("resolves explicit and auto locale choices cleanly", () => {
    assert.equal(resolveLocale("zh-CN"), "zh-CN");
    assert.equal(resolveLocale("zh"), "zh-CN");
    assert.equal(resolveLocale("en-US"), "en-US");
    assert.equal(resolveLocale("en"), "en-US");
    assert.equal(resolveLocale("en-GB"), "en-US");
    const autoRes = resolveLocale("auto");
    assert.ok(autoRes === "zh-CN" || autoRes === "en-US");
  });

  it("localizes all built-in orchestration profiles and preserves custom user edits", () => {
    const ids = Object.keys(BUILTIN_ORCHESTRATOR_I18N);
    assert.equal(ids.length, 5);
    for (const id of ids) {
      const en = localizeOrchestratorProfile({ id, name: "", description: "" }, "en-US");
      assert.equal(CJK_RE.test(en.name), false, `en-US name has CJK for ${id}: ${en.name}`);
      assert.equal(CJK_RE.test(en.description), false, `en-US description has CJK for ${id}`);
      assert.ok(en.shortName.length > 0);

      const zh = localizeOrchestratorProfile(
        { id, name: en.name, description: en.description },
        "zh-CN"
      );
      assert.equal(CJK_RE.test(zh.name), true, `zh-CN name missing CJK for ${id}`);
      assert.equal(CJK_RE.test(zh.description), true, `zh-CN description missing CJK for ${id}`);
    }

    const custom = localizeOrchestratorProfile(
      { id: "single", name: "My Custom Mode", description: "Custom routing note" },
      "zh-CN"
    );
    assert.equal(custom.name, "My Custom Mode");
    assert.equal(custom.description, "Custom routing note");
  });

  it("returns localized holiday preview options without CJK in en-US", () => {
    const enOpts = getHolidayThemeOptions("en-US");
    const zhOpts = getHolidayThemeOptions("zh-CN");
    assert.equal(enOpts.length, 6);
    assert.equal(zhOpts.length, 6);
    for (const opt of enOpts) {
      assert.equal(CJK_RE.test(opt.label), false, `en-US holiday option has CJK: ${opt.label}`);
    }
    assert.equal(zhOpts[0].label, "自动");
    assert.equal(enOpts[0].label, "Auto");
  });
});
