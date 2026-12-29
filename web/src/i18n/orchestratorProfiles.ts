import type { ResolvedLocale } from "./types";

export interface LocalizedOrchestratorMeta {
  name: Record<ResolvedLocale, string>;
  description: Record<ResolvedLocale, string>;
}

/**
 * Built-in orchestration profile localization table matching `registry/orchestrator_profiles.json`.
 * Custom user-renamed names or edited descriptions are always preserved verbatim.
 */
export const BUILTIN_ORCHESTRATOR_I18N: Record<string, LocalizedOrchestratorMeta> = {
  single: {
    name: {
      "zh-CN": "单引擎直连",
      "en-US": "Single Engine",
    },
    description: {
      "zh-CN": "直接使用当前选中的 ACP 引擎，不触发跨引擎自动委派。",
      "en-US":
        "Use the currently selected ACP engine directly without automatic cross-ACP delegation.",
    },
  },
  lead_worker_agy_dsh: {
    name: {
      "zh-CN": "主从委派（AGY 规划 + DSH 执行）",
      "en-US": "Lead-Worker (AGY Plan + DSH Execute)",
    },
    description: {
      "zh-CN": "主控 ACP 负责规划、架构与终审；执行 ACP 负责并行检索、局部改写与文档整理。",
      "en-US":
        "Lead ACP handles planning, architecture, and final review; worker ACP handles parallel search, localized edits, and docs.",
    },
  },
  builder_reviewer: {
    name: {
      "zh-CN": "写审分离（编码 + 只读审阅）",
      "en-US": "Builder / Reviewer (Code + Read-Only Review)",
    },
    description: {
      "zh-CN": "代码修改后自动调用独立的只读 ACP 审阅者排查边界条件与回归风险。",
      "en-US":
        "After code edits, invoke an independent read-only ACP reviewer to check edge cases and regression risks.",
    },
  },
  role_router_multi: {
    name: {
      "zh-CN": "多角色路由（AGY / DSH / OpenCode）",
      "en-US": "Multi-Role Router (AGY / DSH / OpenCode)",
    },
    description: {
      "zh-CN": "按规划、编码、调研、审阅角色自动路由至不同本地 ACP 引擎（AGY / DSH / OpenCode）。",
      "en-US":
        "Route planning, coding, research, and review across local ACP engines (AGY / DSH / OpenCode).",
    },
  },
  heterogeneous_swarm_agy_dsh: {
    name: {
      "zh-CN": "异构蜂群（留言板协作 + 独立验证）",
      "en-US": "Heterogeneous Swarm (Board + Verifier)",
    },
    description: {
      "zh-CN":
        "跨引擎异构蜂群留言板：主控在独立 Worktree 拉起前后端施工与只读验证成员，成员休眠零消耗、@提及即唤醒。",
      "en-US":
        "Heterogeneous multi-ACP Swarm Board: coordinator spawns backend/frontend writers in isolated worktrees plus a read-only verifier; members sleep at zero token cost and wake on @mention.",
    },
  },
};

export function shortOrchestratorName(name: string): string {
  const clean = name.replace(/[（(][^）)]*[）)]/g, "").trim();
  return clean || name;
}

/**
 * Returns localized `{ name, shortName, description }` for an orchestration profile.
 * Preserves custom user-edited names/descriptions untouched.
 */
export function localizeOrchestratorProfile(
  profile: { id: string; name: string; description?: string },
  locale: ResolvedLocale
): { name: string; shortName: string; description: string } {
  const meta = BUILTIN_ORCHESTRATOR_I18N[profile.id];
  const rawName = (profile.name || "").trim();
  const rawDesc = (profile.description || "").trim();

  let name = rawName || profile.id;
  let description = rawDesc;

  if (meta) {
    const isDefaultName =
      !rawName || rawName === meta.name["zh-CN"] || rawName === meta.name["en-US"];
    if (isDefaultName) {
      name = meta.name[locale];
    }
    const isDefaultDesc =
      !rawDesc ||
      rawDesc === meta.description["zh-CN"] ||
      rawDesc === meta.description["en-US"];
    if (isDefaultDesc) {
      description = meta.description[locale];
    }
  }

  return {
    name,
    shortName: shortOrchestratorName(name),
    description,
  };
}
