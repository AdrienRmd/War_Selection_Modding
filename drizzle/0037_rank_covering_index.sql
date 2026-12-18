-- 0037 (18/12/2026, mission m35-latence) : index COUVRANT du classement
-- toutes périodes (lib/player-profile.ts LEADERBOARD_SQL :
-- SELECT player_name, SUM(points) … GROUP BY player_name ORDER BY total DESC).
-- Sans lui : SCAN de la table entière (522 821 lignes, ~1,8 s CLI / ~4 s dans
-- workerd, isolate gelé). Avec : SCAN USING COVERING INDEX (~0,09 s mesurés
-- sur copie readonly de la base prod — rapport m35).
-- STRICTEMENT ADDITIF : un CREATE INDEX IF NOT EXISTS + un ANALYZE CIBLÉ sur
-- la seule table replay_player_games (statistiques sqlite_stat1 de cette
-- table ; ANALYZE global écarté : il faisait basculer en SCAN des plans de
-- petites tables — map_captures, community_mods — mesuré sur copie).
-- Aucun DROP, ALTER, UPDATE, DELETE. Idempotent (IF NOT EXISTS ; ANALYZE
-- rejouable sans effet de bord). Application : deploy/vps/apply-0037.sh.
CREATE INDEX IF NOT EXISTS `idx_replay_player_games_name_points` ON `replay_player_games` (`player_name`,`points`);--> statement-breakpoint
ANALYZE `replay_player_games`;
