/** POINT D'IMPORT UNIQUE des graphiques de replay-v2 (mission M3).
 *
 *  Aujourd'hui : bouchons locaux conformes à components/charts/types.ts.
 *  À l'intégration (M7), quand M2 a livré components/charts/<nom>.tsx :
 *  remplacer les deux lignes ci-dessous par les exports de M2, par ex.
 *    export { AreaStack } from "@/components/charts/area-stack"; …
 *  Les props étant figées par M0, aucune autre ligne de l'UI ne change. */
export { AreaStack, LineMulti } from "./time-charts";
export { Bars, Gantt, PercentileBar, Radar } from "./shape-charts";
