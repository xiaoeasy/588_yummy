/* ==========================================================================
   588 鹹豬肉線上訂購系統 — 前台互動邏輯 (js/order-page.js)
   嚴格使用 textContent / DOM API 渲染動態資料，絕不拼接未跳脫 innerHTML
   ========================================================================== */

(function () {
  'use strict';

  var DEFAULT_CONFIG = {
    brandName: '588 鹹豬肉',
    productName: '招牌秘製鹹豬肉（真空包／份）',
    unitPrice: 280,
    shippingFee: 160,
    freeShippingThreshold: 2000,
    bankInfo: {
      bankName: '台灣銀行 (004)',
      accountName: '588 鹹豬肉專賣店',
      accountNumber: '004-001-5888888',
      note: '匯款完成後請填寫帳號後五碼或上傳匯款截圖，以利快速對帳製作。'
    },
    storePickupInfo: '請依店家通知時間至門市自取。'
  };

  var state = {
    receiptImageDataUrl: '',
    lastCreatedOrderId: '',
    lastCreatedPhone: '',
    isSubmitting: false
  };

  function getConfig() {
    var cfg = window.PorkConfig || {};
    return {
      brandName: cfg.brandName || DEFAULT_CONFIG.brandName,
      productName: cfg.productName || DEFAULT_CONFIG.productName,
      unitPrice: Number(cfg.unitPrice) > 0 ? Number(cfg.unitPrice) : DEFAULT_CONFIG.unitPrice,
      shippingFee: Number(cfg.shippingFee) >= 0 ? Number(cfg.shippingFee) : DEFAULT_CONFIG.shippingFee,
      freeShippingThreshold: Number(cfg.freeShippingThreshold) > 0 ? Number(cfg.freeShippingThreshold) : DEFAULT_CONFIG.freeShippingThreshold,
      bankInfo: Object.assign({}, DEFAULT_CONFIG.bankInfo, cfg.bankInfo || {}),
      storePickupInfo: cfg.storePickupInfo || DEFAULT_CONFIG.storePickupInfo
    };
  }

  function formatMoney(amount) {
    var num = Number(amount) || 0;
    return num.toLocaleString('zh-TW');
  }

  function formatDateTime(isoString) {
    if (!isoString) return '--';
    var d = new Date(isoString);
    if (isNaN(d.getTime())) return String(isoString);
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return (
      d.getFullYear() + '/' +
      pad(d.getMonth() + 1) + '/' +
      pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' +
      pad(d.getMinutes())
    );
  }

  function safeMaskName(name) {
    if (window.PorkStore && typeof window.PorkStore.maskName === 'function') {
      return window.PorkStore.maskName(name);
    }
    var chars = Array.from(String(name || '').trim());
    if (chars.length <= 1) return chars.join('');
    if (chars.length === 2) return chars[0] + 'Ｏ';
    return chars[0] + 'Ｏ'.repeat(chars.length - 2) + chars[chars.length - 1];
  }

  function safeNormalizePhone(phone) {
    if (window.PorkStore && typeof window.PorkStore.normalizePhone === 'function') {
      return window.PorkStore.normalizePhone(phone);
    }
    return String(phone || '').replace(/[\s\-()]/g, '').trim();
  }

  function isValidPhone(phone) {
    var cleaned = safeNormalizePhone(phone);
    // 支援台灣 09 開頭 10 碼手機或一般 8~12 碼電話格式
    return /^09\d{8}$/.test(cleaned) || /^\d{8,12}$/.test(cleaned);
  }

  function getDeliveryLabel(method) {
    return method === 'pickup' ? '店面自取' : '郵寄宅配';
  }

  /**
   * 根據訂單狀態與取貨方式，計算 5 階段進度條定義與當前步驟索引 (0~4)
   */
  function resolveProgressStage(status, deliveryMethod) {
    var s = String(status || '').trim();
    var step4Label = '製完寄出';
    if (s === '製完自取') {
      step4Label = '製完自取';
    } else if (s === '製完寄出') {
      step4Label = '製完寄出';
    } else if (deliveryMethod === 'pickup') {
      step4Label = '製完自取';
    }

    var stages = [
      '已下單（待確認付款）',
      '確認付款',
      '開始製作',
      step4Label,
      '完成訂單'
    ];

    var currentIndex = 0;
    if (s === '完成訂單') {
      currentIndex = 4;
    } else if (s === '製完寄出' || s === '製完自取') {
      currentIndex = 3;
    } else if (s === '開始製作') {
      currentIndex = 2;
    } else if (s === '確認付款') {
      currentIndex = 1;
    } else {
      currentIndex = 0;
    }

    return {
      stages: stages,
      currentIndex: currentIndex,
      displayStatus: s || stages[0]
    };
  }

  function getStatusBadgeClass(status) {
    switch (status) {
      case '確認付款': return 'badge badge-paid';
      case '開始製作': return 'badge badge-making';
      case '製完寄出':
      case '製完自取': return 'badge badge-shipped';
      case '完成訂單': return 'badge badge-done';
      default: return 'badge badge-pending';
    }
  }

  function showToast(message) {
    var container = document.getElementById('toastContainer');
    if (!container) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2800);
  }

  function copyText(text, successMsg) {
    if (!text) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg || '已複製到剪貼簿');
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg || '已複製到剪貼簿');
    } catch (e) {
      showToast('請手動選取複製：' + text);
    }
    document.body.removeChild(ta);
  }

  function showAlert(el, message) {
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.textContent = message;
    el.hidden = false;
  }

  /* ==========================================================================
     初始化頁面內容（從 PorkConfig 讀取）
     ========================================================================== */
  function formatStorePickupInfo(info) {
    if (!info) return DEFAULT_CONFIG.storePickupInfo;
    if (typeof info === 'string') return info;
    if (typeof info === 'object') {
      var parts = [];
      if (info.address) parts.push('地址：' + info.address);
      if (info.hours) parts.push('營業時間：' + info.hours);
      if (info.phone) parts.push('電話：' + info.phone);
      if (info.note) parts.push(info.note);
      return parts.length > 0 ? parts.join(' ｜ ') : DEFAULT_CONFIG.storePickupInfo;
    }
    return String(info);
  }

  function hydrateStaticConfig() {
    var cfg = getConfig();
    var pickupText = formatStorePickupInfo(cfg.storePickupInfo);

    setText('heroBrandName', cfg.brandName);
    setText('heroProductName', cfg.productName + ' — 嚴選溫體五花肉搭配黃金比例辛香料慢工醃漬，真空封存鎖住肉汁，氣炸、香煎、炭烤皆外酥內嫩！');
    setText('heroUnitPrice', 'NT$ ' + formatMoney(cfg.unitPrice));
    setText('heroShippingFee', 'NT$ ' + formatMoney(cfg.shippingFee));
    setText('heroFreeThreshold', '滿 NT$ ' + formatMoney(cfg.freeShippingThreshold) + ' 免運');
    setText('orderProductLabel', cfg.productName);
    setText('deliveryDescText', '低溫宅配運費 NT$ ' + formatMoney(cfg.shippingFee) + '，滿 NT$ ' + formatMoney(cfg.freeShippingThreshold) + ' 免運');

    setText('bankNameDisplay', cfg.bankInfo.bankName);
    setText('bankAccountNameDisplay', cfg.bankInfo.accountName);
    setText('bankAccountNumberDisplay', cfg.bankInfo.accountNumber);
    setText('bankNoteDisplay', cfg.bankInfo.note ? '💡 ' + cfg.bankInfo.note : '');

    setText('storePickupInfoText', pickupText);
    setText('footerBrandName', cfg.brandName);
    setText('footerPickupInfo', pickupText);

    var syncPill = document.getElementById('syncStatusPill');
    var syncText = document.getElementById('syncStatusText');
    if (syncPill && syncText) {
      var cloud = window.PorkStore && typeof window.PorkStore.isCloudMode === 'function' && window.PorkStore.isCloudMode();
      syncPill.classList.toggle('is-cloud', Boolean(cloud));
      syncText.textContent = cloud ? '雲端即時同步中' : '本機安全模式';
    }
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  /* ==========================================================================
     分頁切換：我要訂購 / 查詢進度
     ========================================================================== */
  function switchTab(target) {
    var btnOrder = document.getElementById('tabBtnOrder');
    var btnQuery = document.getElementById('tabBtnQuery');
    var panelOrder = document.getElementById('panelOrder');
    var panelQuery = document.getElementById('panelQuery');

    var isOrder = target !== 'query';

    btnOrder.classList.toggle('is-active', isOrder);
    btnOrder.setAttribute('aria-selected', String(isOrder));
    btnQuery.classList.toggle('is-active', !isOrder);
    btnQuery.setAttribute('aria-selected', String(!isOrder));

    panelOrder.hidden = !isOrder;
    panelQuery.hidden = isOrder;
  }

  /* ==========================================================================
     取貨方式切換與金額即時試算
     ========================================================================== */
  function getSelectedDeliveryMethod() {
    var checked = document.querySelector('input[name="deliveryMethod"]:checked');
    return checked ? checked.value : 'delivery';
  }

  function updateDeliveryUI() {
    var method = getSelectedDeliveryMethod();
    var isPickup = method === 'pickup';

    var optDelivery = document.getElementById('optDeliveryCard');
    var optPickup = document.getElementById('optPickupCard');
    var pickupBox = document.getElementById('storePickupBox');
    var addrInput = document.getElementById('customerAddress');
    var addrReqMark = document.getElementById('addressRequiredMark');
    var addrOptTag = document.getElementById('addressOptionalTag');

    if (optDelivery) optDelivery.classList.toggle('is-selected', !isPickup);
    if (optPickup) optPickup.classList.toggle('is-selected', isPickup);
    if (pickupBox) pickupBox.hidden = !isPickup;

    if (addrInput) {
      addrInput.required = !isPickup;
      addrInput.placeholder = isPickup
        ? '選擇店面自取時免填郵寄地址（可留空）'
        : '請輸入完整收件縣市、鄉鎮市區與門牌地址';
    }
    if (addrReqMark) addrReqMark.hidden = isPickup;
    if (addrOptTag) addrOptTag.hidden = !isPickup;

    recalculatePrice();
  }

  function getNormalizedQuantity() {
    var qtyInput = document.getElementById('orderQuantity');
    var val = parseInt(qtyInput ? qtyInput.value : '1', 10);
    if (isNaN(val) || val < 1) val = 1;
    if (val > 99) val = 99;
    return val;
  }

  function recalculatePrice() {
    var cfg = getConfig();
    var qty = getNormalizedQuantity();
    var method = getSelectedDeliveryMethod();
    var subtotal = qty * cfg.unitPrice;
    var shipping = 0;

    if (method === 'pickup') {
      shipping = 0;
    } else if (subtotal >= cfg.freeShippingThreshold) {
      shipping = 0;
    } else {
      shipping = cfg.shippingFee;
    }

    var total = subtotal + shipping;

    setText('calcQtyText', String(qty));
    setText('calcUnitPriceText', formatMoney(cfg.unitPrice));
    setText('calcSubtotalText', formatMoney(subtotal));
    setText('calcShippingLabel', method === 'pickup' ? '店面自取運費' : '低溫宅配運費');
    setText('calcShippingText', formatMoney(shipping));
    setText('calcTotalText', formatMoney(total));

    var tipEl = document.getElementById('freeShipTip');
    if (tipEl) {
      if (method === 'pickup') {
        tipEl.textContent = '🎉 您選擇店面自取，免收運費！';
        tipEl.classList.add('is-free');
      } else if (subtotal >= cfg.freeShippingThreshold) {
        tipEl.textContent = '🎉 已達免運門檻，本筆訂單享低溫宅配免運！';
        tipEl.classList.add('is-free');
      } else {
        var diff = cfg.freeShippingThreshold - subtotal;
        tipEl.textContent = '💡 再加購 NT$ ' + formatMoney(diff) + ' 即享低溫宅配免運！';
        tipEl.classList.remove('is-free');
      }
    }
  }

  /* ==========================================================================
     匯款紀錄圖片上傳與壓縮預覽
     ========================================================================== */
  function clearReceiptPreview() {
    state.receiptImageDataUrl = '';
    var fileInput = document.getElementById('receiptFileInput');
    var previewBox = document.getElementById('receiptPreviewBox');
    var previewImg = document.getElementById('receiptPreviewImg');
    if (fileInput) fileInput.value = '';
    if (previewImg) previewImg.removeAttribute('src');
    if (previewBox) previewBox.hidden = true;
  }

  async function handleReceiptFile(file) {
    var alertEl = document.getElementById('orderFormAlert');
    if (!file) return;

    if (!file.type || !file.type.startsWith('image/')) {
      showAlert(alertEl, '請上傳圖片格式的匯款紀錄（JPG、PNG、WebP 等）。');
      return;
    }

    showAlert(alertEl, '');

    var previewBox = document.getElementById('receiptPreviewBox');
    var previewImg = document.getElementById('receiptPreviewImg');
    var fileNameEl = document.getElementById('receiptFileName');
    var statusEl = document.getElementById('receiptCompressStatus');

    if (fileNameEl) fileNameEl.textContent = file.name || '匯款截圖';
    if (statusEl) statusEl.textContent = '正在壓縮圖片...';
    if (previewBox) previewBox.hidden = false;

    try {
      var dataUrl = '';
      if (window.PorkStore && typeof window.PorkStore.compressReceiptImage === 'function') {
        dataUrl = await window.PorkStore.compressReceiptImage(file);
      } else {
        dataUrl = await readFileAsDataURL(file);
      }

      if (!dataUrl) {
        throw new Error('圖片讀取失敗');
      }

      state.receiptImageDataUrl = dataUrl;
      if (previewImg) previewImg.src = dataUrl;
      if (statusEl) statusEl.textContent = '壓縮完成，送出訂單時將一併附上';
      showToast('匯款截圖已就緒');
    } catch (err) {
      clearReceiptPreview();
      showAlert(alertEl, '匯款截圖處理失敗，請重新選擇圖片。');
    }
  }

  function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('FileReader error')); };
      reader.readAsDataURL(file);
    });
  }

  /* ==========================================================================
     送出訂單與成功彈窗
     ========================================================================== */
  async function handleOrderSubmit(event) {
    event.preventDefault();
    if (state.isSubmitting) return;

    var alertEl = document.getElementById('orderFormAlert');
    showAlert(alertEl, '');

    var customerName = (document.getElementById('customerName').value || '').trim();
    var phoneRaw = (document.getElementById('customerPhone').value || '').trim();
    var deliveryMethod = getSelectedDeliveryMethod();
    var address = (document.getElementById('customerAddress').value || '').trim();
    var quantity = getNormalizedQuantity();
    var accountLast5 = (document.getElementById('accountLast5').value || '').trim();
    var note = (document.getElementById('orderNote').value || '').trim();

    if (!customerName) {
      showAlert(alertEl, '請填寫訂購姓名。');
      document.getElementById('customerName').focus();
      return;
    }

    if (!phoneRaw || !isValidPhone(phoneRaw)) {
      showAlert(alertEl, '請填寫正確的連絡手機號碼（例如 0912345678）。');
      document.getElementById('customerPhone').focus();
      return;
    }

    if (deliveryMethod === 'delivery' && !address) {
      showAlert(alertEl, '選擇郵寄宅配時，請填寫完整郵寄地址。');
      document.getElementById('customerAddress').focus();
      return;
    }

    if (accountLast5 && !/^\d{5}$/.test(accountLast5)) {
      showAlert(alertEl, '匯款帳號後五碼請輸入 5 位數字（或留空）。');
      document.getElementById('accountLast5').focus();
      return;
    }

    if (!window.PorkStore || typeof window.PorkStore.createOrder !== 'function') {
      showAlert(alertEl, '系統資料模組尚未載入，請重新整理頁面後再試。');
      return;
    }

    var submitBtn = document.getElementById('submitOrderBtn');
    state.isSubmitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = '訂單送出中...';
    }

    try {
      var res = await window.PorkStore.createOrder({
        customerName: customerName,
        phone: safeNormalizePhone(phoneRaw),
        deliveryMethod: deliveryMethod,
        address: deliveryMethod === 'pickup' ? address : address,
        quantity: quantity,
        accountLast5: accountLast5,
        receiptImage: state.receiptImageDataUrl,
        note: note
      });

      if (!res || !res.ok || !res.order) {
        showAlert(alertEl, (res && res.error) ? res.error : '訂單送出失敗，請稍後再試。');
        return;
      }

      var order = res.order;
      state.lastCreatedOrderId = order.id;
      state.lastCreatedPhone = safeNormalizePhone(phoneRaw);

      openSuccessModal(order);

      // 重設表單
      document.getElementById('orderForm').reset();
      document.getElementById('orderQuantity').value = '1';
      clearReceiptPreview();
      updateDeliveryUI();
    } catch (err) {
      showAlert(alertEl, '系統發生錯誤，請檢查網路連線或稍後再試。');
    } finally {
      state.isSubmitting = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = '確認送出訂單';
      }
    }
  }

  function openSuccessModal(order) {
    var modal = document.getElementById('successModal');
    if (!modal) return;

    var maskedName = order.maskedName || safeMaskName(order.customerName);

    setText('modalOrderId', order.id || '--');
    setText('modalMaskedName', maskedName);
    setText('modalDeliveryMethod', getDeliveryLabel(order.deliveryMethod));
    setText('modalQuantity', (order.quantity || 1) + ' 份');
    setText('modalTotalAmount', 'NT$ ' + formatMoney(order.totalAmount));

    modal.hidden = false;
  }

  function closeSuccessModal() {
    var modal = document.getElementById('successModal');
    if (modal) modal.hidden = true;
  }

  /* ==========================================================================
     訂單進度查詢與 5 階段視覺進度條渲染
     ========================================================================== */
  function renderProgressStepper(status, deliveryMethod) {
    var container = document.getElementById('progressStepper');
    if (!container) return;

    var info = resolveProgressStage(status, deliveryMethod);
    container.replaceChildren();

    info.stages.forEach(function (label, idx) {
      var stepEl = document.createElement('div');
      stepEl.className = 'progress-step';

      var isCompleted = idx < info.currentIndex || (info.currentIndex === 4 && idx === 4);
      var isCurrent = idx === info.currentIndex && info.currentIndex < 4;

      if (isCompleted) {
        stepEl.classList.add('is-completed');
      } else if (isCurrent) {
        stepEl.classList.add('is-current');
      }

      var circleEl = document.createElement('div');
      circleEl.className = 'step-circle';
      circleEl.textContent = isCompleted ? '✓' : String(idx + 1);

      var labelEl = document.createElement('div');
      labelEl.className = 'step-label';
      labelEl.textContent = label;

      stepEl.appendChild(circleEl);
      stepEl.appendChild(labelEl);
      container.appendChild(stepEl);
    });
  }

  function renderQueryResult(order) {
    var resultCard = document.getElementById('queryResultCard');
    if (!resultCard) return;

    var maskedName = order.maskedName || safeMaskName(order.customerName);
    var statusText = order.status || '已下單（待確認付款）';

    setText('resOrderId', order.id || '--');

    var badge = document.getElementById('resStatusBadge');
    if (badge) {
      badge.className = getStatusBadgeClass(statusText);
      badge.textContent = statusText;
    }

    renderProgressStepper(statusText, order.deliveryMethod);

    setText('resMaskedName', maskedName);
    setText('resDeliveryMethod', getDeliveryLabel(order.deliveryMethod));
    setText('resQuantity', (order.quantity || 1) + ' 份');
    setText('resTotalAmount', 'NT$ ' + formatMoney(order.totalAmount));
    setText('resCreatedAt', formatDateTime(order.createdAt));
    setText('resNote', (order.note && String(order.note).trim()) ? order.note : '無');

    resultCard.hidden = false;
  }

  async function executeOrderQuery(orderIdRaw, phoneRaw) {
    var alertEl = document.getElementById('queryAlert');
    var resultCard = document.getElementById('queryResultCard');
    var submitBtn = document.getElementById('querySubmitBtn');

    showAlert(alertEl, '');

    var orderId = String(orderIdRaw || '').trim().toUpperCase();
    var phone = safeNormalizePhone(phoneRaw);

    if (!orderId || !phone) {
      if (resultCard) resultCard.hidden = true;
      showAlert(alertEl, '請同時輸入「訂單編號」與「連絡手機」才能查詢訂單進度。');
      return;
    }

    if (!window.PorkStore || typeof window.PorkStore.queryOrder !== 'function') {
      showAlert(alertEl, '系統資料模組尚未載入，請重新整理頁面後再試。');
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = '查詢中...';
    }

    try {
      var res = await window.PorkStore.queryOrder(orderId, phone);
      if (!res || !res.ok || !res.order) {
        if (resultCard) resultCard.hidden = true;
        showAlert(alertEl, (res && res.error) ? res.error : '查無此訂單，請確認訂單編號與連絡手機是否正確。');
        return;
      }

      renderQueryResult(res.order);
    } catch (err) {
      if (resultCard) resultCard.hidden = true;
      showAlert(alertEl, '查詢時發生錯誤，請稍後再試。');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = '查詢進度';
      }
    }
  }

  /* ==========================================================================
     事件綁定
     ========================================================================== */
  function bindEvents() {
    // 分頁切換
    document.getElementById('tabBtnOrder').addEventListener('click', function () {
      switchTab('order');
    });
    document.getElementById('tabBtnQuery').addEventListener('click', function () {
      switchTab('query');
    });

    // 複製匯款帳號
    document.getElementById('copyBankBtn').addEventListener('click', function () {
      var cfg = getConfig();
      copyText(cfg.bankInfo.accountNumber, '已複製匯款帳號：' + cfg.bankInfo.accountNumber);
    });

    // 取貨方式切換
    var deliveryRadios = document.querySelectorAll('input[name="deliveryMethod"]');
    deliveryRadios.forEach(function (radio) {
      radio.addEventListener('change', updateDeliveryUI);
    });

    // 數量加減與手動輸入
    var qtyInput = document.getElementById('orderQuantity');
    document.getElementById('qtyMinusBtn').addEventListener('click', function () {
      var next = Math.max(1, getNormalizedQuantity() - 1);
      qtyInput.value = String(next);
      recalculatePrice();
    });
    document.getElementById('qtyPlusBtn').addEventListener('click', function () {
      var next = Math.min(99, getNormalizedQuantity() + 1);
      qtyInput.value = String(next);
      recalculatePrice();
    });
    qtyInput.addEventListener('input', recalculatePrice);
    qtyInput.addEventListener('blur', function () {
      qtyInput.value = String(getNormalizedQuantity());
      recalculatePrice();
    });

    // 匯款截圖上傳與拖曳
    var dropzone = document.getElementById('uploadDropzone');
    var fileInput = document.getElementById('receiptFileInput');

    dropzone.addEventListener('click', function () {
      fileInput.click();
    });
    dropzone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) {
        handleReceiptFile(fileInput.files[0]);
      }
    });

    ['dragenter', 'dragover'].forEach(function (evtName) {
      dropzone.addEventListener(evtName, function (e) {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach(function (evtName) {
      dropzone.addEventListener(evtName, function (e) {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('is-dragover');
      });
    });
    dropzone.addEventListener('drop', function (e) {
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files[0]) {
        handleReceiptFile(files[0]);
      }
    });

    document.getElementById('clearReceiptBtn').addEventListener('click', function () {
      clearReceiptPreview();
      showToast('已清除匯款截圖');
    });

    // 送出訂購表單
    document.getElementById('orderForm').addEventListener('submit', handleOrderSubmit);

    // 訂購成功 Modal 按鈕
    document.getElementById('copyOrderIdBtn').addEventListener('click', function () {
      var code = document.getElementById('modalOrderId').textContent;
      copyText(code, '已複製訂單編號：' + code);
    });
    document.getElementById('modalCloseBtn').addEventListener('click', closeSuccessModal);
    document.getElementById('modalTrackBtn').addEventListener('click', function () {
      closeSuccessModal();
      switchTab('query');
      document.getElementById('queryOrderId').value = state.lastCreatedOrderId;
      document.getElementById('queryPhone').value = state.lastCreatedPhone;
      executeOrderQuery(state.lastCreatedOrderId, state.lastCreatedPhone);
    });
    document.getElementById('successModal').addEventListener('click', function (e) {
      if (e.target === e.currentTarget) closeSuccessModal();
    });

    // 進度查詢表單
    document.getElementById('queryForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var oid = document.getElementById('queryOrderId').value;
      var phone = document.getElementById('queryPhone').value;
      executeOrderQuery(oid, phone);
    });
  }

  // 提供唯讀工具函式供測試驗證進度條邏輯
  window.PorkOrderUI = {
    resolveProgressStage: resolveProgressStage
  };

  document.addEventListener('DOMContentLoaded', function () {
    hydrateStaticConfig();
    updateDeliveryUI();
    bindEvents();
  });
})();
