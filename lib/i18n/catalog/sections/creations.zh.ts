/** Section `creations.*` — 中文（作者页「我的创作」，0024）。 */
import type { creationsEn } from "./creations.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const creationsZh: Shape<typeof creationsEn> = {
  privateBanner: {
    map: "私密地图：仅你和管理员可以查看此页面。可在「我的创作」中重新公开。",
    mod: "私密 Mod：仅你和管理员可以查看此页面。可在「我的创作」中重新公开。",
  },
  hub: {
    private: "私密",
  },
  board: {
    filtersLabel: "按状态筛选",
    all: "全部",
    refresh: "刷新",
    submitMap: "提交地图",
    submitMod: "提交 Mod",
    loading: "正在加载你的创作…",
    listLabelMap: "我的地图",
    listLabelMod: "我的 Mod",
    loadError: "无法加载你的创作，请重试。",
    emptyMapTitle: "还没有地图",
    emptyMapText: "提交你的第一张地图：发布前需经过审核。",
    emptyModTitle: "还没有 Mod",
    emptyModText: "提交你的第一个 Mod：发布前需经过审核。",
    emptyFiltered: "此筛选下没有内容。",
    scopeNote: "这里只列出你自己的创作。",
  },
  status: {
    pending: "待审核",
    approved: "已发布",
    rejected: "需修改",
    withdrawn: "已撤回",
  },
  visibility: {
    public: "公开",
    private: "私密",
  },
  card: {
    submitted: "提交于 {date}",
    revision: "第 {n} 版",
    playersShort: "{n} 人",
    feedback: "审核意见",
    curated: "收录资料",
    hint: {
      pending: "等待管理员审核，通过前不会公开。",
      rejected: "需要修改：编辑后将重新送审。",
      withdrawn: "已撤回：不再展示和下载，文件与审核记录保留。",
      private: "私密：仅你和管理员可见。",
      public: "公开：在站内展示，所有人可下载。",
    },
    editNote: "任何修改都会重新送审，再次通过前不会公开。",
  },
  actions: {
    edit: "编辑",
    view: "查看页面",
    download: "下载",
    makePrivate: "设为私密",
    makePublic: "设为公开",
    withdraw: "撤回",
    cancel: "取消",
    busy: "正在保存…",
  },
  confirm: {
    privateTitle: "将「{title}」设为私密？",
    privateText: "它将立即从公开列表、页面和下载中消失。你仍可访问，并可随时重新公开。",
    privateConfirm: "设为私密",
    publicTitle: "将「{title}」设为公开？",
    publicText: "已审核通过的版本将立即重新对所有人可见。",
    publicConfirm: "设为公开",
    withdrawTitle: "撤回「{title}」？",
    withdrawText: "它将停止展示和下载，文件与审核记录保留；如需恢复，请编辑后重新送审。",
    withdrawConfirm: "确认撤回",
  },
  done: {
    private: "「{title}」已设为私密。",
    public: "「{title}」已重新公开。",
    withdrawn: "「{title}」已撤回。",
  },
  errors: {
    not_published: "仅已发布的创作可以切换公开或私密。",
    curated: "收录资料为站内内容，无法在此切换。",
    forbidden: "只有作者或管理员可以执行此操作。",
    not_found: "该创作不存在或已撤回。",
    conflict: "内容已在别处更新，列表已刷新，请重试。",
    signIn: "登录已过期，请重新登录。",
    rateLimited: "操作过于频繁，请稍后再试。",
    generic: "操作未完成，请重试。",
  },
};
