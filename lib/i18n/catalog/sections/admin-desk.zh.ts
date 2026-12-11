/** Section `admin.desk.*` — 中文 (refonte /admin, 09/12/2026). */
import type { adminDeskEn } from "./admin-desk.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const adminDeskZh: Shape<typeof adminDeskEn> = {
  eyebrow: "审核台",
  title: "战场检阅台",
  intro: "每一次发布，都需要真实检查。身份和权限在服务器端验证。",
  ingestLink: "采集监控",
  backToDesk: "审核台",
  denied: "此账号没有审核权限。",
  pendingLegend: "脉冲标记 = 等待审核",
  tabs: {
    creators: "创作者",
    feedback: "访客反馈",
    announcements: "公告",
  },
  sections: {
    maps: { title: "地图投稿", hint: "玩家提交地图的检查清单、审核意见与发布。" },
    captures: { title: "游戏内截图", hint: "附在地图页面的截图，待审核优先。" },
    curation: { title: "精选管理", hint: "精选地图、创作者横幅与收藏地图档案。" },
    mods: { title: "Mod 投稿", hint: "待审核的社区投稿；收录资料仍可编辑。" },
    replays: { title: "回放投稿", hint: "从回放分析页提交的代码。" },
    creators: { title: "创作者申请", hint: "人工核对身份、社交链接与所关联的作品。" },
    feedback: { title: "访客反馈", hint: "来自全站的改进建议与提问（含截图）；回复会发布到跟踪页面。" },
    announcements: { title: "站点公告", hint: "在此撰写，在首页替换回放区块显示（无已发布公告时显示回放区块）。" },
  },
  thumb: {
    noCover: "无封面",
    noPhoto: "无照片",
    open: "查看原图",
  },
  empty: {
    captures: "队列已清空——暂无截图待处理。",
    creators: "队列已清空——没有待审的创作者申请。",
    replays: "队列已清空——暂无回放投稿。",
    feedback: "队列已清空——暂无访客反馈。",
    announcements: "暂无公告——首页显示回放区块。",
  },
  pending: "{n} 待审核",
};
