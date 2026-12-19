import type { Locale } from "./i18n";

export type LegalDocKey = "legal" | "privacy" | "terms";

export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

export interface LegalDoc {
  title: string;
  updated: string;
  intro?: string;
  sections: LegalSection[];
}

export const legalDocs: Record<LegalDocKey, Record<Locale, LegalDoc>> = {
  legal: {
    zh: {
      title: "法律声明",
      updated: "2026-12-16",
      intro: "本页面说明 WS ATLAS 的编辑者、托管方以及网站内容的权属与致谢规则。",
      sections: [
        {
          heading: "编辑者",
          paragraphs: [
            "WS ATLAS 是由 WS ATLAS 团队以非职业身份编辑的非商业社区项目，通过域名 stats.warselection.fr 向公众提供。依照法国 2004 年 6 月 21 日《数字经济信任法》（LCEN，第 2004-575 号法律），以非职业身份编辑网站的自然人可选择匿名；编辑者的身份信息已提供给下述托管方。",
            "任何与网站相关的问题、请求或申诉，均可通过本站的联系表单（stats.warselection.fr/feedback）提交。消息不公开，提交后会获得一个参考编号，可凭此查看处理进度与答复。",
          ],
        },
        {
          heading: "发布负责人",
          paragraphs: ["发布负责人为 WS ATLAS 团队，负责站内发布内容的编辑管理，可通过上述联系表单联系。"],
        },
        {
          heading: "托管",
          paragraphs: [
            "本网站由 OVHcloud SAS 托管，地址：2 rue Kellermann, 59100 Roubaix, France。",
          ],
        },
        {
          heading: "项目性质",
          paragraphs: [
            "WS ATLAS 是 War Selection 玩家社区制作的非官方粉丝项目。War Selection 是 Glyph Worlds 旗下的游戏；本站与 Glyph Worlds 不存在任何隶属、合作或支持关系，也不代表其官方立场。",
          ],
        },
        {
          heading: "知识产权",
          paragraphs: [
            "War Selection 的名称、标志、美术、数据与游戏内内容均为其所有者（Glyph Worlds）的财产。本站引用这些内容仅出于玩家社区的信息与交流目的，属非官方性质。",
            "社区内容（地图、Mod、说明与测试记录）归其作者所有；档案页面标注来源并署名作者。",
            "档案中的部分插图由 AI 生成（相关页面以 artwork-notes 标注），仅作版面配图使用。",
            "网站的设计、文字与源代码归 WS ATLAS 团队所有；源代码不公开发布。",
          ],
        },
        {
          heading: "创作者权利",
          paragraphs: [
            "地图收藏与 Mod 档案来自公开的社区记录（原帖、整理后的 Google 文档与 Discord 频道），每条档案标注来源与作者。",
            "如果你是某张地图或某个 Mod 的作者，认为档案有误或希望下架，请通过本站联系表单（stats.warselection.fr/feedback）告知，或在对应档案页使用「报告 / 申请更正或下架」链接。",
            "更正与下架请求会在收到后 7 天内处理；如你同意，可以保留条目并修正署名与描述。",
            "本站不靠这些内容营利：没有广告、没有付费下载，也不虚构数据。",
          ],
        },
        {
          heading: "致谢",
          paragraphs: [
            "斯大林格勒档案与社区收藏中的地图由其作者提供，图片与说明在作者授权下使用；收藏条目逐条标注作者与来源。",
            "Mod 资料库引用的 GitHub 项目均为独立作品，遵循其各自的许可协议；本站仅作介绍与链接。",
            "回放分析功能基于 IbubussI 的开源项目 wsunitstats-static（GitHub）移植实现；回放结果页与玩家档案的视觉设计（design-system 与界面图标包）来自 malticNL 的 WS Replay Stats，仅作社区非营利展示；相关名称与素材归其作者所有。",
          ],
        },
      ],
    },
    en: {
      title: "Legal notice",
      updated: "2026-12-16",
      intro:
        "This page identifies the publisher of WS ATLAS, its host, and the ownership and credit rules that apply to the site's content.",
      sections: [
        {
          heading: "Publisher",
          paragraphs: [
            "WS ATLAS is a non-commercial community project published on a non-professional basis by the WS ATLAS team, and served to the public through the domain stats.warselection.fr. Under the French law on confidence in the digital economy (LCEN, law no. 2004-575 of 21 June 2004), individuals publishing a website on a non-professional basis may remain anonymous; the publisher's identification details have been provided to the host named below.",
            "Any question, request or complaint about the website can be sent through the site's contact form (stats.warselection.fr/feedback). Messages are private; each one gets a reference number to follow its handling and read the reply.",
          ],
        },
        {
          heading: "Publication director",
          paragraphs: [
            "The publication director is the WS ATLAS team, in charge of the editorial management of the content published on the site, reachable through the contact form above.",
          ],
        },
        {
          heading: "Hosting",
          paragraphs: [
            "This website is hosted by OVHcloud SAS, 2 rue Kellermann, 59100 Roubaix, France.",
          ],
        },
        {
          heading: "Project nature",
          paragraphs: [
            "WS ATLAS is an unofficial fan project made by the War Selection player community. War Selection is a game by Glyph Worlds; this site has no affiliation, partnership or endorsement from Glyph Worlds and does not represent its official position.",
          ],
        },
        {
          heading: "Intellectual property",
          paragraphs: [
            "The name, logos, artwork, data and in-game content of War Selection remain the property of their owner (Glyph Worlds). Their use on this site serves only community information and exchange purposes, on an unofficial basis.",
            "Community content (maps, mods, descriptions and test reports) belongs to its authors; archive pages mention the source and credit the authors.",
            "Some illustrations in the archive are AI-generated (flagged by the artwork-notes on the relevant pages) and are used for editorial purposes only.",
            "The design, texts and source code of the website belong to the WS ATLAS team; the source code is not publicly released.",
          ],
        },
        {
          heading: "Creators' rights",
          paragraphs: [
            "The map collection and mod library come from public community records (original posts, a curated Google document and a Discord channel); every entry credits its source and author.",
            "If you authored a map or mod and believe an entry is inaccurate, or you want it removed, tell us through the site's contact form (stats.warselection.fr/feedback) or use the “Report / request a correction or removal” link on the archive page.",
            "Correction and takedown requests are processed within 7 days; with your agreement the entry can stay with corrected credit and description.",
            "This site does not monetize this content: no ads, no paid downloads, no fabricated figures.",
          ],
        },
        {
          heading: "Credits",
          paragraphs: [
            "Maps in the Stalingrad archive and the community collection are provided by their authors, with images and descriptions used under their authorization; each collection entry credits its author and source.",
            "GitHub projects referenced in the mod library are independent works governed by their own licenses; the site only presents and links them.",
            "The replay analyzer is a port of IbubussI's open-source project wsunitstats-static (GitHub). The replay result page and player profiles reuse the visual design (design-system and interface icon pack) of malticNL's WS Replay Stats for non-commercial community display; those names and assets belong to their authors.",
          ],
        },
      ],
    },
    fr: {
      title: "Mentions légales",
      updated: "2026-12-16",
      intro:
        "Cette page présente l'éditeur de WS ATLAS, son hébergeur, ainsi que les règles de propriété et de crédits applicables aux contenus du site.",
      sections: [
        {
          heading: "Éditeur",
          paragraphs: [
            "WS ATLAS est un projet communautaire non commercial édité à titre non professionnel par l'équipe WS ATLAS, et proposé au public via le domaine stats.warselection.fr. Conformément à la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique (LCEN), les personnes éditant un site à titre non professionnel peuvent conserver l'anonymat ; les éléments d'identification de l'éditeur ont été communiqués à l'hébergeur mentionné ci-dessous.",
            "Toute question, demande ou réclamation relative au site peut être adressée via le formulaire de contact du site (stats.warselection.fr/feedback). Les messages ne sont pas publics ; chacun reçoit une référence permettant d'en suivre le traitement et de lire la réponse.",
          ],
        },
        {
          heading: "Directeur de la publication",
          paragraphs: [
            "La direction de la publication est assurée par l'équipe WS ATLAS, responsable de la gestion éditoriale des contenus publiés et joignable via le formulaire de contact ci-dessus.",
          ],
        },
        {
          heading: "Hébergement",
          paragraphs: [
            "Ce site est hébergé par OVHcloud SAS, 2 rue Kellermann, 59100 Roubaix, France.",
          ],
        },
        {
          heading: "Nature du projet",
          paragraphs: [
            "WS ATLAS est un projet de fans non officiel réalisé par la communauté de joueurs de War Selection. War Selection est un jeu édité par Glyph Worlds ; ce site n'entretient aucune affiliation, coopération ni aucun soutien avec Glyph Worlds et ne représente pas sa position officielle.",
          ],
        },
        {
          heading: "Propriété intellectuelle",
          paragraphs: [
            "Le nom, les logos, les visuels, les données et le contenu du jeu War Selection demeurent la propriété de leur titulaire (Glyph Worlds). Leur présence sur ce site répond uniquement à des finalités d'information et d'échange au sein de la communauté des joueurs, à titre non officiel.",
            "Les contenus communautaires (cartes, mods, descriptions et comptes rendus de tests) appartiennent à leurs auteurs ; les pages d'archive mentionnent la source et créditent les auteurs.",
            "Une partie des illustrations de l'archive est générée par IA (signalée par les mentions artwork-notes sur les pages concernées) ; elles servent uniquement d'habillage éditorial.",
            "La conception, les textes et le code source du site appartiennent à l'équipe WS ATLAS ; le code source n'est pas publié.",
          ],
        },
        {
          heading: "Droits des créateurs",
          paragraphs: [
            "La collection de cartes et la bibliothèque de mods proviennent de relevés communautaires publics (posts d'origine, document Google structuré et canal Discord) ; chaque fiche crédite sa source et son auteur.",
            "Si vous êtes l'auteur d'une carte ou d'un mod et qu'une fiche est inexacte ou que vous souhaitez son retrait, écrivez-nous via le formulaire de contact du site (stats.warselection.fr/feedback) ou utilisez le lien « Signaler / demander une correction ou un retrait » sur la fiche.",
            "Les demandes de correction et de retrait sont traitées sous 7 jours ; avec votre accord, la fiche peut être conservée avec un crédit et une description corrigés.",
            "Ce site ne monétise pas ces contenus : ni publicité, ni téléchargement payant, ni chiffres fabriqués.",
          ],
        },
        {
          heading: "Crédits",
          paragraphs: [
            "Les cartes de l'archive Stalingrad et de la collection communautaire sont fournies par leurs auteurs, avec leurs images et descriptions utilisées selon leur autorisation ; chaque entrée de la collection mentionne son auteur et sa source.",
            "Les projets GitHub référencés dans la bibliothèque de mods sont des œuvres indépendantes, régies par leurs propres licences ; le site se limite à les présenter et à y renvoyer.",
            "L'analyseur de replay est un portage du projet open source wsunitstats-static d'IbubussI (GitHub). La page de résultat de replay et les profils joueurs réutilisent le design visuel (design-system et pack d'icônes d'interface) de WS Replay Stats de malticNL, à titre communautaire non lucratif ; ces noms et ces éléments appartiennent à leurs auteurs respectifs.",
          ],
        },
      ],
    },
    ru: {
      title: "Правовая информация",
      updated: "2026-12-16",
      intro: "На этой странице указаны издатель WS ATLAS, его хостинг-провайдер, а также правила в отношении прав собственности и указания авторства, применимые к материалам сайта.",
      sections: [
        {
          heading: "Издатель",
          paragraphs: [
            "WS ATLAS — некоммерческий общественный проект, издаваемый на непрофессиональной основе командой WS ATLAS и доступный публике по домену stats.warselection.fr. В соответствии с Законом № 2004-575 от 21 июня 2004 года о доверии к цифровой экономике (LCEN) лица, издающие сайт на непрофессиональной основе, вправе сохранять анонимность; идентификационные данные издателя переданы указанному ниже хостинг-провайдеру.",
            "Любые вопросы, запросы или жалобы, касающиеся сайта, можно направить через форму обратной связи сайта (stats.warselection.fr/feedback). Сообщения не публикуются; каждому присваивается номер, позволяющий отслеживать его рассмотрение и прочитать ответ.",
          ],
        },
        {
          heading: "Директор по публикациям",
          paragraphs: [
            "Функции директора по публикациям выполняет команда WS ATLAS, отвечающая за редакционное управление публикуемыми материалами; связаться с ней можно через указанную выше форму обратной связи.",
          ],
        },
        {
          heading: "Хостинг",
          paragraphs: [
            "Хостинг сайта обеспечивает OVHcloud SAS, 2 rue Kellermann, 59100 Roubaix, France.",
          ],
        },
        {
          heading: "Характер проекта",
          paragraphs: [
            "WS ATLAS — неофициальный фанатский проект, созданный сообществом игроков War Selection. War Selection — игра, издаваемая Glyph Worlds; сайт не связан с Glyph Worlds, не сотрудничает с ней и не пользуется её поддержкой, а также не выражает её официальную позицию.",
          ],
        },
        {
          heading: "Интеллектуальная собственность",
          paragraphs: [
            "Название, логотипы, изображения, данные и содержимое игры War Selection остаются собственностью их правообладателя (Glyph Worlds). Они размещены на сайте исключительно в информационных целях и для обмена в сообществе игроков, на неофициальной основе.",
            "Материалы сообщества (карты, моды, описания и отчёты о тестах) принадлежат их авторам; на страницах архива указываются источник и авторство.",
            "Часть иллюстраций архива создана с помощью ИИ (это отмечено пометками artwork-notes на соответствующих страницах); они служат исключительно редакционным оформлением.",
            "Дизайн, тексты и исходный код сайта принадлежат команде WS ATLAS; исходный код не публикуется.",
          ],
        },
        {
          heading: "Права авторов",
          paragraphs: [
            "Коллекция карт и библиотека модов составлены на основе общедоступных материалов сообщества (исходные публикации, структурированный документ Google и канал Discord); в каждой карточке указаны источник и автор.",
            "Если вы являетесь автором карты или мода и карточка содержит неточности либо вы хотите её удалить, напишите нам через форму обратной связи сайта (stats.warselection.fr/feedback) или воспользуйтесь ссылкой «Сообщить / запросить исправление или удаление» в карточке.",
            "Запросы на исправление и удаление рассматриваются в течение 7 дней; с вашего согласия карточка может быть сохранена с исправленными указанием авторства и описанием.",
            "Сайт не монетизирует эти материалы: никакой рекламы, платных загрузок или выдуманных цифр.",
          ],
        },
        {
          heading: "Благодарности",
          paragraphs: [
            "Карты архива «Сталинград» и коллекции сообщества предоставлены их авторами; их изображения и описания используются с их разрешения, а каждая запись коллекции содержит указание автора и источника.",
            "Проекты GitHub, упомянутые в библиотеке модов, являются самостоятельными произведениями и распространяются на условиях собственных лицензий; сайт лишь представляет их и даёт на них ссылки.",
            "Анализатор реплеев является портом проекта с открытым исходным кодом wsunitstats-static автора IbubussI (GitHub). Страница результатов реплея и профили игроков используют визуальный дизайн (дизайн-систему и набор иконок интерфейса) WS Replay Stats автора malticNL на некоммерческой общественной основе; эти названия и элементы принадлежат их соответствующим авторам.",
          ],
        },
      ],
    },
  },
  privacy: {
    zh: {
      title: "隐私政策",
      updated: "2026-12-16",
      intro: "本政策说明 WS ATLAS 收集哪些个人数据、如何使用它们，以及你依据 GDPR 享有的权利。",
      sections: [
        {
          heading: "合规",
          paragraphs: [
            "本站由个人运营者面向社区提供服务，按照《通用数据保护条例》（GDPR）的原则处理个人数据：目的限定、数据最小化、透明与安全。",
          ],
        },
        {
          heading: "收集的数据",
          paragraphs: [
            "账户：本站只通过 Discord 登录（经由 War Selection 联赛站 warselection.fr 的认证服务），不设置也不存储任何密码。账户数据来自 Discord：Discord 账号 ID、用户名、头像，以及 Discord 提供的已验证邮箱（如有，仅用于识别账户与管理员权限，不公开）。你可以在账号页修改公开显示名与头像。",
            "投稿：你提交的地图或 Mod 的内容、文件与元数据会存储在本站，用于审核与发布流程。",
            "投票：你为创作者、地图或 Mod 投票时，本站只记录你的账号内部 ID、投票对象与投票日期，用于统计票数并显示你自己的投票状态。投票人名单从不公开，页面只显示总票数。你可以随时撤回投票；删除账号会同时删除你的全部投票，创作者档案被移除时，针对它的投票也会一并删除。",
            "具体而言，账户记录只包含：内部编号、Discord 账号 ID、Discord 用户名、公开显示名、邮箱（若 Discord 未提供已验证邮箱，则为一个无法收信的技术地址）、联赛认证服务的技术编号、界面语言偏好、创建日期，以及最近一次登录与最近一次活动的日期；头像以图片形式单独存储。登录会话只保存会话令牌的哈希值及其过期时间。为防止滥用，登录尝试计数器会连同 IP 地址一起被临时保存（按 15 分钟窗口计数），并在大约一小时后自动删除。",
            "登录经由 War Selection 联赛的认证服务（与本站部署在同一台服务器上），该服务会保存登录时 Discord 传来的身份信息（ID、用户名、头像链接、邮箱）。本站不使用 Discord 提供的任何其他数据，也不读取你的服务器、好友或消息。",
          ],
        },
        {
          heading: "Cookie",
          paragraphs: [
            "本站只使用必要 cookie：atlas_session（维持登录会话）、atlas_locale（记住界面语言偏好），以及 Discord 登录期间的临时 cookie atlas_oauth（最长 10 分钟，登录完成即删除）。不使用任何追踪器、统计脚本或广告。",
          ],
        },
        {
          heading: "目的",
          paragraphs: [
            "数据仅用于：识别投稿者并管理权限、运行投稿与审核流程、防止滥用（限流），以及维持你选择的语言与登录状态。",
          ],
        },
        {
          heading: "保存期限",
          paragraphs: [
            "账户数据保存至你删除账户或提出删除请求为止；投稿内容保存至你撤回稿件或要求删除为止。法律法规要求的例外情形另行处理。",
          ],
        },
        {
          heading: "安全",
          paragraphs: [
            "本站通过 HTTPS 传输；登录完全委托给 Discord（OAuth 授权码 + PKCE），本站不保存任何密码；登录与投稿接口均设有限流；待审核内容仅作者与管理员可见。",
          ],
        },
        {
          heading: "你的权利",
          paragraphs: [
            "你可以通过本站的联系表单（stats.warselection.fr/feedback）行使访问、更正、删除与数据可携带的权利；消息不公开，凭提交后获得的参考编号可查看答复。我们会尽快答复每一项请求，最迟不超过 GDPR 规定的一个月期限。",
            "数据处理负责人为网站编辑者 WS ATLAS 团队（联系方式：本站联系表单）。你可以随时在账号页自行更正显示名与头像，或删除账号：账户记录、头像、全部会话以及未发布的投稿会被立即删除（已发布的作品继续以原作者名展示）。如需同时删除联赛认证服务中保存的 Discord 身份，请通过联系表单告知。",
            "如认为你的权利未得到尊重，你可以向法国数据保护机构 CNIL（www.cnil.fr）提出申诉。",
          ],
        },
        {
          heading: "法律依据",
          paragraphs: [
            "数据处理基于：你的同意（语言偏好等设置），以及执行服务所必需的处理（账户、投稿、审核与安全）。",
          ],
        },
      ],
    },
    en: {
      title: "Privacy policy",
      updated: "2026-12-16",
      intro:
        "This policy describes the personal data collected by WS ATLAS, how it is used, and the rights you have under the GDPR.",
      sections: [
        {
          heading: "Compliance",
          paragraphs: [
            "This site is run by an individual operator for the community and processes personal data according to the principles of the General Data Protection Regulation (GDPR): purpose limitation, data minimisation, transparency and security.",
          ],
        },
        {
          heading: "Data we collect",
          paragraphs: [
            "Account: sign-in is through Discord only (via the authentication service of the War Selection league site, warselection.fr); no password is set or stored. Account data comes from Discord: your Discord account ID, username, avatar and, if Discord provides one, your verified email address (used only to identify your account and administrator rights, never shown publicly). You can change your public display name and avatar on your account page.",
            "Submissions: the content, files and metadata of the maps or mods you submit are stored on the site for the review and publication workflow.",
            "Votes: when you vote for a creator, map or mod, the site only records your internal account ID, the item voted for and the date, to count votes and show your own vote state. The list of voters is never made public; pages only show totals. You can withdraw a vote at any time; deleting your account deletes all your votes, and votes for a creator profile are deleted when that profile is removed.",
            "In practice, an account record only holds: an internal ID, your Discord account ID, your Discord username, your public display name, an email address (an undeliverable technical address if Discord provides no verified one), the technical ID used by the league's authentication service, your interface language preference, the creation date, and the dates of your last sign-in and last activity; the avatar is stored separately as an image. Sign-in sessions only keep a hash of the session token and its expiry date. To prevent abuse, sign-in attempt counters are kept temporarily together with the IP address (counted over a 15-minute window) and are automatically deleted after about one hour.",
            "Sign-in goes through the authentication service of the War Selection league (hosted on the same server as this site), which keeps the identity Discord sends at sign-in (ID, username, avatar link, email). The site uses no other Discord data and never reads your servers, friends or messages.",
          ],
        },
        {
          heading: "Cookies",
          paragraphs: [
            "The site only uses essential cookies: atlas_session (to keep your sign-in session), atlas_locale (to remember your interface language preference) and, during Discord sign-in only, the temporary atlas_oauth cookie (10 minutes at most, deleted once sign-in completes). No trackers, analytics scripts or advertising are used.",
          ],
        },
        {
          heading: "Purposes",
          paragraphs: [
            "Data is used only to: identify contributors and manage permissions, run the submission and review workflows, prevent abuse (rate limiting), and keep your chosen language and signed-in state.",
          ],
        },
        {
          heading: "Retention",
          paragraphs: [
            "Account data is kept until you delete your account or request erasure; submitted content is kept until you withdraw it or request deletion. Exceptions required by law are handled separately.",
          ],
        },
        {
          heading: "Security",
          paragraphs: [
            "The site is served over HTTPS; sign-in is fully delegated to Discord (OAuth authorization code with PKCE) and the site stores no password; the sign-in and submission endpoints are rate-limited; pending content is visible only to its author and to administrators.",
          ],
        },
        {
          heading: "Your rights",
          paragraphs: [
            "You can exercise your rights of access, rectification, erasure and data portability through the site's contact form (stats.warselection.fr/feedback); messages are private and the reference number you receive lets you read the reply. Every request receives a reply as soon as possible, and at the latest within the one-month period set by the GDPR.",
            "The data controller is the site publisher, the WS ATLAS team (contact: the site's contact form). You can correct your display name and avatar yourself at any time on your account page, or delete your account: the account record, avatar, all sessions and unpublished submissions are erased immediately (published works stay online under their author name). To also erase the Discord identity kept by the league's authentication service, tell us through the contact form.",
            "If you believe your rights have not been respected, you can lodge a complaint with the French data protection authority, the CNIL (www.cnil.fr).",
          ],
        },
        {
          heading: "Legal basis",
          paragraphs: [
            "Processing relies on: your consent (settings such as the language preference) and the necessity of performing the service (account, submissions, moderation and security).",
          ],
        },
      ],
    },
    fr: {
      title: "Confidentialité",
      updated: "2026-12-16",
      intro:
        "Cette politique décrit les données personnelles collectées par WS ATLAS, leur utilisation et les droits dont vous disposez au titre du RGPD.",
      sections: [
        {
          heading: "Conformité",
          paragraphs: [
            "Ce site, exploité par un opérateur individuel au service de la communauté, traite les données personnelles selon les principes du Règlement général sur la protection des données (RGPD) : limitation des finalités, minimisation des données, transparence et sécurité.",
          ],
        },
        {
          heading: "Données collectées",
          paragraphs: [
            "Compte : la connexion se fait uniquement par Discord (via le service d'authentification du site de la ligue War Selection, warselection.fr) ; aucun mot de passe n'est défini ni stocké. Les données du compte proviennent de Discord : identifiant du compte Discord, nom d'utilisateur, avatar et, si Discord la fournit, l'adresse e-mail vérifiée (utilisée uniquement pour identifier le compte et les droits d'administration, jamais affichée publiquement). Le nom d'affichage public et l'avatar sont modifiables depuis la page compte.",
            "Soumissions : les contenus, fichiers et métadonnées des cartes ou mods que vous soumettez sont conservés sur le site pour les étapes de modération et de publication.",
            "Votes : lorsque vous votez pour un créateur, une carte ou un mod, le site enregistre uniquement l'identifiant interne de votre compte, la cible du vote et sa date, afin de compter les votes et d'afficher votre propre état de vote. La liste des votants n'est jamais rendue publique : seuls les totaux sont affichés. Vous pouvez retirer un vote à tout moment ; la suppression du compte efface tous vos votes, et les votes portant sur un profil de créateur sont effacés lorsque ce profil est retiré.",
            "Concrètement, la fiche de compte ne contient que : un identifiant interne, l'identifiant et le nom d'utilisateur Discord, le nom d'affichage public, une adresse e-mail (adresse technique non joignable si Discord n'en fournit pas de vérifiée), l'identifiant technique du service d'authentification de la ligue, la préférence de langue, la date de création ainsi que les dates de dernière connexion et de dernière activité ; l'avatar est conservé à part sous forme d'image. Les sessions ne conservent qu'une empreinte (hachage) du jeton de session et sa date d'expiration. Pour limiter les abus, des compteurs de tentatives de connexion sont conservés temporairement avec l'adresse IP (comptage sur une fenêtre de 15 minutes), puis supprimés automatiquement après environ une heure.",
            "La connexion passe par le service d'authentification de la ligue War Selection (hébergé sur le même serveur que ce site), qui conserve l'identité transmise par Discord lors de la connexion (identifiant, nom d'utilisateur, lien de l'avatar, e-mail). Le site n'utilise aucune autre donnée Discord et n'accède jamais à vos serveurs, amis ou messages.",
          ],
        },
        {
          heading: "Cookies",
          paragraphs: [
            "Le site n'utilise que des cookies strictement nécessaires : atlas_session (session de connexion), atlas_locale (préférence de langue de l'interface) et, pendant la seule connexion Discord, le cookie temporaire atlas_oauth (10 minutes au plus, supprimé dès la connexion terminée). Aucun traceur, outil de mesure d'audience ou publicité n'est présent.",
          ],
        },
        {
          heading: "Finalités",
          paragraphs: [
            "Les données servent uniquement à : identifier les contributeurs et gérer les droits, faire fonctionner les flux de soumission et de modération, prévenir les abus (limitation de débit), et conserver votre langue choisie ainsi que votre état de connexion.",
          ],
        },
        {
          heading: "Durée de conservation",
          paragraphs: [
            "Les données de compte sont conservées jusqu'à la suppression du compte ou jusqu'à votre demande ; les contenus soumis le sont jusqu'à leur retrait ou à une demande de suppression. Les exceptions exigées par la loi font l'objet d'un traitement spécifique.",
          ],
        },
        {
          heading: "Sécurité",
          paragraphs: [
            "Le site est servi en HTTPS ; la connexion est entièrement déléguée à Discord (code d'autorisation OAuth avec PKCE) et le site ne stocke aucun mot de passe ; les points d'accès à la connexion et aux soumissions sont soumis à une limitation de débit ; les contenus en attente ne sont visibles que de leur auteur et des administrateurs.",
          ],
        },
        {
          heading: "Vos droits",
          paragraphs: [
            "Vous pouvez exercer vos droits d'accès, de rectification, d'effacement et de portabilité via le formulaire de contact du site (stats.warselection.fr/feedback) ; les messages ne sont pas publics et la référence reçue à l'envoi permet de lire la réponse. Chaque demande reçoit une réponse dans les meilleurs délais, et au plus tard dans le délai d'un mois prévu par le RGPD.",
            "Le responsable du traitement est l'éditeur du site, l'équipe WS ATLAS (contact : formulaire de contact du site). Vous pouvez à tout moment rectifier vous-même votre nom d'affichage et votre avatar depuis la page compte, ou supprimer votre compte : la fiche de compte, l'avatar, toutes les sessions et les contributions non publiées sont effacés immédiatement (les œuvres publiées restent en ligne sous leur nom d'auteur). Pour effacer aussi l'identité Discord conservée par le service d'authentification de la ligue, signalez-le via le formulaire de contact.",
            "Si vous estimez que vos droits ne sont pas respectés, vous pouvez introduire une réclamation auprès de la CNIL (www.cnil.fr).",
          ],
        },
        {
          heading: "Base légale",
          paragraphs: [
            "Les traitements reposent sur : votre consentement (réglages tels que la préférence de langue) et la nécessité d'exécuter le service (compte, soumissions, modération et sécurité).",
          ],
        },
      ],
    },
    ru: {
      title: "Конфиденциальность",
      updated: "2026-12-16",
      intro: "Настоящая политика описывает, какие персональные данные собирает WS ATLAS, как они используются и какими правами вы обладаете в соответствии с GDPR (RGPD).",
      sections: [
        {
          heading: "Соответствие требованиям",
          paragraphs: [
            "Сайт, управляемый частным лицом в интересах сообщества, обрабатывает персональные данные в соответствии с принципами Общего регламента по защите данных — GDPR (RGPD): ограничение целей, минимизация данных, прозрачность и безопасность.",
          ],
        },
        {
          heading: "Собираемые данные",
          paragraphs: [
            "Аккаунт: вход выполняется только через Discord (через службу аутентификации сайта лиги War Selection, warselection.fr); пароль не задаётся и не хранится. Данные аккаунта поступают из Discord: ID аккаунта Discord, имя пользователя, аватар и, если Discord его предоставляет, подтверждённый адрес электронной почты (используется исключительно для идентификации аккаунта и прав администрирования и никогда не отображается публично). Публичное отображаемое имя и аватар можно изменить на странице аккаунта.",
            "Заявки: материалы, файлы и метаданные карт или модов, которые вы отправляете, хранятся на сайте для этапов модерации и публикации.",
            "Голоса: когда вы голосуете за автора, карту или мод, сайт сохраняет только внутренний идентификатор вашего аккаунта, объект голосования и дату голоса, чтобы подсчитывать голоса и показывать вам ваш собственный выбор. Список проголосовавших никогда не публикуется: отображаются только итоговые значения. Вы можете отозвать голос в любой момент; удаление аккаунта стирает все ваши голоса, а голоса за профиль автора удаляются при удалении этого профиля.",
            "Конкретно, запись аккаунта содержит только: внутренний идентификатор, ID аккаунта Discord и имя пользователя Discord, публичное отображаемое имя, адрес электронной почты (технический недоставляемый адрес, если Discord не предоставляет подтверждённого), технический идентификатор службы аутентификации лиги, языковую настройку, дату создания, а также даты последнего входа и последней активности; аватар хранится отдельно в виде изображения. Сессии хранят только отпечаток (хеш) токена сессии и срок его действия. Для предотвращения злоупотреблений счётчики попыток входа временно хранятся вместе с IP-адресом (подсчёт ведётся в окне 15 минут), после чего автоматически удаляются примерно через час.",
            "Вход осуществляется через лигу War Selection: её служба аутентификации (размещённая на том же сервере, что и этот сайт) хранит данные, переданные Discord при входе (идентификатор, имя пользователя, ссылку на аватар, адрес электронной почты). Сайт не использует никаких других данных Discord и никогда не получает доступа к вашим серверам, друзьям или сообщениям.",
          ],
        },
        {
          heading: "Файлы cookie",
          paragraphs: [
            "Сайт использует только строго необходимые файлы cookie: atlas_session (сессия входа), atlas_locale (язык интерфейса) и, только на время входа через Discord, временный cookie atlas_oauth (не более 10 минут, удаляется сразу после завершения входа). Никаких трекеров, средств измерения аудитории или рекламы нет.",
          ],
        },
        {
          heading: "Цели обработки",
          paragraphs: [
            "Данные используются исключительно для того, чтобы: идентифицировать участников и управлять правами, обеспечивать работу процессов отправки заявок и модерации, предотвращать злоупотребления (ограничение частоты запросов), а также сохранять выбранный вами язык и состояние входа.",
          ],
        },
        {
          heading: "Срок хранения",
          paragraphs: [
            "Данные аккаунта хранятся до удаления аккаунта или до вашего запроса; отправленные материалы — до их удаления или до запроса на удаление. Исключения, предусмотренные законом, обрабатываются в особом порядке.",
          ],
        },
        {
          heading: "Безопасность",
          paragraphs: [
            "Сайт работает по HTTPS; вход полностью делегирован Discord (код авторизации OAuth с PKCE), и сайт не хранит паролей; к точкам доступа для входа и отправки заявок применяется ограничение частоты запросов; материалы, ожидающие модерации, видны только их автору и администраторам.",
          ],
        },
        {
          heading: "Ваши права",
          paragraphs: [
            "Вы можете осуществить свои права на доступ, исправление, удаление и переносимость данных через форму обратной связи сайта (stats.warselection.fr/feedback); сообщения не публикуются, а номер, полученный при отправке, позволяет прочитать ответ. На каждый запрос даётся ответ в кратчайшие сроки и не позднее одного месяца, как предусмотрено GDPR (RGPD).",
            "Издатель сайта, команда WS ATLAS, выступает как ответственный за обработку данных (контакт: форма обратной связи сайта). Вы в любой момент можете самостоятельно изменить отображаемое имя и аватар на странице аккаунта или удалить аккаунт: запись аккаунта, аватар, все сессии и неопубликованные материалы удаляются немедленно (опубликованные работы остаются на сайте под именем автора). Чтобы удалить также данные Discord, хранящиеся в службе аутентификации лиги, сообщите об этом через форму обратной связи.",
            "Если вы считаете, что ваши права нарушены, вы можете подать жалобу в CNIL (www.cnil.fr).",
          ],
        },
        {
          heading: "Правовые основания",
          paragraphs: [
            "Обработка основывается на: вашем согласии (настройки, например языковая) и необходимости оказания услуги (аккаунт, заявки, модерация и безопасность).",
          ],
        },
      ],
    },
  },
  terms: {
    zh: {
      title: "使用条款",
      updated: "2026-09-23",
      intro: "使用 WS ATLAS 即表示你接受以下条件；这些条件约束网站提供的全部服务。",
      sections: [
        {
          heading: "条件的接受",
          paragraphs: [
            "访问或使用本站（浏览、投稿、下载或使用 Mod 工作台）即表示你已阅读并接受本条件。若不接受，请停止使用本站。",
          ],
        },
        {
          heading: "账户",
          paragraphs: [
            "注册时提供的信息必须准确。你对自己的登录凭据保密负责；通过你账户进行的操作视为你本人的行为。发现账户被盗用，请立即联系站长。",
          ],
        },
        {
          heading: "投稿与社区内容",
          paragraphs: [
            "你只能提交自己创作或已获明确授权的内容；投稿即声明你拥有所需的权利。",
            "投稿即授予本站一项非排他性许可：为运行服务（存储、审核、在档案中展示与分发）而托管并展示该内容。内容的署名权始终归你。",
            "每份投稿都要经过四项人工检查：授权核对、文件内容检查、在标注版本中实测，以及说明一致性检查；全部通过后方可发布。",
            "禁止提交违法内容、侵犯第三方权利的内容、仇恨或骚扰内容以及垃圾信息。违规稿件会被拒绝或下架，相关账户可能受到限制。",
          ],
        },
        {
          heading: "Mod 工作台",
          paragraphs: [
            "工作台导出的文件属于玩家自制 Mod，仅用于在私人对局中测试；本站不提供任何官方认证。在游戏中使用导出内容的责任由你自行承担。",
          ],
        },
        {
          heading: "可用性",
          paragraphs: [
            "本站按“现状”提供服务，不保证服务不中断或无错误；功能可能随时调整、暂停或终止。",
          ],
        },
        {
          heading: "责任限制",
          paragraphs: [
            "在法律允许的最大范围内，站长不对间接损失承担责任，包括因使用本站或其内容（含下载的地图与 Mod）导致的游戏内损失或数据丢失。",
          ],
        },
        {
          heading: "适用法律",
          paragraphs: [
            "本条件受法国法律管辖；与网站相关的争议在法律允许的范围内提交有管辖权的法国法院。",
          ],
        },
        {
          heading: "条件的变更",
          paragraphs: [
            "本条件可能随网站演进而更新；重要变更会通过页面公告提示。更新后继续使用本站即视为接受新版本。",
          ],
        },
      ],
    },
    en: {
      title: "Terms of use",
      updated: "2026-09-23",
      intro:
        "By using WS ATLAS you accept the conditions below; they govern all services provided by the site.",
      sections: [
        {
          heading: "Acceptance of the terms",
          paragraphs: [
            "Accessing or using the site (browsing, submitting, downloading or using the mod workbench) means you have read and accepted these terms. If you do not accept them, please stop using the site.",
          ],
        },
        {
          heading: "Accounts",
          paragraphs: [
            "The information provided at sign-up must be accurate. You are responsible for keeping your credentials confidential; actions taken through your account are deemed to be yours. If your account is taken over, contact the operator immediately.",
          ],
        },
        {
          heading: "Submissions and community content",
          paragraphs: [
            "You may only submit content you created or are clearly authorized to share; submitting declares that you hold the required rights.",
            "Submitting grants the site a non-exclusive license: to host and display your content as part of operating the service (storage, review, presentation in the archive and distribution). Authorship of the content always remains yours.",
            "Every submission goes through four manual checks: authorization review, file content inspection, an in-game test on the stated version, and a consistency check of the descriptions; publication happens only once all checks pass.",
            "Illegal content, content infringing third-party rights, hateful or harassing content and spam are prohibited. Non-compliant submissions are rejected or taken down, and the account concerned may be restricted.",
          ],
        },
        {
          heading: "Mod workbench",
          paragraphs: [
            "Files exported from the workbench are player-made mods intended to be tested in private matches; the site provides no official certification of any kind. Using exported content in game is at your own responsibility.",
          ],
        },
        {
          heading: "Availability",
          paragraphs: [
            'The site is provided on an "as is" basis, with no guarantee of uninterrupted or error-free service; features may be changed, suspended or discontinued at any time.',
          ],
        },
        {
          heading: "Limitation of liability",
          paragraphs: [
            "To the maximum extent permitted by law, the operator is not liable for indirect damages, including in-game losses or data loss resulting from the use of the site or its content (including downloaded maps and mods).",
          ],
        },
        {
          heading: "Governing law",
          paragraphs: [
            "These terms are governed by French law; disputes relating to the site fall, to the extent permitted by law, under the competent French courts.",
          ],
        },
        {
          heading: "Changes to the terms",
          paragraphs: [
            "These terms may be updated as the site evolves; significant changes are announced on the pages. Continuing to use the site after an update means accepting the new version.",
          ],
        },
      ],
    },
    fr: {
      title: "Conditions d'utilisation",
      updated: "2026-09-23",
      intro:
        "En utilisant WS ATLAS, vous acceptez les conditions ci-dessous ; elles encadrent l'ensemble des services proposés par le site.",
      sections: [
        {
          heading: "Acceptation des conditions",
          paragraphs: [
            "Accéder au site ou l'utiliser (consultation, soumission, téléchargement ou usage de l'atelier Mod) vaut lecture et acceptation des présentes conditions. À défaut, cessez d'utiliser le site.",
          ],
        },
        {
          heading: "Comptes",
          paragraphs: [
            "Les informations fournies à l'inscription doivent être exactes. Vous êtes responsable de la confidentialité de vos identifiants ; toute action effectuée depuis votre compte est réputée être la vôtre. En cas d'usurpation de votre compte, contactez l'exploitant sans délai.",
          ],
        },
        {
          heading: "Soumissions et contenus communautaires",
          paragraphs: [
            "Vous ne pouvez soumettre que des contenus de votre création ou dûment autorisés ; toute soumission vaut déclaration que vous détenez les droits nécessaires.",
            "Soumettre accorde au site une licence non exclusive : héberger et afficher votre contenu dans le cadre du service (stockage, modération, présentation dans l'archive et diffusion). La paternité du contenu vous appartient toujours.",
            "Chaque soumission passe quatre contrôles humains : vérification des autorisations, examen du contenu des fichiers, test en jeu sur la version indiquée et contrôle de la cohérence des descriptions ; la publication n'intervient qu'une fois ces contrôles passés.",
            "Sont interdits : les contenus illégaux, les contenus contrefaisants portant atteinte aux droits de tiers, les contenus haineux ou harcelants, ainsi que le spam. Les soumissions non conformes sont refusées ou retirées, et le compte concerné peut être limité.",
          ],
        },
        {
          heading: "Atelier Mod",
          paragraphs: [
            "Les fichiers exportés depuis l'atelier sont des mods réalisés par des joueurs, destinés à être testés en partie privée ; le site ne délivre aucune certification officielle. L'utilisation des contenus exportés en jeu relève de votre responsabilité.",
          ],
        },
        {
          heading: "Disponibilité",
          paragraphs: [
            "Le site est fourni « en l'état », sans garantie de continuité ni d'absence d'erreur ; des fonctionnalités peuvent être modifiées, suspendues ou arrêtées à tout moment.",
          ],
        },
        {
          heading: "Limitation de responsabilité",
          paragraphs: [
            "Dans la mesure maximale permise par la loi, l'exploitant n'est pas responsable des dommages indirects, notamment les pertes en jeu ou les pertes de données résultant de l'utilisation du site ou de ses contenus (cartes et mods téléchargés inclus).",
          ],
        },
        {
          heading: "Droit applicable",
          paragraphs: [
            "Les présentes conditions sont soumises au droit français ; les litiges relatifs au site relèvent, dans la mesure permise par la loi, des tribunaux français compétents.",
          ],
        },
        {
          heading: "Évolution des conditions",
          paragraphs: [
            "Les présentes conditions peuvent évoluer avec le site ; les changements importants sont signalés par une annonce sur les pages. Poursuivre l'utilisation du site après une mise à jour vaut acceptation de la nouvelle version.",
          ],
        },
      ],
    },
    ru: {
      title: "Условия использования",
      updated: "2026-09-23",
      intro: "Используя WS ATLAS, вы принимаете приведённые ниже условия; они регулируют все услуги, предоставляемые сайтом.",
      sections: [
        {
          heading: "Принятие условий",
          paragraphs: [
            "Доступ к сайту или его использование (просмотр, отправка заявок, скачивание или использование мастерской Mod) означает, что вы ознакомились с настоящими условиями и принимаете их. В противном случае прекратите использование сайта.",
          ],
        },
        {
          heading: "Аккаунты",
          paragraphs: [
            "Сведения, указываемые при регистрации, должны быть достоверными. Вы несёте ответственность за конфиденциальность своих учётных данных; любые действия, совершённые с вашего аккаунта, считаются совершёнными вами. В случае несанкционированного использования вашего аккаунта незамедлительно свяжитесь с администрацией сайта.",
          ],
        },
        {
          heading: "Заявки и материалы сообщества",
          paragraphs: [
            "Вы можете отправлять только материалы, созданные вами или используемые с надлежащего разрешения; любая заявка означает заявление о том, что вы обладаете необходимыми правами.",
            "Отправляя материал, вы предоставляете сайту неисключительную лицензию на размещение и отображение вашего материала в рамках сервиса (хранение, модерация, представление в архиве и распространение). Авторство материала во всех случаях остаётся за вами.",
            "Каждая заявка проходит четыре проверки, выполняемые людьми: проверку разрешений, проверку содержимого файлов, тестирование в игре на указанной версии и проверку соответствия описаний; публикация производится только после прохождения этих проверок.",
            "Запрещаются: незаконные материалы, контрафактные материалы, нарушающие права третьих лиц, материалы, разжигающие ненависть или содержащие травлю, а также спам. Несоответствующие заявки отклоняются или удаляются, а соответствующий аккаунт может быть ограничен.",
          ],
        },
        {
          heading: "Мастерская Mod",
          paragraphs: [
            "Файлы, экспортированные из мастерской, — это моды, созданные игроками и предназначенные для тестирования в приватных матчах; сайт не выдаёт никакой официальной сертификации. Использование экспортированных материалов в игре осуществляется под вашу ответственность.",
          ],
        },
        {
          heading: "Доступность",
          paragraphs: [
            "Сайт предоставляется «как есть», без гарантий непрерывности работы или отсутствия ошибок; функции могут быть изменены, приостановлены или прекращены в любой момент.",
          ],
        },
        {
          heading: "Ограничение ответственности",
          paragraphs: [
            "В максимальной степени, допускаемой законом, администрация сайта не несёт ответственности за косвенный ущерб, в частности за внутриигровые потери или потерю данных в результате использования сайта или его материалов (включая скачанные карты и моды).",
          ],
        },
        {
          heading: "Применимое право",
          paragraphs: [
            "Настоящие условия регулируются нормами французского права; споры, связанные с сайтом, в пределах, допускаемых законом, подлежат рассмотрению компетентными судами Франции.",
          ],
        },
        {
          heading: "Изменение условий",
          paragraphs: [
            "Настоящие условия могут меняться вместе с развитием сайта; о существенных изменениях сообщается объявлением на страницах. Продолжение использования сайта после обновления означает принятие новой редакции.",
          ],
        },
      ],
    },
  },
};
