ALTER TABLE `replay_player_games` ADD `res_food` integer;--> statement-breakpoint
ALTER TABLE `replay_player_games` ADD `res_wood` integer;--> statement-breakpoint
ALTER TABLE `replay_player_games` ADD `res_iron` integer;--> statement-breakpoint
ALTER TABLE `replay_player_games` ADD `researches` integer;--> statement-breakpoint
ALTER TABLE `replay_player_games` ADD `units_built` integer;--> statement-breakpoint
ALTER TABLE `replay_player_games` ADD `buildings_built` integer;--> statement-breakpoint
ALTER TABLE `replay_player_games` ADD `enemy_units_killed` integer;--> statement-breakpoint
ALTER TABLE `replay_player_games` ADD `buildings_destroyed` integer;--> statement-breakpoint
ALTER TABLE `replay_player_games` ADD `eliminations_x100` integer;--> statement-breakpoint
-- Backfill rétroactif (idempotent : recalcul pur depuis les digests stockés
-- replay_results.data ; un champ absent du digest reste NULL = non mesuré ;
-- c = b = 0 = table de création vide = non mesurée, comme le digest v4).
UPDATE `replay_player_games` AS g SET
  `res_food` = d.rf, `res_wood` = d.rw, `res_iron` = d.ri, `researches` = d.rs,
  `units_built` = CASE WHEN COALESCE(d.c, 0) + COALESCE(d.b, 0) > 0 THEN d.c END,
  `buildings_built` = CASE WHEN COALESCE(d.c, 0) + COALESCE(d.b, 0) > 0 THEN d.b END, `enemy_units_killed` = d.ke,
  `buildings_destroyed` = d.kb, `eliminations_x100` = d.el
FROM (
  SELECT r.code AS code, json_extract(p.value, '$.n') AS n,
    json_extract(p.value, '$.rf') AS rf, json_extract(p.value, '$.rw') AS rw,
    json_extract(p.value, '$.ri') AS ri, json_extract(p.value, '$.rs') AS rs,
    json_extract(p.value, '$.c') AS c, json_extract(p.value, '$.b') AS b,
    json_extract(p.value, '$.ke') AS ke, json_extract(p.value, '$.kb') AS kb,
    json_extract(p.value, '$.el') AS el
  FROM `replay_results` r, json_each(r.data, '$.players') p
  WHERE json_valid(r.data)
) AS d
WHERE d.code = g.code AND d.n = g.player_name;
