/** Section `announcements.*` — 中文（站点公告，0029）。 */
import type { announcementsEn } from "./announcements.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const announcementsZh: Shape<typeof announcementsEn> = {
  home: {
    eyebrow: "WS ATLAS · 公告",
    regionLabel: "站点公告",
    postedOn: "发布于 {date}",
    analyzeCta: "分析回放",
    analyzeHint: "有回放代码？完整分析器在回放页面。",
  },
  levels: {
    info: "通知",
    important: "重要",
  },
  admin: {
    listLabel: "公告",
    intro: "已发布的公告会替换首页的回放区块（重要优先，其次最新，最多 3 条）。没有已发布公告时，照常显示回放区块。",
    newTitle: "新建公告",
    editTitle: "编辑公告",
    titleLabel: "标题",
    titlePlaceholder: "例如：第 4 赛季开启",
    bodyLabel: "正文",
    bodyPlaceholder: "纯文本——保留换行，HTML 按原样显示。",
    levelLabel: "级别",
    publishNow: "发布到首页",
    create: "创建",
    save: "保存",
    cancel: "取消",
    edit: "编辑",
    publish: "发布",
    unpublish: "撤回",
    delete: "删除",
    confirmDelete: "确认删除",
    statusDraft: "草稿",
    statusPublished: "已发布",
    created: "公告已创建。",
    saved: "公告已保存。",
    deleted: "公告已删除。",
    loading: "正在加载公告…",
    error: "操作失败，请重试。",
    refresh: "刷新",
    updatedOn: "更新于 {date}",
    publishedCount: "已发布 {n} 条",
  },
};
