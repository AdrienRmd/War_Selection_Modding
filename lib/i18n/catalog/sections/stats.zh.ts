/** Section `stats.*` — 中文（/stats 页面，11/12/2026）。 */
import type { statsEn } from "./stats.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const statsZh: Shape<typeof statsEn> = {
  meta: {
    title: "War Selection 数据统计 — 每局平均 | WS ATLAS",
    description:
      "War Selection 玩家每局平均做了什么：训练部队、建筑、科技、击杀、资源与对局时长，按月统计，数据来自已公开回放。",
  },
  eyebrow: "档案 · 数据统计",
  title: "数据统计",
  lead: "玩家在一局中平均做了什么：部队、建筑、科技、击杀与资源 —— 按每名玩家每局计算，按月统计，数据来自已公开回放。",
  filters: "统计筛选",
  season: "月份",
  mode: "模式",
  modes: {
    all: "全部对局",
    big: "大型对局",
    solo: "单人",
  },
  summary: {
    label: "本月样本",
    participations: "参与人次",
    matches: "对局",
    players: "玩家",
  },
  perPlayerGame: "每名玩家每局",
  perGame: "每局",
  leftGameUnit: "的玩家在对局结束前退出",
  leftGameOneIn: "≈ 每 {n} 名玩家中 1 名提前退出",
  related: "赛期统计 —— 流行模式与高产单位",
  groups: {
    army: "军队",
    armyHint: "训练部队、摧毁目标、淘汰玩家与提前退场。",
    economy: "经济",
    economyHint: "建筑、科技与采集的资源。",
    match: "对局",
    matchHint: "一局的平均时长。",
  },
  metrics: {
    unitsBuilt: "训练部队",
    buildingsBuilt: "建造建筑",
    researches: "科技研究",
    enemyUnitsKilled: "战斗中摧毁敌方部队",
    buildingsDestroyed: "摧毁敌方建筑",
    kills: "击杀 — 游戏自身计数",
    eliminations: "淘汰玩家（战斗）",
    leftGame: "提前退场",
    resFood: "采集食物",
    resWood: "采集木材",
    resIron: "采集铁矿",
    duration: "对局时长",
  },
  coverage: {
    participations: "{total} 人次中已统计 {n}（{pct}）",
    matches: "{total} 局中已统计 {n}（{pct}）",
    meter: "覆盖率 {pct}",
    compact: "覆盖率 {pct}",
  },
  state: {
    none: "本月未统计",
    few: "已统计对局过少（{n}）",
  },
  duration: {
    minutes: "{m} 分钟",
    hours: "{h} 小时 {m} 分",
  },
  empty: {
    title: "本月暂无公开对局",
    body: "请在上方选择其他月份，或上传回放来补充统计。",
  },
  unavailable: {
    title: "统计暂时不可用",
    body: "无法读取回放数据库，请几分钟后重试。",
  },
  method: {
    title: "平均值如何计算",
    body: "每个参与人次（一名玩家在一局中）计一次：平均值只计算回放实际记录了该数值的对局（旧回放并未记录所有计数，这些对局被排除，而不是按 0 计算）。覆盖率表示已统计对局的比例。时长按每局平均。至少需要 {min} 局已统计对局才显示平均值。",
    ladder: "本月排行",
    communities:
      "各时代单位与阵营：每个时代按局累加该时代产量最高的 3 种单位（不含建筑）——这是下限而非全部产量，因为回放每个时代只保留前 3 种单位。石器时代：尚无国家，全体玩家合并统计。青铜时代：玩家在青铜时代选择的国家（欧洲或亚洲）。铁器与工业时代：玩家的最终国家——这是近似（进入工业时代的玩家，其铁器时代单位归入其工业国家）。已统计但未生产该时代单位的对局按 0 计算；没有分时代单位数据的回放被排除。",
  },
  communities: {
    title: "各时代单位与阵营",
    hint: "每个时代谁生产最多：按阵营统计的每局平均生产单位数（该时代产量最高的 3 种单位，不含建筑）。",
    allPlayers: "全体玩家",
    value: "≈ {n}",
    games: "{n} 局",
    leader: "{name} 生产最多：每局 ≈ {n} 个单位",
    rankLabel: "按生产单位数排列的阵营 — {age}",
    more: "显示其余 {n} 个阵营",
    unavailable: "分时代单位数据暂时不可用。",
    basis: {
      none: "尚无国家 — 全体玩家",
      bronze: "按青铜时代国家",
      last: "按最终国家（近似）",
    },
    ages: {
      stone: "石器时代",
      bronze: "青铜时代",
      iron: "铁器时代",
      industrial1: "工业 I",
      industrial2: "工业 II",
    },
  },
};
