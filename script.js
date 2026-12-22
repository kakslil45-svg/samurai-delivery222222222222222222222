/* ===== Корзина «Самурай» ===== */
var cart = [];
var STORAGE_KEY = 'samurai-cart';

// DOM
var cartCountEl = document.getElementById('cart-count');
var cartWordEl = document.getElementById('cart-word');
var totalPriceEl = document.getElementById('total-price');
var checkoutBtn = document.getElementById('checkout-btn');
var clearCartBtn = document.getElementById('clear-cart-btn');
var modal = document.getElementById('checkout-modal');
var modalClose = document.getElementById('modal-close');
var checkoutForm = document.getElementById('checkout-form');
var modalTotal = document.getElementById('modal-total');
var addressGroup = document.getElementById('address-group');
var modalItems = document.getElementById('modal-items');
var menuNav = document.getElementById('menu-nav');
var menuCategories = document.querySelectorAll('.menu-category');

// Если фото товара не найдено — показываем заглушку
document.addEventListener('error', function (e) {
  var t = e.target;
  if (t && t.tagName === 'IMG') t.classList.add('img--error');
}, true);

// Склонение: 1 товар / 2 товара / 5 товаров
function plural(n) {
  var n10 = n % 10, n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return 'товар';
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return 'товара';
  return 'товаров';
}

function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
var ICON_REMOVE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

// Красивые числа: 4200 -> "4 200"
function fmt(n) { return n.toLocaleString('ru-RU'); }

// Корзина сохраняется после перезагрузки страницы
function saveCart() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cart)); } catch (e) {}
}
function loadCart() {
  try {
    var data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(data)) {
      cart = [];
      for (var i = 0; i < data.length; i++) {
        var it = data[i];
        if (it && typeof it.name === 'string' && typeof it.price === 'number' && typeof it.quantity === 'number' && it.quantity > 0) {
          cart.push({ name: it.name, price: it.price, quantity: it.quantity });
        }
      }
    }
  } catch (e) {}
}

// Переключение категорий
function switchCategory(category, noScroll) {
  if (!menuNav) return;
  var buttons = menuNav.querySelectorAll('.menu-nav__btn');
  for (var i = 0; i < buttons.length; i++) {
    buttons[i].classList.remove('menu-nav__btn--active');
    if (buttons[i].getAttribute('data-category') === category) {
      buttons[i].classList.add('menu-nav__btn--active');
    }
  }
  for (var j = 0; j < menuCategories.length; j++) {
    menuCategories[j].classList.remove('menu-category--active');
    if (menuCategories[j].getAttribute('data-category') === category) {
      menuCategories[j].classList.add('menu-category--active');
    }
  }
  try { history.replaceState(null, '', '#' + category); } catch (e) {}
  if (!noScroll && window.innerWidth < 992) {
    var content = document.querySelector('.menu-content');
    if (content) window.scrollTo({ top: content.offsetTop - 110, behavior: 'smooth' });
  }
}

// Корзина
function addToCart(name, price) {
  var found = null;
  for (var i = 0; i < cart.length; i++) {
    if (cart[i].name === name) { found = cart[i]; break; }
  }
  if (found) found.quantity += 1;
  else cart.push({ name: name, price: price, quantity: 1 });

  var miniCart = document.getElementById('mini-cart');
  if (miniCart) {
    miniCart.classList.add('mini-cart--pulse');
    setTimeout(function () { miniCart.classList.remove('mini-cart--pulse'); }, 300);
  }
  updateCartUI();
}

function getCartTotal() {
  var total = 0;
  for (var i = 0; i < cart.length; i++) total += cart[i].price * cart[i].quantity;
  return total;
}
function getCartCount() {
  var count = 0;
  for (var i = 0; i < cart.length; i++) count += cart[i].quantity;
  return count;
}

function updateCartUI() {
  var count = getCartCount();
  var total = getCartTotal();
  if (cartCountEl) cartCountEl.textContent = count;
  if (cartWordEl) cartWordEl.textContent = plural(count);
  if (totalPriceEl) totalPriceEl.textContent = fmt(total);
  if (clearCartBtn) clearCartBtn.disabled = cart.length === 0;

  if (modalItems) {
    modalItems.innerHTML = '';
    if (cart.length === 0) {
      modalItems.innerHTML = '<p class="modal__empty">Корзина пуста</p>';
    } else {
      for (var i = 0; i < cart.length; i++) {
        var item = cart[i];
        var itemEl = document.createElement('div');
        itemEl.className = 'modal__item';
        itemEl.innerHTML =
          '<span class="modal__item-name">' + escHtml(item.name) + '</span>' +
          '<span class="modal__item-qty">' +
            '<button type="button" data-action="minus" data-index="' + i + '" aria-label="Убрать один">−</button>' +
            '<span>' + item.quantity + '</span>' +
            '<button type="button" data-action="plus" data-index="' + i + '" aria-label="Добавить один">+</button>' +
          '</span>' +
          '<span class="modal__item-price">' + fmt(item.price * item.quantity) + ' ₽</span>' +
          '<button type="button" class="modal__item-remove" data-action="remove" data-index="' + i + '" aria-label="Удалить позицию">' + ICON_REMOVE + '</button>';
        modalItems.appendChild(itemEl);
      }
    }
  }
  if (modalTotal) modalTotal.textContent = fmt(total) + ' ₽';

  // Если корзину опустошили, пока открыто окно оформления — закрываем его
  if (cart.length === 0 && modal && modal.classList.contains('modal--open')) closeModal();

  saveCart();
}

// Удалить ВСЕ позиции сразу (кнопка рядом с корзиной)
function clearCart() {
  if (cart.length === 0) return;
  UI.confirm('Удалить все позиции из корзины?', { title: 'Очистить корзину', ok: 'Очистить', danger: true }).then(function (yes) {
    if (!yes) return;
    cart = [];
    updateCartUI();
  });
}

// Модальное окно
function openModal() {
  if (!modal) return;
  if (cart.length === 0) { UI.toast('Корзина пуста — добавьте блюда из меню', 'warn'); return; }
  updateCartUI();
  modal.classList.add('modal--open');
  document.body.style.overflow = 'hidden';
}
function closeModal() {
  if (!modal) return;
  modal.classList.remove('modal--open');
  document.body.style.overflow = '';
}

// Слушатели
document.addEventListener('DOMContentLoaded', function () {
  loadCart();

  // Скрываем картинки, которые не загрузились до запуска скрипта
  var imgs = document.querySelectorAll('.product__image img');
  for (var m = 0; m < imgs.length; m++) {
    if (imgs[m].complete && imgs[m].naturalWidth === 0) imgs[m].classList.add('img--error');
  }

  // Категории
  if (menuNav) {
    menuNav.addEventListener('click', function (e) {
      var btn = e.target.closest('.menu-nav__btn');
      if (!btn) return;
      switchCategory(btn.getAttribute('data-category'));
    });
  }

  // Открытие категории по ссылке вида menu.html#pizza
  var hash = window.location.hash.replace('#', '');
  if (hash && document.querySelector('.menu-category[data-category="' + hash + '"]')) {
    switchCategory(hash, true);
  }

  // Кнопки «В корзину»
  var addButtons = document.querySelectorAll('.add-to-cart');
  for (var i = 0; i < addButtons.length; i++) {
    addButtons[i].addEventListener('click', function () {
      addToCart(this.getAttribute('data-name'), parseInt(this.getAttribute('data-price'), 10));
    });
  }

  if (checkoutBtn) checkoutBtn.addEventListener('click', openModal);
  if (clearCartBtn) clearCartBtn.addEventListener('click', clearCart);
  if (modalClose) modalClose.addEventListener('click', closeModal);
  var overlay = modal ? modal.querySelector('.modal__overlay') : null;
  if (overlay) overlay.addEventListener('click', closeModal);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modal && modal.classList.contains('modal--open')) closeModal();
  });

  // − / + / ✕ внутри окна оформления (удаление одной позиции)
  if (modalItems) {
    modalItems.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      var idx = parseInt(btn.getAttribute('data-index'), 10);
      if (!cart[idx]) return;
      var action = btn.getAttribute('data-action');
      if (action === 'remove') cart.splice(idx, 1);
      else if (action === 'plus') cart[idx].quantity += 1;
      else if (action === 'minus') {
        cart[idx].quantity -= 1;
        if (cart[idx].quantity <= 0) cart.splice(idx, 1);
      }
      updateCartUI();
    });
  }

  // Доставка / самовывоз
  var deliveryRadios = document.querySelectorAll('input[name="delivery"]');
  for (var k = 0; k < deliveryRadios.length; k++) {
    deliveryRadios[k].addEventListener('change', function () {
      if (addressGroup) addressGroup.style.display = this.value === 'pickup' ? 'none' : 'block';
    });
  }

  // Оформление заказа
  if (checkoutForm) {
    checkoutForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (cart.length === 0) { UI.toast('Корзина пуста — добавьте блюда из меню', 'warn'); return; }

      var name = document.getElementById('customer-name').value.trim();
      var phone = document.getElementById('customer-phone').value.trim();
      var delivery = document.querySelector('input[name="delivery"]:checked').value;
      var payment = document.querySelector('input[name="payment"]:checked').value;
      var address = document.getElementById('customer-address').value.trim();
      var comment = document.getElementById('customer-comment').value.trim();

      if (phone.replace(/\D/g, '').length < 10) {
        UI.toast('Укажите телефон полностью, например +7 924 000-00-00', 'warn');
        return;
      }
      if (delivery === 'delivery' && !address) {
        UI.toast('Укажите адрес доставки', 'warn');
        return;
      }

      var deliveryText = delivery === 'delivery' ? 'доставка' : 'самовывоз';
      var paymentText = '';
      if (payment === 'cash') paymentText = 'наличными';
      if (payment === 'qr') paymentText = 'QR-код';
      if (payment === 'card') paymentText = 'картой';
      if (payment === 'sbp') paymentText = 'СБП';

      var orderText = 'Имя: ' + name + '\n' +
        'Телефон: ' + phone + '\n' +
        'Получение: ' + deliveryText + '\n' +
        'Оплата: ' + paymentText + '\n' +
        (delivery === 'delivery' ? 'Адрес: ' + address + '\n' : '') +
        (comment ? 'Комментарий: ' + comment + '\n' : '') +
        '\nСостав заказа:\n';
      for (var i = 0; i < cart.length; i++) {
        orderText += '• ' + cart[i].name + ' × ' + cart[i].quantity + ' — ' + fmt(cart[i].price * cart[i].quantity) + ' ₽\n';
      }
      orderText += '\nСумма: ' + fmt(getCartTotal()) + ' ₽';

      cart = [];
      updateCartUI();
      closeModal();
      UI.alert(orderText, 'Заказ принят', 'Отлично');
      checkoutForm.reset();
      if (addressGroup) addressGroup.style.display = 'block';
    });
  }

  updateCartUI();
});