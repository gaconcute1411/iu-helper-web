// Chạy trong "thế giới" của trang (MAIN world) để bắt alert()/confirm() của Edusoft.
// Chỉ nuốt hộp thoại khi tiện ích đang chạy (thẻ <html data-eds-auto="1">); bình thường giữ nguyên.
(function () {
  const origAlert = window.alert.bind(window);
  const origConfirm = window.confirm.bind(window);
  const auto = () => document.documentElement && document.documentElement.dataset.edsAuto === "1";
  const record = (m) => {
    try {
      const a = JSON.parse(sessionStorage.getItem("eds_dialogs") || "[]");
      a.push(String(m));
      sessionStorage.setItem("eds_dialogs", JSON.stringify(a.slice(-20)));
    } catch (e) {}
  };
  window.alert = function (m) { record(m); if (!auto()) return origAlert(m); };
  window.confirm = function (m) { record("CONFIRM: " + m); return auto() ? true : origConfirm(m); };
})();
