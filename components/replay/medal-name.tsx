import type { useBilingual } from "@/components/i18n";

/** Libellé localisé d'une médaille replay — partagé par la page résultat
 *  (replay-result.tsx) et le profil joueur (player-profile.tsx) ; refacto
 *  02/12 (2 copies identiques). Clé inconnue → renvoyée telle quelle. */
export function medalName(key: string, l: ReturnType<typeof useBilingual>): string {
  switch (key) {
    case "champion":
      return l("战争冠军", "Champion of the War");
    case "first-blade":
      return l("第一把利刃", "The First Blade");
    case "first-to-fall":
      return l("最先倒下", "The First to Fall");
    case "master-of-coin":
      return l("钱币大师", "Master of Coin");
    case "in-total-control":
      return l("全面掌控", "In Total Control");
    case "cannon-fodder":
      return l("炮灰", "Cannon Fodder");
    case "deserter":
      return l("逃兵", "Deserter");
    case "ghost":
      return l("幽灵", "The Ghost");
    case "farmer":
      return l("农夫", "The Farmer");
    case "last-stand":
      return l("最后的坚守", "The Last Stand");
    default:
      return key;
  }
}
