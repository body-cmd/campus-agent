CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    salt BLOB NOT NULL,
    verifier BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    digest BLOB PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS auth_attempts (
    peer TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS attempt_expiry ON auth_attempts(expires_at);
CREATE TABLE IF NOT EXISTS campus_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school TEXT NOT NULL,
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    kind TEXT NOT NULL,
    day TEXT NOT NULL,
    body TEXT NOT NULL,
    parent INTEGER REFERENCES campus_entries(id),
    created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS campus_feed ON campus_entries(school,kind,id);
CREATE INDEX IF NOT EXISTS campus_author ON campus_entries(account_id,created);
CREATE INDEX IF NOT EXISTS campus_parent ON campus_entries(parent);
CREATE TABLE IF NOT EXISTS campus_listings (
    entry_id INTEGER PRIMARY KEY REFERENCES campus_entries(id),
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL,
    closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0,1))
);
CREATE TABLE IF NOT EXISTS campus_moderators (
    school TEXT NOT NULL,
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    PRIMARY KEY (school, account_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS campus_reports (
    entry_id INTEGER NOT NULL REFERENCES campus_entries(id),
    reporter INTEGER NOT NULL REFERENCES accounts(id),
    reason TEXT NOT NULL,
    created INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending',
    reviewer INTEGER REFERENCES accounts(id),
    reviewed INTEGER,
    PRIMARY KEY (entry_id, reporter)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS campus_report_rate ON campus_reports(reporter,created);
CREATE INDEX IF NOT EXISTS campus_report_queue ON campus_reports(state,entry_id);
CREATE VIEW IF NOT EXISTS visible_entries AS
    SELECT e.* FROM campus_entries e
    WHERE e.body!='' AND NOT EXISTS (
        SELECT 1 FROM campus_reports r WHERE r.entry_id=e.id AND r.state='hidden'
    );
CREATE TABLE IF NOT EXISTS planner_sections (
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    scope TEXT NOT NULL,
    section TEXT NOT NULL,
    revision INTEGER NOT NULL,
    items BLOB NOT NULL,
    PRIMARY KEY (account_id, scope, section)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS aid_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    school TEXT NOT NULL,
    account_id INTEGER REFERENCES accounts(id),
    category TEXT NOT NULL,
    campus TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    expires_on TEXT NOT NULL,
    solved INTEGER NOT NULL DEFAULT 0 CHECK(solved IN (0,1)),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','removed')),
    flags TEXT NOT NULL DEFAULT '',
    created INTEGER NOT NULL,
    fingerprint TEXT NOT NULL,
    is_sample INTEGER NOT NULL DEFAULT 0 CHECK(is_sample IN (0,1)),
    reviewed_by INTEGER REFERENCES accounts(id),
    reviewed_at INTEGER,
    review_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS aid_feed ON aid_posts(school,status,category,id);
CREATE INDEX IF NOT EXISTS aid_author ON aid_posts(account_id,created);
CREATE TABLE IF NOT EXISTS aid_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL REFERENCES aid_posts(id),
    moderator_id INTEGER NOT NULL REFERENCES accounts(id),
    action TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    flags TEXT NOT NULL DEFAULT '',
    created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS aid_review_post ON aid_reviews(post_id,id);
CREATE TABLE IF NOT EXISTS aid_reports (
    post_id INTEGER NOT NULL REFERENCES aid_posts(id),
    reporter INTEGER NOT NULL REFERENCES accounts(id),
    reason TEXT NOT NULL,
    created INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending',
    reviewer INTEGER REFERENCES accounts(id),
    reviewed INTEGER,
    PRIMARY KEY (post_id, reporter)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS aid_report_rate ON aid_reports(reporter,created);
