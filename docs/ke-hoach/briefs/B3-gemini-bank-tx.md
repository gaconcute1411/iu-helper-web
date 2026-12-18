Phần tiếp theo (nhỏ thôi): bạn mình vừa gộp tính năng tự nhận tiền chuyển khoản (webhook SePay/Casso) vào main. Bản đó lưu giao dịch ngân hàng ra file data/bank-tx.json. Mình cần bạn chuyển phần này sang SQLite, khớp với app/db.js và app/store.js bạn viết lần trước. Không đổi gì phần khác.

1) app/db.js – thêm MIGRATION 2 (không sửa MIGRATION_1_SQL):
CREATE TABLE bank_transactions (
  tx_id TEXT PRIMARY KEY,          -- vd "sepay:123", "casso:456", "iuh:abc"
  provider TEXT NOT NULL,          -- 'SePay' | 'Casso' | 'Khác'
  at INTEGER NOT NULL,             -- ms
  amount INTEGER NOT NULL,
  content TEXT,
  order_id TEXT,                   -- KHÔNG đặt FOREIGN KEY (giao dịch chưa khớp có thể ghi mã đơn không tồn tại rồi để null)
  status TEXT NOT NULL,            -- 'unmatched' hoặc status mà _applyPayment trả về (không CHECK cứng)
  note TEXT,
  created_at INTEGER NOT NULL,
  handled_at INTEGER
);
+ index trên created_at và status. MIGRATIONS = [{version:1,...},{version:2, sql: MIGRATION_2_SQL}].

Thêm 4 hàm và export:
- hasBankTx(db, txId) → boolean
- insertBankTx(db, tx) → object camelCase {txId, provider, at, amount, content, orderId, status, note, createdAt, handledAt}. Sau khi chèn, nếu bảng > 5000 dòng thì xoá các dòng cũ nhất (theo created_at, rowid) để còn 5000 – giống bản JSON đang cắt còn 5000. Làm trong runInTransaction.
- updateBankTx(db, txId, patch) → object sau khi sửa, hoặc null nếu không có. Chỉ sửa status, note, orderId, handledAt; trường nào patch là undefined/null thì giữ nguyên (riêng note: undefined thì giữ, chuỗi thì ghi).
- listBankTx(db) → mảng, ORDER BY created_at ASC, rowid ASC (server.js gọi .reverse() để hiện mới nhất trước).

migrateFromJson: thêm bước 5 đọc data/bank-tx.json (mảng các object đúng dạng camelCase ở trên) → INSERT OR IGNORE vào bank_transactions, đếm vào counts.bankTx. Vẫn trong cùng transaction.

2) app/store.js – trong class OrderStore (bản SQLite của bạn):
- load(): điều kiện chuyển dữ liệu cũ thêm hasBankTxJson = fs.existsSync(this.#f('bank-tx.json')); nếu file có mà không phải mảng thì throw new Error('bank-tx.json hỏng.') (giống bản JSON).
- Thêm 4 method, GIỮ NGUYÊN kiểm tra đầu vào của bản JSON hiện tại trên main:
  hasBankTx(txId) { return dbMod.hasBankTx(this.#db, txId); }
  addBankTx(t) {
    const tx = { txId: str(t.txId, 80, { name: 'Mã GD' }), provider: str(t.provider, 20, { name: 'Nguồn' }), at: Number(t.at) || Date.now(), amount: Number(t.amount) || 0,
      content: str(t.content, 300, { name: 'Nội dung' }), orderId: t.orderId || null, status: t.status, note: str(t.note, 200, { name: 'Ghi chú' }), createdAt: Date.now(), handledAt: null };
    → ghi bằng dbMod.insertBankTx, trả structuredClone
  }
  updateBankTx(txId, patch) { bản JSON: status: patch.status ?? t.status, note: patch.note !== undefined ? str(patch.note, 200, { name: 'Ghi chú' }) : t.note, orderId: patch.orderId ?? t.orderId, handledAt: patch.handledAt ?? t.handledAt; trả null nếu không có }
  listBankTx() { return dbMod.listBankTx(this.#db); }
- Cấu hình payWebhookSecret (trong defaults/validateConfig phía trên class) đã có trên main, bạn không cần đụng.

Chỗ đang gọi (để bạn biết ngữ nghĩa, không cần sửa):
- chrome-orchestrator.js receiveBankPayment: if (store.hasBankTx(tx.txId)) return duplicate; … store.addBankTx({...tx, orderId, status, note})
- assignBankTx: store.listBankTx().find(x => x.txId === txId); store.updateBankTx(txId, { orderId, status, note })
- server.js: store.listBankTx().filter(t => t.status !== 'matched' && !t.handledAt); GET /api/banktx → listBankTx().reverse().slice(0,300); POST /api/banktx/handled → updateBankTx(txId, { handledAt: Date.now(), note })

3) tests/unit_db.js – thêm test (cùng kiểu test bạn viết lần trước):
- DB cũ chỉ có migration 1 → mở lại thì tự lên version 2, dữ liệu cũ còn nguyên.
- insert/has/update/list, update txId không có → null, chèn trùng txId → lỗi.
- note undefined giữ nguyên, handledAt được ghi.
- cắt còn 5000 (có thể test với số nhỏ hơn nếu bạn tách hằng số ra, ví dụ BANK_TX_MAX export ra để test).
- migrateFromJson đọc bank-tx.json (2 giao dịch: 1 matched có orderId, 1 unmatched orderId null).

Gửi lại cho mình: toàn bộ phần MIGRATION_2 + 4 hàm db.js + đoạn sửa migrateFromJson, các method mới/đoạn sửa trong store.js, và các test mới. Chỉ gửi phần thay đổi, ghi rõ chèn vào chỗ nào.
