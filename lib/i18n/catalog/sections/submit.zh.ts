/** Section `submit.*` — 中文 — 投稿分步向导（15/12/2026）：进度、按钮、步骤
 *  标签与提交前核对（/submit 地图与 /submit/mod Mod）。 */
import type { submitEn } from "./submit.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const submitZh: Shape<typeof submitEn> = {
  progress: "投稿进度",
  stepOf: "第 {n} 步，共 {total} 步",
  back: "上一步",
  next: "下一步",
  mapSteps: {
    name: "命名与署名",
    setup: "对局设置",
    brief: "玩法说明",
    share: "分享与文件",
    confirm: "确认与提交",
  },
  modSteps: {
    name: "命名与署名",
    profile: "类型与状态",
    brief: "介绍说明",
    share: "分享码与文件",
    confirm: "确认与提交",
  },
  mapHeadings: {
    setup: "对局设置",
    setupIntro: "最大玩家数与地图类型，玩家看到的就是这些。",
    brief: "说明与所需 Mod",
    briefIntro: "玩家加载你的地图之前需要知道的一切。",
    confirm: "核对与授权",
    confirmIntro: "核对填写内容，确认分享条款后提交审核。",
  },
  modHeadings: {
    setup: "Mod 类型与使用状态",
    setupIntro: "你的 Mod 如何归类，以及当前可用程度。",
    brief: "简短介绍与详细说明",
    briefIntro: "用自己的话说明这个 Mod 做什么。",
    share: "分享码、来源与文件",
    shareIntro: "至少需要一个有效的 mod-… 分享码；文件与来源链接选填。",
    confirm: "核对与授权",
    confirmIntro: "核对填写内容，确认分享条款后提交审核。",
  },
  recap: {
    title: "最终核对",
    intro: "以下内容将提交给管理员审核。",
    hint: "点击上方步骤按钮可返回修改。",
    name: "地图名称",
    nameMod: "Mod 名称",
    author: "作者 / 团队名",
    players: "最大玩家数",
    category: "地图类型",
    kind: "Mod 类型",
    usage: "使用状态",
    summary: "一句话介绍",
    description: "详细说明",
    mods: "所需 Mod",
    mapCode: "游戏内分享码",
    modCode: "Mod 分享码",
    file: "地图 ZIP 包",
    modFile: "Mod 文件",
    cover: "封面图片",
    source: "来源链接",
    license: "授权 / 许可证",
    empty: "（未填写）",
    chars: "{n} 字",
    codes: "{n} 个分享码",
  },
};
