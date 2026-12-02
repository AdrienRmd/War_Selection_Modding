/** Déclenche le téléchargement navigateur d'un contenu texte (export Lua,
 *  projet JSON) — partagé par l'atelier expert (mod-workbench.tsx) et
 *  l'atelier simple (simple-workbench.tsx) ; refacto 02/12 (2 copies). */
export function download(content: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
