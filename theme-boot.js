// Chạy trước khi trang vẽ lần đầu để áp dụng giao diện sáng/tối đã chọn, tránh nháy màu.
(function () {
  var root = document.documentElement;
  root.classList.add('js');
  try {
    var saved = localStorage.getItem('og.theme');
    if (saved === 'light' || saved === 'dark') root.setAttribute('data-theme', saved);
  } catch (e) { /* trình duyệt chặn localStorage: dùng theo hệ điều hành */ }
})();
