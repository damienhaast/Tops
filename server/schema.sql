-- Database voor accounts en gedeelde uitslagen (Cloudflare D1). Tijden zijn milliseconden.
-- Codes en sessies staan er alleen als hash in: wie de database leest, kan er niet mee inloggen.
CREATE TABLE IF NOT EXISTS account (id TEXT PRIMARY KEY, naam TEXT NOT NULL, gemaakt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sleutel (id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE, spki TEXT NOT NULL, alg INTEGER NOT NULL, teller INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessie (hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE, tot INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS uitdaging (hash TEXT PRIMARY KEY, soort TEXT NOT NULL, account TEXT, tot INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS uitnodiging (hash TEXT PRIMARY KEY, id TEXT NOT NULL, account TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE, tot INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS vriend (account TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE, ander TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE, uit TEXT, PRIMARY KEY (account, ander));
CREATE TABLE IF NOT EXISTS potje (nr INTEGER PRIMARY KEY AUTOINCREMENT, voor TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE, van TEXT NOT NULL, id TEXT NOT NULL, op INTEGER NOT NULL, data TEXT NOT NULL, UNIQUE (voor, van, id));
CREATE TABLE IF NOT EXISTS limiet (hash TEXT PRIMARY KEY, n INTEGER NOT NULL, tot INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sleutel_account ON sleutel(account);
CREATE INDEX IF NOT EXISTS sessie_account ON sessie(account);
CREATE INDEX IF NOT EXISTS uitnodiging_account ON uitnodiging(account);
CREATE INDEX IF NOT EXISTS vriend_ander ON vriend(ander);
CREATE INDEX IF NOT EXISTS potje_voor ON potje(voor, nr);
CREATE TABLE IF NOT EXISTS aanwezig (account TEXT PRIMARY KEY REFERENCES account(id) ON DELETE CASCADE, op INTEGER NOT NULL, bezet INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS duel (id TEXT PRIMARY KEY, van TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE, naar TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE, op INTEGER NOT NULL, stand TEXT NOT NULL, spel TEXT NOT NULL, nr INTEGER NOT NULL, door TEXT, worpen TEXT NOT NULL);
-- Wat je voor jezelf bewaart: je potjes (zonder data is verwijderd), en je spelers en instellingen.
CREATE TABLE IF NOT EXISTS archief (nr INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE, id TEXT NOT NULL, data TEXT, UNIQUE (account, id));
CREATE INDEX IF NOT EXISTS archief_nr ON archief(account, nr);
CREATE TABLE IF NOT EXISTS stand (account TEXT PRIMARY KEY REFERENCES account(id) ON DELETE CASCADE, op INTEGER NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS duel_naar ON duel(naar, stand);
CREATE INDEX IF NOT EXISTS duel_van ON duel(van);
