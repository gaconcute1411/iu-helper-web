// app/db.js — Yêu cầu Node >= 22.13 (node:sqlite không cần cờ)
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const STATES = Object.freeze([
  'awaiting_payment',
  'queued',
  'running',
  'awaiting_review',
  'done',
  'needs_attention',
  'resolved',
  'cancelled',
]);

const PAY = Object.freeze(['unpaid', 'paid', 'free', 'refunded']);

// Các trường ánh xạ vào cột bảng orders và payments (không đưa vào payload_json)
const ORDER_COLUMN_KEYS = new Set([
  'id',
  'userId',
  'kind',
  'studentCode',
  'source',
  'status',
  'scheduledAt',
  'invite',
  'lookupHash',
  'createdAt',
  'updatedAt',
  'finishedAt',
]);

const PAYMENT_KEYS = new Set([
  'price',
  'payStatus',
  'paidAmount',
  'payMethod',
  'paidAt',
  'payNote',
]);

const MIGRATION_1_SQL = `
CREATE TABLE users (
  id             TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash  TEXT NOT NULL,
  password_salt  TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'student'
                 CHECK (role IN ('student', 'supporter', 'admin')),
  status         TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active', 'disabled')),
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash     TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ip_address     TEXT,
  user_agent     TEXT,
  expires_at     INTEGER NOT NULL,
  created_at     INTEGER NOT NULL,
  revoked_at     INTEGER
);
CREATE INDEX idx_sessions_user_id    ON sessions(user_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE programs (
  id                TEXT PRIMARY KEY,
  major_code        TEXT NOT NULL,
  major_name        TEXT NOT NULL,
  cohort            TEXT NOT NULL CHECK (cohort IN ('K23', 'K24', 'K25', 'K26')),
  track             TEXT NOT NULL CHECK (track IN ('domestic', 'joint')),
  class_code        TEXT,
  curriculum_status TEXT NOT NULL DEFAULT 'unverified'
                    CHECK (curriculum_status IN ('verified', 'unverified')),
  source_url        TEXT,
  source_note       TEXT,
  UNIQUE (major_code, cohort, track)
);
CREATE INDEX idx_programs_class_code ON programs(class_code);

CREATE TABLE student_profiles (
  user_id         TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  program_id      TEXT NOT NULL REFERENCES programs(id) ON DELETE RESTRICT,
  student_code    TEXT,
  onboarding_done INTEGER NOT NULL DEFAULT 0 CHECK (onboarding_done IN (0, 1)),
  updated_at      INTEGER NOT NULL
);
CREATE INDEX idx_profiles_program_id ON student_profiles(program_id);

CREATE TABLE courses (
  code        TEXT PRIMARY KEY,
  name_vi     TEXT NOT NULL,
  name_en     TEXT,
  credits     INTEGER NOT NULL CHECK (credits > 0 AND credits <= 15),
  course_type TEXT CHECK (course_type IN ('general', 'foundation', 'major', 'elective', 'thesis'))
);

CREATE TABLE curriculum_items (
  program_id       TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  course_code      TEXT NOT NULL REFERENCES courses(code) ON DELETE RESTRICT,
  recommended_term INTEGER NOT NULL CHECK (recommended_term BETWEEN 1 AND 12),
  requirement_type TEXT NOT NULL CHECK (requirement_type IN ('mandatory', 'elective')),
  elective_group   TEXT,
  PRIMARY KEY (program_id, course_code)
);
CREATE INDEX idx_curr_program_term ON curriculum_items(program_id, recommended_term);

CREATE TABLE prerequisites (
  course_code        TEXT NOT NULL REFERENCES courses(code) ON DELETE CASCADE,
  prereq_course_code TEXT NOT NULL REFERENCES courses(code) ON DELETE RESTRICT,
  relation_type      TEXT NOT NULL DEFAULT 'prerequisite'
                     CHECK (relation_type IN ('prerequisite', 'corequisite')),
  PRIMARY KEY (course_code, prereq_course_code),
  CHECK (course_code <> prereq_course_code)
);

CREATE TABLE invites (
  code       TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('register', 'survey', 'any')),
  note       TEXT,
  price      INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
  paid       INTEGER NOT NULL DEFAULT 0 CHECK (paid IN (0, 1)),
  method     TEXT,
  created_at INTEGER NOT NULL,
  used_at    INTEGER,
  order_id   TEXT REFERENCES orders(id) ON DELETE SET NULL
);
CREATE INDEX idx_invites_order_id ON invites(order_id);

CREATE TABLE orders (
  id           TEXT PRIMARY KEY,
  user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('register', 'survey')),
  student_code TEXT,
  source       TEXT NOT NULL CHECK (source IN ('web', 'manual')),
  status       TEXT NOT NULL
               CHECK (status IN (
                 'awaiting_payment', 'queued', 'running', 'awaiting_review',
                 'done', 'needs_attention', 'resolved', 'cancelled'
               )),
  scheduled_at INTEGER,
  invite_code  TEXT REFERENCES invites(code) ON DELETE SET NULL,
  lookup_hash  TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  finished_at  INTEGER
);
CREATE INDEX idx_orders_user_id      ON orders(user_id);
CREATE INDEX idx_orders_status       ON orders(status);
CREATE INDEX idx_orders_student_code ON orders(student_code);
CREATE INDEX idx_orders_scheduled_at ON orders(scheduled_at);
CREATE INDEX idx_orders_created_at   ON orders(created_at);

CREATE TABLE payments (
  id          TEXT PRIMARY KEY,
  order_id    TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  price       INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
  pay_status  TEXT NOT NULL DEFAULT 'unpaid'
              CHECK (pay_status IN ('unpaid', 'paid', 'free', 'refunded')),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  pay_method  TEXT,
  pay_note    TEXT,
  paid_at     INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_payments_pay_status ON payments(pay_status);

CREATE TABLE ledger_entries (
  id         TEXT PRIMARY KEY,
  at         INTEGER NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('in', 'out')),
  amount     INTEGER NOT NULL CHECK (amount > 0),
  category   TEXT,
  note       TEXT,
  method     TEXT,
  ref        TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_ledger_at   ON ledger_entries(at);
CREATE INDEX idx_ledger_type ON ledger_entries(type);
CREATE INDEX idx_ledger_ref  ON ledger_entries(ref);
`;

const BANK_TX_MAX = 5000;

const MIGRATION_2_SQL = `
CREATE TABLE bank_transactions (
  tx_id      TEXT PRIMARY KEY,
  provider   TEXT NOT NULL,
  at         INTEGER NOT NULL,
  amount     INTEGER NOT NULL,
  content    TEXT,
  order_id   TEXT,
  status     TEXT NOT NULL,
  note       TEXT,
  created_at INTEGER NOT NULL,
  handled_at INTEGER
);
CREATE INDEX idx_bank_tx_created_at ON bank_transactions(created_at);
CREATE INDEX idx_bank_tx_status     ON bank_transactions(status);
`;

const MIGRATIONS = [
  { version: 1, sql: MIGRATION_1_SQL },
  { version: 2, sql: MIGRATION_2_SQL },
];

function toNullableInt(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function toNonNegInt(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : fallback;
}

function toNullableStr(val) {
  if (val === null || val === undefined) return null;
  const s = String(val);
  return s === '' ? null : s;
}

const txDepth = new WeakMap();

function runInTransaction(db, fn) {
  const depth = txDepth.get(db) || 0;
  const sp = `sp_${depth}`;
  db.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`);
  txDepth.set(db, depth + 1);
  try {
    const result = fn();
    db.exec(depth === 0 ? 'COMMIT' : `RELEASE SAVEPOINT ${sp}`);
    return result;
  } catch (err) {
    try {
      if (depth === 0) {
        db.exec('ROLLBACK');
      } else {
        db.exec(`ROLLBACK TO SAVEPOINT ${sp}; RELEASE SAVEPOINT ${sp}`);
      }
    } catch (_) {
      // ignore rollback error
    }
    throw err;
  } finally {
    if (depth === 0) txDepth.delete(db);
    else txDepth.set(db, depth);
  }
}

function applyMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version)
  );
  const insertMig = db.prepare(
    'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)'
  );

  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    runInTransaction(db, () => {
      db.exec(m.sql);
      insertMig.run(m.version, Date.now());
    });
  }
}

function openDb(dataDir) {
  const isMemory = dataDir === ':memory:';
  let dbPath = ':memory:';
  if (!isMemory) {
    fs.mkdirSync(dataDir, { recursive: true });
    dbPath = path.join(dataDir, 'iu-helper.db');
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  applyMigrations(db);
  return db;
}

function orderToRow(order) {
  const now = Date.now();
  const createdAt = toNullableInt(order.createdAt) ?? now;
  const updatedAt = toNullableInt(order.updatedAt) ?? createdAt;

  const payload = {};
  for (const [k, v] of Object.entries(order)) {
    if (!ORDER_COLUMN_KEYS.has(k) && !PAYMENT_KEYS.has(k)) {
      payload[k] = v;
    }
  }

  const inviteCode = toNullableStr(order.invite);

  const orderRow = {
    id: String(order.id),
    user_id: toNullableStr(order.userId),
    kind: order.kind || 'register',
    student_code: toNullableStr(order.studentCode),
    source: order.source || 'web',
    status: order.status || 'awaiting_payment',
    scheduled_at: toNullableInt(order.scheduledAt),
    invite_code: inviteCode,
    lookup_hash: order.lookupHash == null ? '' : String(order.lookupHash),
    payload_json: JSON.stringify(payload),
    created_at: createdAt,
    updated_at: updatedAt,
    finished_at: toNullableInt(order.finishedAt),
  };

  const paymentRow = {
    id: `pay_${orderRow.id}`,
    order_id: orderRow.id,
    price: toNonNegInt(order.price, 0),
    pay_status: PAY.includes(order.payStatus) ? order.payStatus : 'unpaid',
    paid_amount: toNonNegInt(order.paidAmount, 0),
    pay_method: toNullableStr(order.payMethod),
    pay_note: toNullableStr(order.payNote),
    paid_at: toNullableInt(order.paidAt),
    created_at: createdAt,
    updated_at: updatedAt,
  };

  return { orderRow, paymentRow };
}

function rowToOrder(orderRow, paymentRow) {
  if (!orderRow) return null;

  let payload = {};
  if (orderRow.payload_json) {
    try {
      const parsed = JSON.parse(orderRow.payload_json);
      if (parsed && typeof parsed === 'object') payload = parsed;
    } catch (_) {
      payload = {};
    }
  }

  const pay = paymentRow || {};

  const out = {
    ...payload,
    id: orderRow.id,
    kind: orderRow.kind,
    studentCode: orderRow.student_code ?? '',
    source: orderRow.source,
    status: orderRow.status,
    scheduledAt: orderRow.scheduled_at ?? null,
    invite: orderRow.invite_code ?? '',
    lookupHash: orderRow.lookup_hash ?? '',
    createdAt: orderRow.created_at,
    updatedAt: orderRow.updated_at,
    finishedAt: orderRow.finished_at ?? null,
    price: pay.price ?? 0,
    payStatus: pay.pay_status ?? 'unpaid',
    paidAmount: pay.paid_amount ?? 0,
    payMethod: pay.pay_method ?? '',
    paidAt: pay.paid_at ?? null,
    payNote: pay.pay_note ?? '',
  };

  if (orderRow.user_id !== null && orderRow.user_id !== undefined) {
    out.userId = orderRow.user_id;
  }

  return out;
}

function rowToInvite(row) {
  if (!row) return null;
  return {
    code: row.code,
    kind: row.kind,
    note: row.note ?? '',
    price: row.price ?? 0,
    paid: Boolean(row.paid),
    method: row.method ?? '',
    createdAt: row.created_at,
    usedAt: row.used_at ?? null,
    orderId: row.order_id ?? null,
  };
}

function rowToLedger(row) {
  if (!row) return null;
  return {
    id: row.id,
    at: row.at,
    type: row.type,
    amount: row.amount,
    category: row.category ?? '',
    note: row.note ?? '',
    method: row.method ?? '',
    ref: row.ref ?? '',
    createdAt: row.created_at,
  };
}

function readJsonList(filePath, fallbackKey) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object') {
    if (fallbackKey && Array.isArray(parsed[fallbackKey])) return parsed[fallbackKey];
    if (Array.isArray(parsed.items)) return parsed.items;
    return Object.values(parsed);
  }
  return [];
}

function migrateFromJson(db, dataDir) {
  const counts = {
    invites: 0,
    orders: 0,
    payments: 0,
    invitesLinked: 0,
    ledger: 0,
    bankTx: 0,
  };

  const invitesList = readJsonList(path.join(dataDir, 'invites.json'), 'invites');
  const ordersList = readJsonList(path.join(dataDir, 'orders.json'), 'orders');
  const ledgerList = readJsonList(path.join(dataDir, 'ledger.json'), 'entries');
  const bankTxList = readJsonList(path.join(dataDir, 'bank-tx.json'), 'transactions');

  const insertInviteStmt = db.prepare(`
    INSERT OR IGNORE INTO invites (
      code, kind, note, price, paid, method, created_at, used_at, order_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `);

  const hasInviteStmt = db.prepare('SELECT 1 FROM invites WHERE code = ?');
  const hasOrderStmt = db.prepare('SELECT 1 FROM orders WHERE id = ?');

  const insertOrderStmt = db.prepare(`
    INSERT OR IGNORE INTO orders (
      id, user_id, kind, student_code, source, status,
      scheduled_at, invite_code, lookup_hash, payload_json,
      created_at, updated_at, finished_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertPaymentStmt = db.prepare(`
    INSERT OR IGNORE INTO payments (
      id, order_id, price, pay_status, paid_amount,
      pay_method, pay_note, paid_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const linkInviteStmt = db.prepare(`
    UPDATE invites SET order_id = ? WHERE code = ? AND order_id IS NULL
  `);

  const insertLedgerStmt = db.prepare(`
    INSERT OR IGNORE INTO ledger_entries (
      id, at, type, amount, category, note, method, ref, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertBankTxStmt = db.prepare(`
    INSERT OR IGNORE INTO bank_transactions (
      tx_id, provider, at, amount, content,
      order_id, status, note, created_at, handled_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  runInTransaction(db, () => {
    const now = Date.now();

    // Bước 1: invites.json -> invites (tạm để order_id = NULL)
    for (const inv of invitesList) {
      if (!inv || !inv.code) continue;
      const kind = ['register', 'survey', 'any'].includes(inv.kind) ? inv.kind : 'any';
      const res = insertInviteStmt.run(
        String(inv.code),
        kind,
        toNullableStr(inv.note),
        toNonNegInt(inv.price, 0),
        inv.paid ? 1 : 0,
        toNullableStr(inv.method),
        toNullableInt(inv.createdAt) ?? now,
        toNullableInt(inv.usedAt)
      );
      counts.invites += res.changes;
    }

    // Bước 2: orders.json -> orders + payments
    for (const ord of ordersList) {
      if (!ord || !ord.id) continue;
      const { orderRow, paymentRow } = orderToRow(ord);

      // Chỉ gắn invite_code nếu mã tồn tại trong bảng invites
      if (orderRow.invite_code && !hasInviteStmt.get(orderRow.invite_code)) {
        orderRow.invite_code = null;
      }

      const ordRes = insertOrderStmt.run(
        orderRow.id,
        orderRow.user_id,
        orderRow.kind,
        orderRow.student_code,
        orderRow.source,
        orderRow.status,
        orderRow.scheduled_at,
        orderRow.invite_code,
        orderRow.lookup_hash,
        orderRow.payload_json,
        orderRow.created_at,
        orderRow.updated_at,
        orderRow.finished_at
      );
      counts.orders += ordRes.changes;

      const payRes = insertPaymentStmt.run(
        paymentRow.id,
        paymentRow.order_id,
        paymentRow.price,
        paymentRow.pay_status,
        paymentRow.paid_amount,
        paymentRow.pay_method,
        paymentRow.pay_note,
        paymentRow.paid_at,
        paymentRow.created_at,
        paymentRow.updated_at
      );
      counts.payments += payRes.changes;
    }

    // Bước 3: Cập nhật ngược invites.order_id
    for (const inv of invitesList) {
      if (!inv || !inv.code || !inv.orderId) continue;
      const orderId = String(inv.orderId);
      if (!hasOrderStmt.get(orderId)) continue;
      const res = linkInviteStmt.run(orderId, String(inv.code));
      counts.invitesLinked += res.changes;
    }

    // Bước 4: ledger.json -> ledger_entries
    for (const entry of ledgerList) {
      if (!entry || !entry.id) continue;
      const type = entry.type === 'out' ? 'out' : 'in';
      const amount = toNonNegInt(entry.amount, 0);
      if (amount <= 0) continue;
      const at = toNullableInt(entry.at) ?? now;
      const createdAt = toNullableInt(entry.createdAt) ?? at;

      const res = insertLedgerStmt.run(
        String(entry.id),
        at,
        type,
        amount,
        toNullableStr(entry.category),
        toNullableStr(entry.note),
        toNullableStr(entry.method),
        toNullableStr(entry.ref),
        createdAt
      );
      counts.ledger += res.changes;
    }

    // Bước 5: bank-tx.json -> bank_transactions
    for (const tx of bankTxList) {
      if (!tx || !tx.txId) continue;
      const at = toNullableInt(tx.at) ?? now;
      const createdAt = toNullableInt(tx.createdAt) ?? at;
      const amount = Number.isFinite(Number(tx.amount)) ? Math.trunc(Number(tx.amount)) : 0;

      const res = insertBankTxStmt.run(
        String(tx.txId),
        tx.provider ? String(tx.provider) : 'Khác',
        at,
        amount,
        tx.content == null ? '' : String(tx.content),
        toNullableStr(tx.orderId),
        tx.status ? String(tx.status) : 'unmatched',
        tx.note == null ? '' : String(tx.note),
        createdAt,
        toNullableInt(tx.handledAt)
      );
      counts.bankTx += res.changes;
    }
  });

  return counts;
}

// ============================================================
// ORDERS + PAYMENTS
// ============================================================

const ORDER_JOIN_SELECT = `
  SELECT
    o.id            AS o_id,
    o.user_id       AS o_user_id,
    o.kind          AS o_kind,
    o.student_code  AS o_student_code,
    o.source        AS o_source,
    o.status        AS o_status,
    o.scheduled_at  AS o_scheduled_at,
    o.invite_code   AS o_invite_code,
    o.lookup_hash   AS o_lookup_hash,
    o.payload_json  AS o_payload_json,
    o.created_at    AS o_created_at,
    o.updated_at    AS o_updated_at,
    o.finished_at   AS o_finished_at,
    p.id            AS p_id,
    p.order_id      AS p_order_id,
    p.price         AS p_price,
    p.pay_status    AS p_pay_status,
    p.paid_amount   AS p_paid_amount,
    p.pay_method    AS p_pay_method,
    p.pay_note      AS p_pay_note,
    p.paid_at       AS p_paid_at,
    p.created_at    AS p_created_at,
    p.updated_at    AS p_updated_at
  FROM orders o
  LEFT JOIN payments p ON p.order_id = o.id
`;

function joinedRowToOrder(row) {
  if (!row) return null;
  const orderRow = {
    id: row.o_id,
    user_id: row.o_user_id,
    kind: row.o_kind,
    student_code: row.o_student_code,
    source: row.o_source,
    status: row.o_status,
    scheduled_at: row.o_scheduled_at,
    invite_code: row.o_invite_code,
    lookup_hash: row.o_lookup_hash,
    payload_json: row.o_payload_json,
    created_at: row.o_created_at,
    updated_at: row.o_updated_at,
    finished_at: row.o_finished_at,
  };
  const paymentRow = row.p_id
    ? {
        id: row.p_id,
        order_id: row.p_order_id,
        price: row.p_price,
        pay_status: row.p_pay_status,
        paid_amount: row.p_paid_amount,
        pay_method: row.p_pay_method,
        pay_note: row.p_pay_note,
        paid_at: row.p_paid_at,
        created_at: row.p_created_at,
        updated_at: row.p_updated_at,
      }
    : null;
  return rowToOrder(orderRow, paymentRow);
}

function getOrder(db, id) {
  const row = db
    .prepare(`${ORDER_JOIN_SELECT} WHERE o.id = ?`)
    .get(String(id));
  return joinedRowToOrder(row);
}

function listOrders(db, filter = {}) {
  const where = [];
  const params = [];
  const postFilter = [];

  for (const [k, v] of Object.entries(filter)) {
    if (k === 'limit' || k === 'offset') continue;

    if (k === 'q') {
      if (v) {
        const like = `%${String(v)}%`;
        where.push('(o.id LIKE ? OR o.student_code LIKE ? OR o.invite_code LIKE ? OR o.payload_json LIKE ?)');
        params.push(like, like, like, like);
      }
      continue;
    }

    if (k === 'status' && Array.isArray(v)) {
      if (v.length === 0) return [];
      const placeholders = v.map(() => '?').join(', ');
      where.push(`o.status IN (${placeholders})`);
      params.push(...v.map(String));
      continue;
    }

    // Đẩy các cột có chỉ mục xuống SQL khi giá trị là chuỗi/số khác rỗng;
    // các khoá khác (hoặc giá trị null / '') giữ lại lọc bằng === trên object kết quả.
    if (k === 'status' && typeof v === 'string' && v !== '') {
      where.push('o.status = ?');
      params.push(v);
    } else if (k === 'kind' && typeof v === 'string' && v !== '') {
      where.push('o.kind = ?');
      params.push(v);
    } else if (k === 'source' && typeof v === 'string' && v !== '') {
      where.push('o.source = ?');
      params.push(v);
    } else if (k === 'studentCode' && typeof v === 'string' && v !== '') {
      where.push('o.student_code = ?');
      params.push(v);
    } else if (k === 'userId' && typeof v === 'string' && v !== '') {
      where.push('o.user_id = ?');
      params.push(v);
    } else if (k === 'payStatus' && typeof v === 'string' && v !== '') {
      where.push('p.pay_status = ?');
      params.push(v);
    } else if (k === 'invite' && typeof v === 'string' && v !== '') {
      where.push('o.invite_code = ?');
      params.push(v);
    } else {
      postFilter.push([k, v]);
    }
  }

  let sql = ORDER_JOIN_SELECT;
  if (where.length > 0) {
    sql += ` WHERE ${where.join(' AND ')}`;
  }
  sql += ' ORDER BY o.created_at ASC, o.rowid ASC';

  const hasPaging = Number.isInteger(filter.limit) && filter.limit > 0;
  if (hasPaging && postFilter.length === 0) {
    sql += ' LIMIT ?';
    params.push(filter.limit);
    if (Number.isInteger(filter.offset) && filter.offset >= 0) {
      sql += ' OFFSET ?';
      params.push(filter.offset);
    }
  }

  let rows = db.prepare(sql).all(...params).map(joinedRowToOrder);

  if (postFilter.length > 0) {
    rows = rows.filter((o) => postFilter.every(([k, v]) => o[k] === v));
    if (hasPaging) {
      const start = Number.isInteger(filter.offset) && filter.offset >= 0 ? filter.offset : 0;
      rows = rows.slice(start, start + filter.limit);
    }
  }

  return rows;
}

function insertOrder(db, order) {
  const { orderRow, paymentRow } = orderToRow(order);

  runInTransaction(db, () => {
    db.prepare(`
      INSERT INTO orders (
        id, user_id, kind, student_code, source, status,
        scheduled_at, invite_code, lookup_hash, payload_json,
        created_at, updated_at, finished_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderRow.id,
      orderRow.user_id,
      orderRow.kind,
      orderRow.student_code,
      orderRow.source,
      orderRow.status,
      orderRow.scheduled_at,
      orderRow.invite_code,
      orderRow.lookup_hash,
      orderRow.payload_json,
      orderRow.created_at,
      orderRow.updated_at,
      orderRow.finished_at
    );

    db.prepare(`
      INSERT INTO payments (
        id, order_id, price, pay_status, paid_amount,
        pay_method, pay_note, paid_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      paymentRow.id,
      paymentRow.order_id,
      paymentRow.price,
      paymentRow.pay_status,
      paymentRow.paid_amount,
      paymentRow.pay_method,
      paymentRow.pay_note,
      paymentRow.paid_at,
      paymentRow.created_at,
      paymentRow.updated_at
    );
  });

  return rowToOrder(orderRow, paymentRow);
}

function updateOrder(db, id, patch) {
  const existing = getOrder(db, id);
  if (!existing) return null;

  const merged = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: Number.isSafeInteger(patch.createdAt) ? patch.createdAt : existing.createdAt,   // như kho JSON cũ: cho phép sửa (kiểm thử dùng để giả đơn cũ)
    updatedAt: patch.updatedAt !== undefined ? patch.updatedAt : Date.now(),
  };

  const { orderRow, paymentRow } = orderToRow(merged);
  const touchesPayment = Object.keys(patch).some((k) => PAYMENT_KEYS.has(k));

  runInTransaction(db, () => {
    db.prepare(`
      UPDATE orders SET
        user_id      = ?,
        kind         = ?,
        student_code = ?,
        source       = ?,
        status       = ?,
        scheduled_at = ?,
        invite_code  = ?,
        lookup_hash  = ?,
        payload_json = ?,
        created_at   = ?,
        updated_at   = ?,
        finished_at  = ?
      WHERE id = ?
    `).run(
      orderRow.user_id,
      orderRow.kind,
      orderRow.student_code,
      orderRow.source,
      orderRow.status,
      orderRow.scheduled_at,
      orderRow.invite_code,
      orderRow.lookup_hash,
      orderRow.payload_json,
      orderRow.created_at,
      orderRow.updated_at,
      orderRow.finished_at,
      orderRow.id
    );

    if (touchesPayment) {
      const updated = db.prepare(`
        UPDATE payments SET
          price       = ?,
          pay_status  = ?,
          paid_amount = ?,
          pay_method  = ?,
          pay_note    = ?,
          paid_at     = ?,
          updated_at  = ?
        WHERE order_id = ?
      `).run(
        paymentRow.price,
        paymentRow.pay_status,
        paymentRow.paid_amount,
        paymentRow.pay_method,
        paymentRow.pay_note,
        paymentRow.paid_at,
        paymentRow.updated_at,
        orderRow.id
      );

      if (updated.changes === 0) {
        db.prepare(`
          INSERT INTO payments (
            id, order_id, price, pay_status, paid_amount,
            pay_method, pay_note, paid_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          paymentRow.id,
          paymentRow.order_id,
          paymentRow.price,
          paymentRow.pay_status,
          paymentRow.paid_amount,
          paymentRow.pay_method,
          paymentRow.pay_note,
          paymentRow.paid_at,
          paymentRow.created_at,
          paymentRow.updated_at
        );
      }
    }
  });

  return rowToOrder(orderRow, paymentRow);
}

// ============================================================
// INVITES
// ============================================================

function getInvite(db, code) {
  const row = db
    .prepare('SELECT * FROM invites WHERE code = ?')
    .get(String(code));
  return rowToInvite(row);
}

function listInvites(db, filter = {}) {
  const where = [];
  const params = [];

  if (filter.kind) {
    where.push('kind = ?');
    params.push(String(filter.kind));
  }
  if (filter.unusedOnly) {
    where.push('used_at IS NULL');
  }
  if (typeof filter.paid === 'boolean') {
    where.push('paid = ?');
    params.push(filter.paid ? 1 : 0);
  }

  let sql = 'SELECT * FROM invites';
  if (where.length > 0) {
    sql += ` WHERE ${where.join(' AND ')}`;
  }
  sql += ' ORDER BY created_at ASC, rowid ASC';

  if (Number.isInteger(filter.limit) && filter.limit > 0) {
    sql += ' LIMIT ?';
    params.push(filter.limit);
  }

  return db.prepare(sql).all(...params).map(rowToInvite);
}

function insertInvites(db, invites) {
  const list = Array.isArray(invites) ? invites : [invites];
  const stmt = db.prepare(`
    INSERT INTO invites (
      code, kind, note, price, paid, method, created_at, used_at, order_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = Date.now();
  runInTransaction(db, () => {
    for (const inv of list) {
      stmt.run(
        String(inv.code),
        inv.kind || 'any',
        toNullableStr(inv.note),
        toNonNegInt(inv.price, 0),
        inv.paid ? 1 : 0,
        toNullableStr(inv.method),
        toNullableInt(inv.createdAt) ?? now,
        toNullableInt(inv.usedAt),
        toNullableStr(inv.orderId)
      );
    }
  });

  return list.map((inv) => getInvite(db, inv.code));
}

function updateInvite(db, code, patch) {
  const existing = getInvite(db, code);
  if (!existing) return null;

  const merged = { ...existing, ...patch, code: existing.code };
  db.prepare(`
    UPDATE invites SET
      kind     = ?,
      note     = ?,
      price    = ?,
      paid     = ?,
      method   = ?,
      used_at  = ?,
      order_id = ?
    WHERE code = ?
  `).run(
    merged.kind,
    toNullableStr(merged.note),
    toNonNegInt(merged.price, 0),
    merged.paid ? 1 : 0,
    toNullableStr(merged.method),
    toNullableInt(merged.usedAt),
    toNullableStr(merged.orderId),
    existing.code
  );

  return getInvite(db, existing.code);
}

function markInviteUsed(db, code, orderId, usedAt = Date.now()) {
  const res = db.prepare(`
    UPDATE invites
    SET used_at = ?, order_id = ?
    WHERE code = ? AND used_at IS NULL
  `).run(toNullableInt(usedAt) ?? Date.now(), toNullableStr(orderId), String(code));

  return res.changes > 0 ? getInvite(db, code) : null;
}

function deleteInvite(db, code) {
  const res = db.prepare('DELETE FROM invites WHERE code = ?').run(String(code));
  return res.changes > 0;
}

// ============================================================
// LEDGER
// ============================================================

function insertLedger(db, entry) {
  const now = Date.now();
  const at = toNullableInt(entry.at) ?? now;
  const createdAt = toNullableInt(entry.createdAt) ?? now;

  db.prepare(`
    INSERT INTO ledger_entries (
      id, at, type, amount, category, note, method, ref, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(entry.id),
    at,
    entry.type,
    toNonNegInt(entry.amount, 0),
    toNullableStr(entry.category),
    toNullableStr(entry.note),
    toNullableStr(entry.method),
    toNullableStr(entry.ref),
    createdAt
  );

  const row = db.prepare('SELECT * FROM ledger_entries WHERE id = ?').get(String(entry.id));
  return rowToLedger(row);
}

function listLedger(db, filter = {}) {
  const where = [];
  const params = [];

  if (filter.type) {
    where.push('type = ?');
    params.push(String(filter.type));
  }
  if (filter.category) {
    where.push('category = ?');
    params.push(String(filter.category));
  }
  if (filter.ref) {
    where.push('ref = ?');
    params.push(String(filter.ref));
  }
  if (filter.from !== undefined && filter.from !== null) {
    where.push('at >= ?');
    params.push(toNullableInt(filter.from));
  }
  if (filter.to !== undefined && filter.to !== null) {
    where.push('at <= ?');
    params.push(toNullableInt(filter.to));
  }

  let sql = 'SELECT * FROM ledger_entries';
  if (where.length > 0) {
    sql += ` WHERE ${where.join(' AND ')}`;
  }
  sql += ' ORDER BY created_at ASC, rowid ASC';

  if (Number.isInteger(filter.limit) && filter.limit > 0) {
    sql += ' LIMIT ?';
    params.push(filter.limit);
  }

  return db.prepare(sql).all(...params).map(rowToLedger);
}

function deleteLedger(db, id) {
  const res = db.prepare('DELETE FROM ledger_entries WHERE id = ?').run(String(id));
  return res.changes > 0;
}

// ============================================================
// BANK TRANSACTIONS
// ============================================================

function rowToBankTx(row) {
  if (!row) return null;
  return {
    txId: row.tx_id,
    provider: row.provider,
    at: row.at,
    amount: row.amount,
    content: row.content ?? '',
    orderId: row.order_id ?? null,
    status: row.status,
    note: row.note ?? '',
    createdAt: row.created_at,
    handledAt: row.handled_at ?? null,
  };
}

function hasBankTx(db, txId) {
  const row = db
    .prepare('SELECT 1 FROM bank_transactions WHERE tx_id = ?')
    .get(String(txId));
  return Boolean(row);
}

function insertBankTx(db, tx, maxRows = BANK_TX_MAX) {
  const now = Date.now();
  const at = toNullableInt(tx.at) ?? now;
  const createdAt = toNullableInt(tx.createdAt) ?? now;
  const amount = Number.isFinite(Number(tx.amount)) ? Math.trunc(Number(tx.amount)) : 0;
  const txId = String(tx.txId);

  return runInTransaction(db, () => {
    db.prepare(`
      INSERT INTO bank_transactions (
        tx_id, provider, at, amount, content,
        order_id, status, note, created_at, handled_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      txId,
      tx.provider ? String(tx.provider) : 'Khác',
      at,
      amount,
      tx.content == null ? '' : String(tx.content),
      toNullableStr(tx.orderId),
      String(tx.status),
      tx.note == null ? '' : String(tx.note),
      createdAt,
      toNullableInt(tx.handledAt)
    );

    const limit = Number.isInteger(maxRows) && maxRows > 0 ? maxRows : BANK_TX_MAX;
    const total = db.prepare('SELECT COUNT(*) AS c FROM bank_transactions').get().c;
    if (total > limit) {
      db.prepare(`
        DELETE FROM bank_transactions
        WHERE rowid IN (
          SELECT rowid FROM bank_transactions
          ORDER BY created_at ASC, rowid ASC
          LIMIT ?
        )
      `).run(total - limit);
    }

    const row = db.prepare('SELECT * FROM bank_transactions WHERE tx_id = ?').get(txId);
    return rowToBankTx(row);
  });
}

function updateBankTx(db, txId, patch = {}) {
  const key = String(txId);
  const existingRow = db.prepare('SELECT * FROM bank_transactions WHERE tx_id = ?').get(key);
  if (!existingRow) return null;
  const existing = rowToBankTx(existingRow);

  const nextStatus = patch.status !== undefined && patch.status !== null
    ? String(patch.status)
    : existing.status;
  const nextNote = typeof patch.note === 'string'
    ? patch.note
    : existing.note;
  const nextOrderId = patch.orderId !== undefined && patch.orderId !== null
    ? toNullableStr(patch.orderId)
    : existing.orderId;
  const nextHandledAt = patch.handledAt !== undefined && patch.handledAt !== null
    ? toNullableInt(patch.handledAt)
    : existing.handledAt;

  db.prepare(`
    UPDATE bank_transactions
    SET status = ?, note = ?, order_id = ?, handled_at = ?
    WHERE tx_id = ?
  `).run(nextStatus, nextNote, nextOrderId, nextHandledAt, key);

  const updated = db.prepare('SELECT * FROM bank_transactions WHERE tx_id = ?').get(key);
  return rowToBankTx(updated);
}

function listBankTx(db) {
  return db
    .prepare('SELECT * FROM bank_transactions ORDER BY created_at ASC, rowid ASC')
    .all()
    .map(rowToBankTx);
}

module.exports = {
  STATES,
  PAY,
  MIGRATIONS,
  openDb,
  applyMigrations,
  runInTransaction,
  migrateFromJson,
  orderToRow,
  rowToOrder,
  getOrder,
  listOrders,
  insertOrder,
  updateOrder,
  getInvite,
  listInvites,
  insertInvites,
  updateInvite,
  markInviteUsed,
  deleteInvite,
  insertLedger,
  listLedger,
  deleteLedger,
  BANK_TX_MAX,
  hasBankTx,
  insertBankTx,
  updateBankTx,
  listBankTx,
};
