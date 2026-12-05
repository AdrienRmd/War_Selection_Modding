#!/usr/bin/env bash
# Lighthouse mobile, throttling simulé (Moto G / 4G lente), sur une URL.
# usage : scripts/lh.sh <url> <préfixe-sortie>   → <préfixe>.report.{json,html}
# Affiche les scores perf/a11y/best-practices, les métriques clés et les
# audits a11y en échec. Repris de AEIC-v4 (refonte M7) ; aucune dépendance
# npm ajoutée au projet : LIGHTHOUSE_BIN, sinon le binaire d'AEIC-v4, sinon npx.
set -euo pipefail
export CHROME_PATH=${CHROME_PATH:-$HOME/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome}
LH=${LIGHTHOUSE_BIN:-}
if [ -z "$LH" ]; then
  if [ -x "$HOME/AEIC-v4/node_modules/.bin/lighthouse" ]; then LH="$HOME/AEIC-v4/node_modules/.bin/lighthouse"; else LH="npx --yes lighthouse@12"; fi
fi
$LH "$1" --only-categories=performance,accessibility,best-practices --form-factor=mobile \
  --throttling-method=simulate --chrome-flags="--headless=new --no-sandbox" \
  --output=json --output=html --output-path="$2" --quiet
node -e '
const r=require(process.argv[1]);for(const[k,c]of Object.entries(r.categories))console.log(k,Math.round(c.score*100));
for(const id of ["first-contentful-paint","largest-contentful-paint","total-blocking-time","cumulative-layout-shift","speed-index"])console.log(id,r.audits[id].displayValue);
for(const a of Object.values(r.audits))if(a.score!==null&&a.score<1&&r.categories.accessibility.auditRefs.some(x=>x.id===a.id&&x.weight>0))console.log("A11Y FAIL",a.id);
for(const i of (r.audits["long-tasks"].details?.items||[]).slice(0,4))console.log("LT",i.duration|0,"@",i.startTime|0,i.url.slice(-28))' "$2.report.json"
