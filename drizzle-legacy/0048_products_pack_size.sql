-- 0048 — products.pack_size: pezzi per cassa/cartone (opzionale)
--
-- Decisione 2026-05-19 (Step OCR Bolla, fase di calibrazione su DDT reali):
-- molti prodotti del catalogo arrivano in formato cassa (es. Red Bull cl.25 X 24 LAT).
-- La bolla DDT scrive "10 CT" e ci si aspetta che entrino 10 × 24 = 240 lattine in
-- magazzino. Per evitare di chiedere all'utente di moltiplicare a mano ad ogni carico,
-- introduciamo `pack_size` opzionale sul prodotto: una volta impostato ("Red Bull = 24"),
-- ogni carico futuro lo userà per calcolare il totale pezzi a partire dalla quantità CT.
--
-- Semantica:
--   NULL  → prodotto venduto/movimentato singolarmente (× 1, comportamento attuale).
--   N>0   → quando il carico arriva in CT, totale pezzi = quantity × pack_size.
--           Override per-bolla resta possibile via campo inline nel form di carico.
--
-- Strategia: ADD COLUMN nativo (SQLite supporta nullable senza default), niente table
-- recreation. Tutte le righe esistenti restano NULL → nessun cambio di comportamento.

ALTER TABLE `products` ADD COLUMN `pack_size` integer;
