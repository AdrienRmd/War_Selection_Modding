/** Section `announcements.*` — russe (annonces du site, 0029). */
import type { announcementsEn } from "./announcements.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const announcementsRu: Shape<typeof announcementsEn> = {
  home: {
    eyebrow: "WS ATLAS · ОБЪЯВЛЕНИЯ",
    regionLabel: "Объявления сайта",
    postedOn: "Опубликовано {date}",
  },
  levels: {
    info: "Инфо",
    important: "Важно",
  },
  admin: {
    listLabel: "Объявления",
    intro: "Опубликованные объявления заменяют блок «Реплей» на главной странице (сначала важные, затем самые новые, не более 3). Если опубликованных объявлений нет, блок «Реплей» отображается как раньше.",
    newTitle: "Новое объявление",
    editTitle: "Редактировать объявление",
    titleLabel: "Заголовок",
    titlePlaceholder: "напр. Стартовал 4-й сезон",
    bodyLabel: "Текст",
    bodyPlaceholder: "Обычный текст — переносы строк сохраняются, HTML отображается как есть.",
    levelLabel: "Уровень",
    publishNow: "Опубликовать на главной",
    create: "Создать",
    save: "Сохранить",
    cancel: "Отмена",
    edit: "Редактировать",
    publish: "Опубликовать",
    unpublish: "Снять с публикации",
    delete: "Удалить",
    confirmDelete: "Подтвердить удаление",
    statusDraft: "Черновик",
    statusPublished: "Опубликовано",
    created: "Объявление создано.",
    saved: "Объявление сохранено.",
    deleted: "Объявление удалено.",
    loading: "Загрузка объявлений…",
    error: "Действие не выполнено, попробуйте ещё раз.",
    refresh: "Обновить",
    updatedOn: "Изменено {date}",
    publishedCount: "Опубликовано: {n}",
  },
};
