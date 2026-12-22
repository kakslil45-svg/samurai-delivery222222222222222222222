/* ===== Общие уведомления и диалоги (вместо alert / confirm) ===== */
(function () {
  'use strict';
  var wrap = null;
  function toastWrap() {
    if (!wrap) { wrap = document.createElement('div'); wrap.className = 'toast-wrap'; document.body.appendChild(wrap); }
    return wrap;
  }
  function toast(msg, kind) {
    var t = document.createElement('div');
    t.className = 'toast' + (kind ? ' toast--' + kind : '');
    t.textContent = msg;
    toastWrap().appendChild(t);
    setTimeout(function () {
      t.style.opacity = '0'; t.style.transform = 'translateY(10px)';
      setTimeout(function () { t.remove(); }, 350);
    }, 4000);
  }

  function dialog(o) {
    return new Promise(function (resolve) {
      var box = document.createElement('div');
      box.className = 'modal modal--open modal--dialog';
      box.innerHTML =
        '<div class="modal__overlay"></div>' +
        '<div class="modal__content modal__content--dialog" role="dialog" aria-modal="true">' +
          '<h2 class="modal__title"></h2><p class="dialog__text"></p>' +
          '<div class="dialog__actions"></div></div>';
      box.querySelector('.modal__title').textContent = o.title || '';
      box.querySelector('.dialog__text').textContent = o.text || '';
      var actions = box.querySelector('.dialog__actions');
      var prevOverflow = document.body.style.overflow;
      function close(val) {
        document.removeEventListener('keydown', onKey, true);
        box.remove();
        document.body.style.overflow = prevOverflow;
        resolve(val);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(false); }
      }
      function addBtn(label, val, cls) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'btn btn--small ' + (cls || '');
        b.textContent = label;
        b.addEventListener('click', function () { close(val); });
        actions.appendChild(b); return b;
      }
      if (o.cancel) addBtn(o.cancel, false, 'btn--outline');
      var ok = addBtn(o.ok || 'Понятно', true, o.danger ? 'btn--danger' : '');
      box.querySelector('.modal__overlay').addEventListener('click', function () { close(false); });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(box);
      document.body.style.overflow = 'hidden';
      ok.focus();
    });
  }
  function confirmBox(text, opts) {
    opts = opts || {};
    return dialog({ title: opts.title || 'Подтверждение', text: text, ok: opts.ok || 'Да', cancel: opts.cancel || 'Отмена', danger: opts.danger });
  }
  function alertBox(text, title, ok) { return dialog({ title: title || 'Сообщение', text: text, ok: ok || 'Понятно' }); }

  window.UI = { toast: toast, dialog: dialog, confirm: confirmBox, alert: alertBox };
})();
