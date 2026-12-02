-- Seed Steam Charts — War Selection (appid 1022450). GÉNÉRÉ par
-- `node scripts/steam-seed.mjs --build-sql <json>` : ne pas éditer à la main.
-- Source : données mensuelles transmises par l'utilisateur le 2026-12-02 (86 mois
-- 2019-10 → 2026-11, record 1984 en 2022-04)
-- + sonde API Steam officielle 2026-12-02T13:49:00.000Z = 756 joueurs.
-- Idempotent : upsert « si différent » — un rejeu ne modifie aucune ligne.
-- Unités : moyenne/gain ×10, gain % ×100 (entiers, cf. db/schema.ts steamMonthly).

INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2019-10', 2877, NULL, NULL, 660, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2019-11', 4394, 1516, 5270, 986, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2019-12', 4808, 414, 943, 1267, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-01', 3962, -846, -1760, 771, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-02', 4193, 231, 582, 852, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-03', 5234, 1042, 2485, 1382, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-04', 8193, 2959, 5653, 1412, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-05', 6690, -1503, -1835, 1318, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-06', 5320, -1370, -2048, 975, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-07', 5150, -170, -319, 996, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-08', 5794, 644, 1251, 1050, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-09', 5287, -506, -874, 1068, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-10', 5561, 273, 517, 1070, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-11', 6011, 450, 810, 1269, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2020-12', 5837, -174, -289, 1122, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-01', 6757, 920, 1576, 1297, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-02', 7196, 439, 650, 1310, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-03', 7748, 552, 767, 1431, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-04', 8598, 850, 1097, 1607, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-05', 7898, -700, -814, 1504, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-06', 7075, -823, -1042, 1385, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-07', 6528, -547, -773, 1170, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-08', 7503, 974, 1493, 1447, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-09', 7531, 28, 37, 1517, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-10', 7288, -242, -322, 1556, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-11', 7373, 85, 116, 1475, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2021-12', 6811, -562, -763, 1272, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-01', 7459, 648, 951, 1445, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-02', 7301, -158, -212, 1494, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-03', 8467, 1167, 1598, 1858, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-04', 9387, 919, 1086, 1984, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-05', 8598, -789, -840, 1816, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-06', 8228, -370, -430, 1621, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-07', 8223, -5, -6, 1553, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-08', 8010, -213, -259, 1465, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-09', 7439, -570, -712, 1592, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-10', 7407, -32, -42, 1597, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-11', 7030, -378, -510, 1495, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2022-12', 7344, 315, 448, 1461, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-01', 7177, -167, -227, 1363, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-02', 7496, 318, 444, 1593, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-03', 7117, -379, -505, 1503, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-04', 7541, 424, 596, 1556, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-05', 7252, -289, -383, 1443, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-06', 7683, 431, 594, 1494, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-07', 7201, -482, -628, 1355, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-08', 7188, -12, -17, 1538, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-09', 7288, 99, 138, 1553, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-10', 7114, -174, -239, 1493, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-11', 6384, -730, -1025, 1325, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2023-12', 6584, 199, 312, 1338, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-01', 7019, 435, 661, 1450, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-02', 7467, 448, 639, 1477, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-03', 7766, 299, 400, 1563, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-04', 7086, -680, -875, 1503, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-05', 6350, -737, -1040, 1340, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-06', 6395, 45, 71, 1284, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-07', 6186, -209, -326, 1198, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-08', 6677, 491, 794, 1247, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-09', 6459, -218, -327, 1402, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-10', 6416, -43, -66, 1443, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-11', 6188, -228, -355, 1286, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2024-12', 5887, -301, -487, 1171, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-01', 6582, 695, 1180, 1382, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-02', 7288, 706, 1073, 1593, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-03', 6942, -346, -474, 1610, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-04', 6577, -365, -526, 1399, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-05', 6642, 65, 99, 1367, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-06', 6317, -325, -490, 1280, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-07', 5952, -365, -578, 1314, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-08', 6301, 349, 586, 1255, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-09', 5662, -639, -1015, 1281, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-10', 5763, 102, 179, 1187, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-11', 5796, 33, 56, 1221, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2025-12', 5694, -101, -175, 1198, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-01', 5987, 293, 514, 1195, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-02', 6189, 202, 337, 1279, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-03', 6000, -189, -305, 1196, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-04', 5618, -382, -637, 1218, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-05', 5827, 209, 372, 1213, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-06', 5618, -209, -358, 1184, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-07', 5418, -200, -356, 1085, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-08', 6268, 850, 1568, 1347, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-09', 6219, -48, -77, 1332, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-10', 6377, 157, 253, 1409, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;
INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source) VALUES ('2026-11', 5923, -453, -711, 1227, 'seed')
  ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10, gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100, peak = excluded.peak, source = excluded.source
  WHERE steam_monthly.avg_players_x10 IS NOT excluded.avg_players_x10 OR steam_monthly.gain_x10 IS NOT excluded.gain_x10 OR steam_monthly.gain_pct_x100 IS NOT excluded.gain_pct_x100 OR steam_monthly.peak IS NOT excluded.peak OR steam_monthly.source IS NOT excluded.source;

-- Échantillon live initial : 756 joueurs à 2026-12-02T13:49:00.000Z (API officielle).
INSERT INTO steam_samples (ts, players, source) VALUES (1796219340, 756, 'api')
  ON CONFLICT(ts) DO UPDATE SET players = excluded.players, source = excluded.source
  WHERE steam_samples.players IS NOT excluded.players OR steam_samples.source IS NOT excluded.source;

-- En-tête live (pic 24 h, record absolu) lu par steamSummary() ; updated_at ne bouge que si la valeur change.
INSERT INTO steam_meta (key, value, updated_at) VALUES ('seed_header', '{"date":"2026-12-02","players":666,"peak24h":878,"record":1984,"ts":1796212800}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  WHERE steam_meta.value IS NOT excluded.value;
