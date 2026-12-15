/** PLAYTEST CLI (R0.5, point 5 — le runner EST le livrable) : composer deux
 *  armées en ligne de commande et voir le déroulé d'une bataille, sans UI.
 *  Base du test humain (3 personnes) AVANT le prototype /lab.
 *
 *  Usage :
 *    npx tsx packages/ws-sim/tools/play.ts \
 *      --a "swordman:30,archer:10" --b "horseman:12" \
 *      [--seed 42] [--budget 60] [--rules 2] [--quiet] [--max-rounds N]
 *    npx tsx packages/ws-sim/tools/play.ts --list 2        (pool d'un âge)
 *    npx tsx packages/ws-sim/tools/play.ts --presets       (duels prêts)
 *    npx tsx packages/ws-sim/tools/play.ts --challenge 2026-12-15 \
 *      --a "swordman:30,archer:15"   (défi du jour : battre l'IA)
 *
 *  Les ids acceptent la forme courte (swordman) ou complète
 *  (WarSelection/2/e/swordman) — résolution sans ambiguïté sinon erreur. */
import {
  dailyChallenge,
  getUnit,
  roster,
  simulate,
  RULES_VERSION_V2,
  type SimLogV2,
} from "../src/index";

interface Args {
  a?: string;
  b?: string;
  seed: number;
  budget: number | null;
  rules: string;
  quiet: boolean;
  maxRounds: number;
  list?: string;
  presets: boolean;
  challenge?: string;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    seed: 42,
    budget: null,
    rules: RULES_VERSION_V2,
    quiet: false,
    maxRounds: 10,
    presets: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = argv[i + 1];
    switch (arg) {
      case "--a": args.a = value; i++; break;
      case "--b": args.b = value; i++; break;
      case "--seed": args.seed = Number(value); i++; break;
      case "--budget": args.budget = Number(value); i++; break;
      case "--rules": args.rules = value; i++; break;
      case "--quiet": args.quiet = true; break;
      case "--max-rounds": args.maxRounds = Number(value); i++; break;
      case "--list": args.list = value; i++; break;
      case "--presets": args.presets = true; break;
      case "--challenge": args.challenge = value; i++; break;
      default:
        throw new Error(`option inconnue : ${arg}`);
    }
  }
  return args;
}

/** Résout un id court (swordman) ou complet — sans ambiguïté. */
function resolveId(shortOrLong: string): string {
  if (shortOrLong.startsWith("WarSelection/")) return shortOrLong;
  // Formes acceptées : "swordman", "2/e/swordman", "e/swordman".
  const matches = roster.filter((u) => u.id.endsWith(`/${shortOrLong}`));
  if (matches.length === 1) return matches[0].id;
  if (matches.length > 1) {
    // Ambigu : si un âge/nation est fourni (ex. "2/e/…"), l'erreur liste
    // les candidats complets — l'utilisateur précise et relance.
    throw new Error(
      `id ambigu « ${shortOrLong} » : précisez âge/nation — ${matches.map((m) => m.id).join(", ")}`,
    );
  }
  throw new Error(`unité inconnue : ${shortOrLong} (voir --list <âge>)`);
}

function parseArmy(spec: string): Array<{ id: string; count: number }> {
  return spec.split(",").map((chunk) => {
    const [rawId, rawCount] = chunk.trim().split(":");
    const id = resolveId(rawId.trim());
    const count = Number(rawCount);
    if (!Number.isInteger(count) || count < 1) {
      throw new Error(`count invalide pour ${rawId} : ${rawCount}`);
    }
    return { id, count };
  });
}

function shortName(id: string): string {
  return id.split("/").pop() ?? id;
}

function costOf(units: Array<{ id: string; count: number }>): number {
  return units.reduce((s, u) => s + getUnit(u.id)!.supply * u.count, 0);
}

function describeArmy(label: string, units: Array<{ id: string; count: number }>): string {
  const parts = units.map((u) => {
    const spec = getUnit(u.id)!;
    return `${shortName(u.id)}×${u.count} (${spec.cls}, hp ${spec.hp / 1000}, dps ${spec.dps / 1000})`;
  });
  return `${label} [supply ${costOf(units)}] : ${parts.join(" + ")}`;
}

const PRESETS: Array<{ name: string; a: string; b: string; budget: number | null }> = [
  { name: "infanterie-vs-archers", a: "2/e/swordman:30", b: "2/e/archer:30", budget: null },
  { name: "lanciers-vs-cavalerie (contre)", a: "WarSelection/3/ew/pikeman:20", b: "2/e/horseman:10", budget: null },
  { name: "cavalerie-charge-archers", a: "2/e/horseman:15", b: "2/e/archer:30", budget: null },
  { name: "armes-combines-vs-masse", a: "2/e/swordman:20,2/e/archer:20", b: "2/e/legioneer:40", budget: 40 },
  { name: "siege-vs-melee", a: "WarSelection/3/ee/catapult:8", b: "WarSelection/2/e/swordman:30", budget: null },
  { name: "mix-fer-complet", a: "WarSelection/3/ew/pikeman:12,WarSelection/3/ew/longbow:12", b: "WarSelection/3/ee/knight:8,WarSelection/3/ee/crossbow:16", budget: null },
];

function printBattle(log: SimLogV2, args: Args): void {
  console.log(`\n=== BATAILLE — seed ${log.seed}, rules ${log.rulesVersion}, dataset ${log.dataset} ===`);
  console.log(describeArmy("Armée A", log.armyA.map((u) => ({ id: u.id, count: u.count }))));
  console.log(describeArmy("Armée B", log.armyB.map((u) => ({ id: u.id, count: u.count }))));
  if (log.budgetSupply !== null) console.log(`Budget supply commun : ${log.budgetSupply}`);

  const alive = new Map<string, number>();
  for (const u of log.armyA) alive.set(u.id, u.count);
  for (const u of log.armyB) alive.set(u.id, u.count);

  const shown = args.quiet ? [] : log.rounds.slice(0, args.maxRounds);
  const alreadyAttacked = new Set<string>(); // premier act d'une mêlée = CHARGE
  for (const round of shown) {
    console.log(`\n— Round ${round.r} (distance ${round.dist / 1000}) —`);
    for (const act of round.acts) {
      const spec = getUnit(act.src);
      const isCharge =
        (spec?.cls === "melee" || spec?.cls === "cavalry") &&
        !alreadyAttacked.has(act.src);
      alreadyAttacked.add(act.src);
      console.log(
        `  ${act.side} ${shortName(act.src)} → ${shortName(act.tgt)} : ${Math.round(act.dmg / 1000)} dégâts${isCharge ? "  ⚡ CHARGE" : ""}`,
      );
    }
    for (const [id, lost] of Object.entries(round.losses)) {
      alive.set(id, (alive.get(id) ?? 0) - lost);
      console.log(`  ✝ ${shortName(id)} : −${lost} (reste ${alive.get(id)})`);
    }
  }
  const skipped = log.rounds.length - shown.length;
  if (skipped > 0) {
    console.log(`\n… (${skipped} rounds masqués — --max-rounds ${args.maxRounds}, --quiet pour tout cacher)`);
  }

  console.log(`\n=== RÉSULTAT ===`);
  const w =
    log.result.winner === "draw"
      ? "ÉGALITÉ"
      : `VICTOIRE ${log.result.winner} (${log.result.reason})`;
  console.log(`${w} en ${log.stats.rounds} rounds`);
  console.log(`Pertes : A ${log.outcome.A.totalLost}/${log.outcome.A.totalLost + log.outcome.A.survivors.reduce((s, x) => s + x.count, 0)} — B ${log.outcome.B.totalLost}/${log.outcome.B.totalLost + log.outcome.B.survivors.reduce((s, x) => s + x.count, 0)}`);
  console.log(`Dégâts infligés : A ${Math.round(log.stats.dmgA / 1000)} — B ${Math.round(log.stats.dmgB / 1000)}`);
  const survA = log.outcome.A.survivors.map((s) => `${shortName(s.id)}×${s.count}`).join(", ");
  const survB = log.outcome.B.survivors.map((s) => `${shortName(s.id)}×${s.count}`).join(", ");
  console.log(`Survivants A : ${survA || "aucun"}`);
  console.log(`Survivants B : ${survB || "aucun"}`);
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));

  if (args.list !== undefined) {
    const age = Number(args.list);
    const units = roster.filter((u) => u.age === age).sort((a, b) => (a.id < b.id ? -1 : 1));
    console.log(`Pool âge ${age} (${units.length} unités) :`);
    for (const u of units) {
      const counter = Object.entries(u.dpsByTag)
        .map(([tag, dps]) => `tag${tag}:${(dps / 1000).toFixed(1)}dps`)
        .join(" ");
      console.log(
        `  ${shortName(u.id).padEnd(22)} ${u.cls.padEnd(9)} hp ${String(u.hp / 1000).padEnd(7)} dps ${String((u.dps / 1000).toFixed(1)).padEnd(6)} spd ${u.speed / 1000} supply ${u.supply}${counter ? `  [contres: ${counter}]` : ""}`,
      );
    }
    return;
  }

  if (args.presets) {
    console.log("Duels prêts (--a/--b par défaut) :");
    for (const p of PRESETS) {
      console.log(`  ${p.name.padEnd(28)} --a ${p.a}  --b ${p.b}`);
    }
    return;
  }

  if (!args.a || (!args.b && !args.challenge)) {
    console.error(
      "Usage : --a \"swordman:30,archer:10\" --b \"horseman:12\" [--seed N] [--budget N] [--list AGE] [--presets] [--challenge YYYY-MM-DD]\n" +
        "Ids courts acceptés (swordman) — --list <âge> pour le pool.",
    );
    process.exit(1);
  }

  let armyB: Array<{ id: string; count: number }>;
  let budget = args.budget;
  if (args.challenge) {
    const ch = dailyChallenge(args.challenge, args.rules);
    armyB = ch.enemy.map((u) => ({ id: u.id, count: u.count }));
    budget = ch.supplyBudget;
    console.log(`Défi du ${ch.dateUTC} (seed ${ch.seed}) : battre l'adversaire sous budget ${ch.supplyBudget}.`);
    console.log(`Adversaire : ${armyB.map((u) => `${shortName(u.id)}×${u.count}`).join(", ")}`);
    console.log(`Pool autorisé (--list ${ch.age}) : ${ch.pool.length} unités.\n`);
  } else {
    armyB = parseArmy(args.b!);
  }
  const armyA = parseArmy(args.a);

  const log = simulate({
    seed: args.seed,
    armyA: { units: armyA },
    armyB: { units: armyB },
    rulesVersion: args.rules,
    budgetSupply: budget,
  }) as SimLogV2;
  printBattle(log, args);
}

main();
