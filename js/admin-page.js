/**
 * 588 鹹豬肉線上訂購系統 — 店家獨立管理後台互動邏輯
 * 所有動態 DOM 渲染均採用 textContent / createElement 防範 XSS
 */
(function () {
  'use strict';

  var SESSION_KEY = 'pork588_admin_pwd';
  var config = window.PorkConfig || {};
  var store = window.PorkStore;
  var xlsx = window.PorkXlsx;

  var state = {
    password: '',
    orders: [],
    filterStatus: '',
    filterKeyword: '',
    modalReceiptData: '',
    pendingAction: null,
    pollTimer: null
  };

  // DOM 參照
  var el = {
    loginGate: document.getElementById('loginGate'),
    loginForm: document.getElementById('loginForm'),
    loginPassword: document.getElementById('loginPassword'),
    loginError: document.getElementById('loginError'),
    btnLoginSubmit: document.getElementById('btnLoginSubmit'),
    adminApp: document.getElementById('adminApp'),
    adminProductMeta: document.getElementById('adminProductMeta'),
    syncBadge: document.getElementById('syncBadge'),
    syncText: document.getElementById('syncText'),
    btnRefresh: document.getElementById('btnRefresh'),
    btnLogout: document.getElementById('btnLogout'),

    statTotal: document.getElementById('statTotal'),
    statPending: document.getElementById('statPending'),
    statProcessing: document.getElementById('statProcessing'),
    statCompleted: document.getElementById('statCompleted'),
    statRevenue: document.getElementById('statRevenue'),
    statTotalQty: document.getElementById('statTotalQty'),

    filterStatus: document.getElementById('filterStatus'),
    filterKeyword: document.getElementById('filterKeyword'),
    btnAddOrder: document.getElementById('btnAddOrder'),
    btnExportXlsx: document.getElementById('btnExportXlsx'),
    btnClearAll: document.getElementById('btnClearAll'),

    tableCountInfo: document.getElementById('tableCountInfo'),
    ordersTableBody: document.getElementById('ordersTableBody'),
    emptyState: document.getElementById('emptyState'),

    orderModal: document.getElementById('orderModal'),
    orderModalTitle: document.getElementById('orderModalTitle'),
    orderForm: document.getElementById('orderForm'),
    editOrderId: document.getElementById('editOrderId'),
    fCustomerName: document.getElementById('fCustomerName'),
    fPhone: document.getElementById('fPhone'),
    fDeliveryMethod: document.getElementById('fDeliveryMethod'),
    fQuantity: document.getElementById('fQuantity'),
    fAddress: document.getElementById('fAddress'),
    fAddressReq: document.getElementById('fAddressReq'),
    modalPricingPreview: document.getElementById('modalPricingPreview'),
    fAccountLast5: document.getElementById('fAccountLast5'),
    fStatus: document.getElementById('fStatus'),
    fReceiptFile: document.getElementById('fReceiptFile'),
    btnClearReceipt: document.getElementById('btnClearReceipt'),
    fReceiptPreviewWrap: document.getElementById('fReceiptPreviewWrap'),
    fReceiptPreviewImg: document.getElementById('fReceiptPreviewImg'),
    fNote: document.getElementById('fNote'),
    orderFormError: document.getElementById('orderFormError'),
    btnSaveOrder: document.getElementById('btnSaveOrder'),

    receiptModal: document.getElementById('receiptModal'),
    receiptMeta: document.getElementById('receiptMeta'),
    receiptFullImg: document.getElementById('receiptFullImg'),
    receiptLinkWrap: document.getElementById('receiptLinkWrap'),
    receiptExternalLink: document.getElementById('receiptExternalLink'),

    passwordModal: document.getElementById('passwordModal'),
    passwordModalTitle: document.getElementById('passwordModalTitle'),
    passwordModalDesc: document.getElementById('passwordModalDesc'),
    passwordConfirmForm: document.getElementById('passwordConfirmForm'),
    confirmPasswordInput: document.getElementById('confirmPasswordInput'),
    passwordModalError: document.getElementById('passwordModalError'),
    btnConfirmDanger: document.getElementById('btnConfirmDanger'),

    toastContainer: document.getElementById('toastContainer')
  };

  function getStatuses() {
    if (Array.isArray(config.statuses) && config.statuses.length) {
      return config.statuses;
    }
    return [
      '已下單（待確認付款）',
      '確認付款',
      '開始製作',
      '製完寄出',
      '製完自取',
      '完成訂單'
    ];
  }

  function formatMoney(num) {
    var n = Number(num) || 0;
    return 'NT$ ' + n.toLocaleString('zh-TW');
  }

  function formatDateTime(iso) {
    if (!iso) return '-';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var pad = function (v) { return v < 10 ? '0' + v : String(v); };
    return (
      d.getFullYear() + '/' +
      pad(d.getMonth() + 1) + '/' +
      pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' +
      pad(d.getMinutes())
    );
  }

  function showToast(message, type) {
    var div = document.createElement('div');
    div.className = 'admin-toast' + (type ? ' toast-' + type : '');
    div.textContent = message;
    el.toastContainer.appendChild(div);
    setTimeout(function () {
      if (div.parentNode) {
        div.parentNode.removeChild(div);
      }
    }, 3000);
  }

  function setSyncStatus(mode, text) {
    el.syncBadge.classList.remove('sync-cloud', 'sync-local', 'sync-error');
    el.syncBadge.classList.add(mode);
    el.syncText.textContent = text;
  }

  function updateDefaultSyncBadge() {
    if (store && store.isCloudMode()) {
      setSyncStatus('sync-cloud', 'Google 雲端同步');
    } else {
      setSyncStatus('sync-local', '本機離線模式');
    }
  }

  function populateStatusSelects() {
    var statuses = getStatuses();
    el.filterStatus.textContent = '';
    var allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = '全部處理進度';
    el.filterStatus.appendChild(allOpt);

    el.fStatus.textContent = '';
    statuses.forEach(function (st) {
      var o1 = document.createElement('option');
      o1.value = st;
      o1.textContent = st;
      el.filterStatus.appendChild(o1);

      var o2 = document.createElement('option');
      o2.value = st;
      o2.textContent = st;
      el.fStatus.appendChild(o2);
    });
  }

  function statusClassName(status) {
    if (status === '已下單（待確認付款）') return 'st-pending';
    if (status === '確認付款') return 'st-paid';
    if (status === '開始製作') return 'st-making';
    if (status === '製完寄出' || status === '製完自取') return 'st-ready';
    if (status === '完成訂單') return 'st-done';
    return 'st-pending';
  }

  function updateStats() {
    var total = state.orders.length;
    var pending = 0;
    var processing = 0;
    var completed = 0;
    var revenue = 0;
    var totalQty = 0;

    state.orders.forEach(function (o) {
      var st = o.status || '已下單（待確認付款）';
      if (st === '已下單（待確認付款）') {
        pending++;
      } else if (st === '完成訂單') {
        completed++;
      } else {
        processing++;
      }
      revenue += Number(o.totalAmount) || 0;
      totalQty += Number(o.quantity) || 0;
    });

    el.statTotal.textContent = String(total);
    el.statPending.textContent = String(pending);
    el.statProcessing.textContent = String(processing);
    el.statCompleted.textContent = String(completed);
    el.statRevenue.textContent = formatMoney(revenue);
    el.statTotalQty.textContent = '共 ' + totalQty + ' 份';
  }

  function getFilteredOrders() {
    var st = state.filterStatus;
    var kw = state.filterKeyword.trim().toLowerCase();
    return state.orders.filter(function (o) {
      if (st && (o.status || '已下單（待確認付款）') !== st) {
        return false;
      }
      if (kw) {
        var haystack = [
          o.id,
          o.customerName,
          o.maskedName,
          o.phone,
          o.address,
          o.accountLast5,
          o.note
        ].join(' ').toLowerCase();
        if (haystack.indexOf(kw) === -1) {
          return false;
        }
      }
      return true;
    });
  }

  function renderTable() {
    var list = getFilteredOrders();
    el.ordersTableBody.textContent = '';
    el.tableCountInfo.textContent = '顯示 ' + list.length + ' / ' + state.orders.length + ' 筆訂單';

    if (list.length === 0) {
      el.emptyState.hidden = false;
      return;
    }
    el.emptyState.hidden = true;

    var statuses = getStatuses();

    list.forEach(function (order) {
      var tr = document.createElement('tr');

      // 1. 訂單編號與時間
      var tdId = document.createElement('td');
      var divId = document.createElement('div');
      divId.className = 'cell-order-id';
      divId.textContent = order.id || '';
      var divTime = document.createElement('div');
      divTime.className = 'cell-time';
      divTime.textContent = formatDateTime(order.createdAt);
      tdId.appendChild(divId);
      tdId.appendChild(divTime);
      tr.appendChild(tdId);

      // 2. 訂購人資訊（後台顯示完整姓名＋遮罩對照＋手機）
      var tdCustomer = document.createElement('td');
      var divName = document.createElement('div');
      divName.className = 'cell-name';
      divName.textContent = order.customerName || '';
      var divMasked = document.createElement('div');
      divMasked.className = 'cell-sub';
      divMasked.textContent = '前台顯示：' + (order.maskedName || store.maskName(order.customerName));
      var divPhone = document.createElement('div');
      divPhone.className = 'cell-sub';
      divPhone.textContent = '手機：' + (order.phone || '');
      tdCustomer.appendChild(divName);
      tdCustomer.appendChild(divMasked);
      tdCustomer.appendChild(divPhone);
      tr.appendChild(tdCustomer);

      // 3. 取貨方式與地址
      var tdDelivery = document.createElement('td');
      var badge = document.createElement('span');
      var isPickup = order.deliveryMethod === 'pickup';
      badge.className = 'method-badge ' + (isPickup ? 'method-pickup' : 'method-delivery');
      badge.textContent = isPickup ? '店面自取' : '郵寄宅配';
      var divAddr = document.createElement('div');
      divAddr.className = 'cell-sub';
      divAddr.textContent = isPickup ? (order.address || '至店面取貨') : (order.address || '未填寫地址');
      tdDelivery.appendChild(badge);
      tdDelivery.appendChild(divAddr);
      tr.appendChild(tdDelivery);

      // 4. 數量與金額
      var tdMoney = document.createElement('td');
      var divAmount = document.createElement('div');
      divAmount.className = 'cell-amount';
      divAmount.textContent = formatMoney(order.totalAmount);
      var divDetail = document.createElement('div');
      divDetail.className = 'cell-sub';
      var shipText = Number(order.shippingFee) > 0 ? ('運費 ' + formatMoney(order.shippingFee)) : '免運費';
      divDetail.textContent = (order.quantity || 1) + ' 份 ／ ' + shipText;
      tdMoney.appendChild(divAmount);
      tdMoney.appendChild(divDetail);
      tr.appendChild(tdMoney);

      // 5. 匯款資訊與截圖
      var tdPay = document.createElement('td');
      var divLast5 = document.createElement('div');
      divLast5.className = 'cell-sub';
      divLast5.textContent = '後五碼：' + (order.accountLast5 || '未填寫');
      tdPay.appendChild(divLast5);

      if (order.receiptImage) {
        var btnReceipt = document.createElement('button');
        btnReceipt.type = 'button';
        btnReceipt.className = 'receipt-thumb-btn';
        btnReceipt.title = '點擊放大檢視匯款截圖';
        var thumb = document.createElement('img');
        thumb.className = 'receipt-thumb-img';
        thumb.src = order.receiptImage;
        thumb.alt = '匯款截圖縮圖';
        var spanLabel = document.createElement('span');
        spanLabel.textContent = '檢視截圖';
        btnReceipt.appendChild(thumb);
        btnReceipt.appendChild(spanLabel);
        btnReceipt.addEventListener('click', function () {
          openReceiptModal(order);
        });
        tdPay.appendChild(btnReceipt);
      } else {
        var divNoImg = document.createElement('div');
        divNoImg.className = 'cell-sub';
        divNoImg.textContent = '截圖：未上傳';
        tdPay.appendChild(divNoImg);
      }
      tr.appendChild(tdPay);

      // 6. 備註
      var tdNote = document.createElement('td');
      var divNote = document.createElement('div');
      divNote.className = 'cell-sub';
      divNote.textContent = order.note || '—';
      tdNote.appendChild(divNote);
      tr.appendChild(tdNote);

      // 7. 處理進度（直接切換即時儲存）
      var tdStatus = document.createElement('td');
      var sel = document.createElement('select');
      var curStatus = order.status || '已下單（待確認付款）';
      sel.className = 'status-select ' + statusClassName(curStatus);
      sel.setAttribute('aria-label', '訂單 ' + order.id + ' 處理進度');
      statuses.forEach(function (st) {
        var opt = document.createElement('option');
        opt.value = st;
        opt.textContent = st;
        if (st === curStatus) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', function () {
        handleInlineStatusChange(order.id, sel.value, sel);
      });
      tdStatus.appendChild(sel);
      tr.appendChild(tdStatus);

      // 8. 操作按鈕
      var tdActions = document.createElement('td');
      var actWrap = document.createElement('div');
      actWrap.className = 'row-actions';

      var btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'admin-btn admin-btn-ghost admin-btn-sm';
      btnEdit.textContent = '修改';
      btnEdit.addEventListener('click', function () {
        openOrderModal(order);
      });

      var btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'admin-btn admin-btn-danger admin-btn-sm';
      btnDel.textContent = '刪除';
      btnDel.addEventListener('click', function () {
        openPasswordConfirm({
          type: 'delete',
          orderId: order.id,
          title: '刪除訂單確認',
          desc: '確定要永久刪除訂單「' + order.id + '（' + order.customerName + '）」嗎？請輸入管理密碼確認。'
        });
      });

      actWrap.appendChild(btnEdit);
      actWrap.appendChild(btnDel);
      tdActions.appendChild(actWrap);
      tr.appendChild(tdActions);

      el.ordersTableBody.appendChild(tr);
    });
  }

  function handleInlineStatusChange(orderId, newStatus, selectEl) {
    selectEl.disabled = true;
    store.updateOrder(orderId, { status: newStatus }, state.password).then(function (res) {
      selectEl.disabled = false;
      if (!res || !res.ok) {
        showToast((res && res.error) || '更新進度失敗', 'error');
        refreshOrders(true);
        return;
      }
      if (Array.isArray(res.orders)) {
        state.orders = res.orders;
      } else {
        state.orders = state.orders.map(function (o) {
          return o.id === orderId ? (res.order || Object.assign({}, o, { status: newStatus })) : o;
        });
      }
      selectEl.className = 'status-select ' + statusClassName(newStatus);
      updateStats();
      renderTable();
      showToast('訂單 ' + orderId + ' 已更新為「' + newStatus + '」', 'success');
    });
  }

  function refreshOrders(silent) {
    if (!state.password) return Promise.resolve();
    return store.listOrders(state.password).then(function (res) {
      if (!res || !res.ok) {
        if (store.isCloudMode()) {
          setSyncStatus('sync-error', '雲端同步失敗');
        }
        if (!silent) {
          showToast((res && res.error) || '載入訂單失敗', 'error');
        }
        return;
      }
      state.orders = Array.isArray(res.orders) ? res.orders : [];
      updateDefaultSyncBadge();
      updateStats();
      renderTable();
    });
  }

  function startPolling() {
    stopPolling();
    if (!store.isCloudMode()) return;
    var interval = Number(config.pollIntervalMs) || 8000;
    state.pollTimer = setInterval(function () {
      if (document.hidden) return;
      if (!el.orderModal.hidden || !el.passwordModal.hidden || !el.receiptModal.hidden) return;
      refreshOrders(true);
    }, interval);
  }

  function stopPolling() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  // Modal 控制
  function openModal(modalEl) {
    modalEl.hidden = false;
  }

  function closeModal(modalEl) {
    modalEl.hidden = true;
  }

  function closeAllModals() {
    closeModal(el.orderModal);
    closeModal(el.receiptModal);
    closeModal(el.passwordModal);
  }

  // 匯款截圖放大 Modal
  function openReceiptModal(order) {
    el.receiptMeta.textContent =
      '訂單編號：' + (order.id || '') +
      ' ｜ 訂購人：' + (order.customerName || '') +
      ' ｜ 帳號後五碼：' + (order.accountLast5 || '未填寫');
    el.receiptFullImg.src = order.receiptImage || '';
    if (/^https?:\/\//i.test(order.receiptImage || '')) {
      el.receiptExternalLink.href = order.receiptImage;
      el.receiptLinkWrap.hidden = false;
    } else {
      el.receiptLinkWrap.hidden = true;
    }
    openModal(el.receiptModal);
  }

  // 新增／修改訂單 Modal
  function updateModalPricingPreview() {
    var qty = Number(el.fQuantity.value) || 1;
    var method = el.fDeliveryMethod.value;
    var pricing = store.calculatePricing(qty, method);
    el.fAddressReq.hidden = method === 'pickup';
    var shipText = pricing.shippingFee > 0 ? ('運費 ' + formatMoney(pricing.shippingFee)) : '免運費';
    el.modalPricingPreview.textContent =
      '小計 ' + formatMoney(pricing.subtotal) +
      ' ＋ ' + shipText +
      ' ＝ 總計 ' + formatMoney(pricing.totalAmount);
  }

  function setModalReceiptPreview(dataUrl) {
    state.modalReceiptData = dataUrl || '';
    if (state.modalReceiptData) {
      el.fReceiptPreviewImg.src = state.modalReceiptData;
      el.fReceiptPreviewWrap.hidden = false;
      el.btnClearReceipt.hidden = false;
    } else {
      el.fReceiptPreviewImg.removeAttribute('src');
      el.fReceiptPreviewWrap.hidden = true;
      el.btnClearReceipt.hidden = true;
    }
  }

  function openOrderModal(order) {
    el.orderFormError.hidden = true;
    el.fReceiptFile.value = '';
    if (order) {
      el.orderModalTitle.textContent = '修改訂單 — ' + order.id;
      el.editOrderId.value = order.id;
      el.fCustomerName.value = order.customerName || '';
      el.fPhone.value = order.phone || '';
      el.fDeliveryMethod.value = order.deliveryMethod === 'pickup' ? 'pickup' : 'delivery';
      el.fQuantity.value = String(order.quantity || 1);
      el.fAddress.value = order.address || '';
      el.fAccountLast5.value = order.accountLast5 || '';
      el.fStatus.value = order.status || '已下單（待確認付款）';
      el.fNote.value = order.note || '';
      setModalReceiptPreview(order.receiptImage || '');
    } else {
      el.orderModalTitle.textContent = '新增訂單';
      el.editOrderId.value = '';
      el.fCustomerName.value = '';
      el.fPhone.value = '';
      el.fDeliveryMethod.value = 'delivery';
      el.fQuantity.value = '1';
      el.fAddress.value = '';
      el.fAccountLast5.value = '';
      el.fStatus.value = '已下單（待確認付款）';
      el.fNote.value = '';
      setModalReceiptPreview('');
    }
    updateModalPricingPreview();
    openModal(el.orderModal);
    el.fCustomerName.focus();
  }

  function handleOrderFormSubmit(ev) {
    ev.preventDefault();
    el.orderFormError.hidden = true;

    var payload = {
      customerName: el.fCustomerName.value.trim(),
      phone: el.fPhone.value.trim(),
      deliveryMethod: el.fDeliveryMethod.value,
      address: el.fAddress.value.trim(),
      quantity: Number(el.fQuantity.value),
      accountLast5: el.fAccountLast5.value.trim(),
      status: el.fStatus.value,
      receiptImage: state.modalReceiptData,
      note: el.fNote.value.trim()
    };

    var editId = el.editOrderId.value.trim();
    el.btnSaveOrder.disabled = true;

    var promise = editId
      ? store.updateOrder(editId, payload, state.password)
      : store.adminCreateOrder(payload, state.password);

    promise.then(function (res) {
      el.btnSaveOrder.disabled = false;
      if (!res || !res.ok) {
        el.orderFormError.textContent = (res && res.error) || '儲存失敗，請檢查欄位';
        el.orderFormError.hidden = false;
        return;
      }
      if (Array.isArray(res.orders)) {
        state.orders = res.orders;
        updateStats();
        renderTable();
      } else {
        refreshOrders(true);
      }
      closeModal(el.orderModal);
      showToast(editId ? ('訂單 ' + editId + ' 已更新') : ('已新增訂單 ' + (res.order ? res.order.id : '')), 'success');
    });
  }

  // 密碼驗證 Modal（刪除／清除全部）
  function openPasswordConfirm(actionInfo) {
    state.pendingAction = actionInfo;
    el.passwordModalTitle.textContent = actionInfo.title;
    el.passwordModalDesc.textContent = actionInfo.desc;
    el.confirmPasswordInput.value = '';
    el.passwordModalError.hidden = true;
    openModal(el.passwordModal);
    el.confirmPasswordInput.focus();
  }

  function handlePasswordConfirmSubmit(ev) {
    ev.preventDefault();
    if (!state.pendingAction) return;

    var pwd = el.confirmPasswordInput.value;
    if (!pwd) {
      el.passwordModalError.textContent = '請輸入管理密碼';
      el.passwordModalError.hidden = false;
      return;
    }

    el.passwordModalError.hidden = true;
    el.btnConfirmDanger.disabled = true;

    var action = state.pendingAction;
    var promise = action.type === 'clearAll'
      ? store.clearAllOrders(pwd)
      : store.deleteOrder(action.orderId, pwd);

    promise.then(function (res) {
      el.btnConfirmDanger.disabled = false;
      if (!res || !res.ok) {
        el.passwordModalError.textContent = (res && res.error) || '密碼錯誤或執行失敗';
        el.passwordModalError.hidden = false;
        return;
      }
      state.orders = Array.isArray(res.orders) ? res.orders : [];
      state.pendingAction = null;
      closeModal(el.passwordModal);
      updateStats();
      renderTable();
      showToast(action.type === 'clearAll' ? '已清除全部訂單' : ('已刪除訂單 ' + action.orderId), 'success');
    });
  }

  // 登入與登出
  function enterAdmin(password, orders) {
    state.password = password;
    state.orders = Array.isArray(orders) ? orders : [];
    try {
      sessionStorage.setItem(SESSION_KEY, password);
    } catch (ignore) {}

    el.loginGate.hidden = true;
    el.adminApp.hidden = false;
    updateDefaultSyncBadge();
    updateStats();
    renderTable();
    startPolling();
  }

  function lockAdmin() {
    stopPolling();
    state.password = '';
    state.orders = [];
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch (ignore) {}
    closeAllModals();
    el.loginPassword.value = '';
    el.loginError.hidden = true;
    el.adminApp.hidden = true;
    el.loginGate.hidden = false;
    el.loginPassword.focus();
  }

  function handleLoginSubmit(ev) {
    ev.preventDefault();
    var pwd = el.loginPassword.value;
    if (!pwd) {
      el.loginError.textContent = '請輸入管理密碼';
      el.loginError.hidden = false;
      return;
    }
    el.loginError.hidden = true;
    el.btnLoginSubmit.disabled = true;

    store.listOrders(pwd).then(function (res) {
      el.btnLoginSubmit.disabled = false;
      if (!res || !res.ok) {
        el.loginError.textContent = (res && res.error) || '管理密碼錯誤';
        el.loginError.hidden = false;
        return;
      }
      enterAdmin(pwd, res.orders);
    });
  }

  function bindEvents() {
    el.loginForm.addEventListener('submit', handleLoginSubmit);
    el.btnLogout.addEventListener('click', lockAdmin);
    el.btnRefresh.addEventListener('click', function () {
      refreshOrders(false).then(function () {
        showToast('已重新整理最新訂單', 'success');
      });
    });

    el.filterStatus.addEventListener('change', function () {
      state.filterStatus = el.filterStatus.value;
      renderTable();
    });

    el.filterKeyword.addEventListener('input', function () {
      state.filterKeyword = el.filterKeyword.value;
      renderTable();
    });

    el.btnAddOrder.addEventListener('click', function () {
      openOrderModal(null);
    });

    el.btnExportXlsx.addEventListener('click', function () {
      if (!xlsx) {
        showToast('Excel 匯出模組未載入', 'error');
        return;
      }
      if (state.orders.length === 0) {
        showToast('目前沒有可匯出的訂單資料', 'error');
        return;
      }
      var list = getFilteredOrders();
      var target = list.length > 0 ? list : state.orders;
      var filename = xlsx.downloadOrders(target);
      showToast('已匯出 ' + filename + '（共 ' + target.length + ' 筆）', 'success');
    });

    el.btnClearAll.addEventListener('click', function () {
      openPasswordConfirm({
        type: 'clearAll',
        title: '清除全部訂單確認',
        desc: '此操作將清空所有訂單紀錄且無法復原，請輸入管理密碼確認。'
      });
    });

    el.fDeliveryMethod.addEventListener('change', updateModalPricingPreview);
    el.fQuantity.addEventListener('input', updateModalPricingPreview);

    el.fReceiptFile.addEventListener('change', function () {
      var file = el.fReceiptFile.files && el.fReceiptFile.files[0];
      if (!file) return;
      store.compressReceiptImage(file).then(function (dataUrl) {
        setModalReceiptPreview(dataUrl);
      }).catch(function (err) {
        showToast((err && err.message) || '圖片處理失敗', 'error');
      });
    });

    el.btnClearReceipt.addEventListener('click', function () {
      el.fReceiptFile.value = '';
      setModalReceiptPreview('');
    });

    el.orderForm.addEventListener('submit', handleOrderFormSubmit);
    el.passwordConfirmForm.addEventListener('submit', handlePasswordConfirmSubmit);

    // 關閉 Modal 按鈕與背景遮罩
    var closers = document.querySelectorAll('[data-close-modal]');
    for (var i = 0; i < closers.length; i++) {
      closers[i].addEventListener('click', function (ev) {
        var targetId = ev.currentTarget.getAttribute('data-close-modal');
        var modal = document.getElementById(targetId);
        if (modal) closeModal(modal);
      });
    }

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        closeAllModals();
      }
    });
  }

  function init() {
    if (el.adminProductMeta && config.productName) {
      el.adminProductMeta.textContent =
        config.productName + ' ｜ 單價 ' + formatMoney(config.unitPrice) +
        ' ｜ 滿 ' + formatMoney(config.freeShippingThreshold) + ' 免運';
    }
    populateStatusSelects();
    bindEvents();

    // 檢查 sessionStorage 是否已登入
    var savedPwd = '';
    try {
      savedPwd = sessionStorage.getItem(SESSION_KEY) || '';
    } catch (ignore) {}

    if (savedPwd) {
      store.listOrders(savedPwd).then(function (res) {
        if (res && res.ok) {
          enterAdmin(savedPwd, res.orders);
        } else {
          lockAdmin();
        }
      });
    } else {
      el.loginPassword.focus();
    }
  }

  init();
})();
