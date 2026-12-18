# Quyết định của người điều phối (đăng ký hộ theo CTĐT)

Các quyết định đã đưa ra khi làm song song, để người kiểm tra cuối và chủ dự án xem lại. Mỗi dòng: quyết định — lý do — giá phải trả nếu sai.

## Quyết định
- Ruling: chạy song song theo yêu cầu người dùng ("song song với sub agent… kiểm tra lại bước cuối cho đỡ tốn") — mỗi việc một worktree/nhánh riêng (t2..t5), bỏ review từng việc, chỉ một review toàn nhánh ở cuối — vì người dùng yêu cầu tiết kiệm — nếu sai: lỗi phát hiện muộn hơn, sửa trong đợt sửa cuối.
- Ruling: GPT làm Việc 1 (iugen-parse) + Việc 8 (web khách) qua gói zip (không đẩy GitHub được: github_link_required) — tệp sở hữu tách rời, gộp bằng chép tệp.
- Ruling: Việc 3 viết kiểm thử vào tests/unit_cart.js (không phải unit_gio.js) để không đụng Việc 2 chạy song song.
- Ruling: CI (kiem-thu.yml), Chay-Kiem-Thu.cmd, tài liệu: controller cập nhật ở Việc 12, trợ lý không sửa.
- Ruling: mock CTĐT (Việc 5) dùng khung CTĐT từ ảnh nhưng cột "Đã học" giả lập, không MSSV/tên thật.
- Ruling: hợp đồng API chốt ở docs/superpowers/prompts/gpt-viec-1-8.md mục 5 (thêm so với plan Task 7: /api/info prices.course/improve + ctdtRead + cartPayMin + dailyCap; publicView thêm paidAmount, passwordHeld, payment.amount = còn phải trả, payment.total/received; /api/checkout trả cả order) — để GPT làm web song song — nếu sai: chỉnh một phía khi ghép.
- Ruling: final review = prompt docs/superpowers/prompts/kiem-tra-cuoi.md (người dùng có thể chạy bằng GPT cho đỡ tốn); cần tạo docs/superpowers/QUYET-DINH.md từ các dòng Ruling trước khi gửi gói kiểm tra.
- Ruling: Task 7 calls changeRegDate with its `check` callback for daily cap; never calls orchestrator methods from inside its own _serialize.
- Ruling: CTĐT read can reset a free slot the owner logged into for "Lấy danh sách lớp" → Task 9 adds a "giữ slot cho chủ" (orchestrator.reserveSlot) excluded from side jobs — cost if wrong: owner re-logs in.
- Ruling: collect timeout in orchestrator (60 s + 30 s/code) is too short when a code has no classes (extension 90 s × 3) or the owner logs in late (waitingLogin) → Task 9 fixes: pause clock while waitingLogin, budget per code ≥ 300 s — cost if wrong: owner reruns collect.
- Ruling: dispatch-time buildPlan can block event loop (iuGenerate has no step budget) → fix f1: optional maxSteps in iuGenerate (default unchanged) + buildPlan greedy fallback — cost if wrong: slower but non-blocking plan at 08:00.
- Ruling: Task 9 keeps existing POST /api/catalog parser; controller switches it to parseClassTableAny when GPT Task 1 merges.
- Ruling: Task 8 re-dispatched here (t8, opus) testing against the REAL server (no fake API); GPT's manual-review demo discarded — cost if wrong: none (not wired anywhere).
- Ruling: Task 1 integration (t1, sonnet): parser.js parseClassTableAny wrapper + real-fixture tests + switch dashboard POST /api/catalog.
- Task 1: complete (t1 b8bacbe..df0695e, merged) — unit_iugen 54; fixed imported-parser bug (rooms lost for classes without lecturer); BM093IU same day/period rows merge → 2 sessions (Ruling: keep merge, matches iuParseClassTable); dashboard POST /api/catalog now uses parseClassTableAny.
- Ruling: keep allowedExtra MP001IU in customer mode (contradicts spec 5.5 wording, but removal would stop saving for affected customers) — cost if wrong: an unexpected MP001IU selection goes unflagged.
- Ruling: parked re-review minors — M1 thin margin 10 retries vs orderTimeoutMs 8 min → owner sets 12 min (documented in HUONG-DAN); M2 409 on busy MSSV reveals running order (low value to attacker); M3 grace period keeps MSSV/day slot blocked 15 min; M4 re-entered password during 20:00–23:30 triggers another precheck (rate-limited). Pre-existing: public survey order with priceSurvey 0 becomes free; CDP commands have no timeout.

## Việc nhỏ để sau
- minor (deferred): deleteAfter in .ket not covered by AAD (tamper can extend expiry; no disclosure) — consider adding to AAD.
- minor (deferred): .tmp leftovers if crash mid-write (ciphertext only) — sweep could remove *.tmp older than 1h.
- minor (deferred): refund() on a queued order deletes password but does not cancel → order later goes needs_attention needPassword. Final review to judge.
- minor (deferred): guard key pruning can reset 3/day MSSV CTĐT limit early; counters reset on restart.
- Task 11: dispatched (t11 from 94241f8, sonnet). minor (deferred): /api/lookup/password on awaiting_payment cart order stores only in RAM (not ket).
- minor (deferred): one bad block makes the whole paste count 0 (per brief) — good classes in a partly bad paste not kept.
- minor (deferred): password re-entered after a failed precheck is not re-checked (only at 08:00) — could clear precheckAt on retryOrder if before 23:30.
- minor (deferred): "Chọn lịch này" (Xếp lịch tab) carries courses not groups — server could accept `preferred` in /api/checkout → buildPlan.

## Sau kiểm tra cuối
- Kiểm tra cuối (một lần, toàn nhánh): 1 Nghiêm trọng, 4 Quan trọng, 12 Nhỏ → đã sửa N1, Q1–Q4, Nh1–Nh7, Nh10 và phần rẻ của Nh11/Nh12; kiểm tra lại phần sửa: ĐẠT.
- Giữ nguyên theo quyết định: Nh8 (thứ tự scheduledAt rồi createdAt, đúng spec), Nh9 (đơn chờ thanh toán vẫn tính vào suất), Nh4 (giữ MP001IU vì bỏ đi làm dừng tự lưu cho khách bị trường tự thêm môn quân sự).
- Điểm nhỏ còn theo dõi: thử "ngoài giờ" 10 lần (~5 phút) sát hạn 8 phút mỗi đơn → đặt Thời gian tối đa mỗi đơn 12 phút; đọc CTĐT trả 409 khi MSSV đang chạy (lộ trạng thái); 15 phút ân hạn vẫn giữ suất; nhập lại mật khẩu trong 20:00–23:30 gây thêm một lần đăng nhập thử; đơn khảo sát công khai với giá 0 vẫn miễn phí (có từ trước); lệnh CDP chưa có thời hạn.

## Quyết định riêng của từng trợ lý
Ghi trong báo cáo từng việc (mục Ruling). Những điểm chính:
- Việc 2: giỏ yêu cầu regDate + parsedPlan; mã môn trùng bị từ chối; đơn cũ được bổ sung cart [], regDate '', wrongDate false, ketUntil 0.
- Việc 4: lỗi mở khoá DPAPI không ghi đè tệp khoá; ghi tệp két kiểu atomic; xoá = ghi đè ngẫu nhiên rồi unlink.
- Việc 5: cột 'Đã học' trong mock là giả lập; font VNI báo lỗi trong ~1 giây; luôn dọn slot trước khi đọc CTĐT.
- Việc 6: khởi động lại khi két mở được → đơn giỏ chưa giao slot quay về hàng đợi; đơn đang trên slot lúc sập chờ chủ bấm Chạy lại.
- Việc 7: giỏ nặng tính ở luồng phụ 3 s; két hỏng → thanh toán trả 503 (không nhận tiền khi không giữ được mật khẩu); mọi đơn chưa xong của MSSV (kể cả Cần xử lý) chặn đơn mới.
- Việc 9: slot đã 'Giữ cho chủ' không nhận bất kỳ việc nào của khách; lấy lớp chỉ chạy trên slot giữ.
- Việc 11: đơn giỏ không còn mật khẩu lúc 20:00 cũng chuyển Cần xử lý + cần nhập lại mật khẩu.
- Việc 8: bỏ form dán danh sách môn cũ khỏi web khách; 'Chưa học' hiện chữ thay ô vuông.
