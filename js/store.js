/**
 * 588 鹹豬肉線上訂購系統 — 共用資料存取層 window.PorkStore
 * 支援離線 localStorage 與 Google Apps Script (text/plain;charset=utf-8) 雙模式
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'pork588_orders_v1';
  var DEFAULT_STATUS = '已下單（待確認付款）';

  function getConfig() {
    return global.PorkConfig || {
      brandName: '588 鹹豬肉',
      productName: '招牌秘製鹹豬肉（真空包／份）',
      unitPrice: 280,
      shippingFee: 160,
      freeShippingThreshold: 2000,
      adminPassword: '588168',
      apiUrl: '',
      pollIntervalMs: 8000,
      statuses: [
        '已下單（待確認付款）',
        '確認付款',
        '開始製作',
        '製完寄出',
        '製完自取',
        '完成訂單'
      ],
      adminStatusOptions: [
        '確認付款',
        '開始製作',
        '製完寄出',
        '製完自取',
        '完成訂單'
      ]
    };
  }

  /**
   * 姓名隱私遮罩規則：
   * - 1 字：不變
   * - 2 字：第 1 字 + Ｏ（例如：王明 -> 王Ｏ）
   * - 3 字以上：首字 + 中間全改 Ｏ + 尾字（例如：王小明 -> 王Ｏ明、歐陽小明 -> 歐ＯＯ明）
   */
  function maskName(name) {
    var trimmed = String(name == null ? '' : name).trim();
    if (!trimmed) return '';
    var chars = Array.from(trimmed);
    if (chars.length === 1) {
      return chars[0];
    }
    if (chars.length === 2) {
      return chars[0] + 'Ｏ';
    }
    var middle = '';
    for (var i = 0; i < chars.length - 2; i++) {
      middle += 'Ｏ';
    }
    return chars[0] + middle + chars[chars.length - 1];
  }

  /**
   * 正規化手機號碼：去除空白與連字號
   */
  function normalizePhone(phone) {
    return String(phone == null ? '' : phone)
      .replace(/[\s\-－—–()（）]/g, '')
      .trim();
  }

  /**
   * 讀取本機訂單陣列
   */
  function readLocalOrders() {
    try {
      if (typeof localStorage === 'undefined') return [];
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  /**
   * 寫入本機訂單陣列
   */
  function writeLocalOrders(orders) {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
  }

  /**
   * 亂數產生不重複訂單編號 588-XXXXXX（6 位數字）
   */
  function generateOrderId(existingIds) {
    var idSet = {};
    if (existingIds) {
      if (typeof existingIds.forEach === 'function') {
        existingIds.forEach(function (item) {
          var key = typeof item === 'string' ? item : (item && item.id ? item.id : '');
          if (key) idSet[String(key).toUpperCase()] = true;
        });
      }
    } else {
      var local = readLocalOrders();
      for (var i = 0; i < local.length; i++) {
        if (local[i] && local[i].id) {
          idSet[String(local[i].id).toUpperCase()] = true;
        }
      }
    }

    for (var attempt = 0; attempt < 1000; attempt++) {
      var num = Math.floor(Math.random() * 1000000);
      var padded = String(num);
      while (padded.length < 6) {
        padded = '0' + padded;
      }
      var candidate = '588-' + padded;
      if (!idSet[candidate]) {
        return candidate;
      }
    }

    // Fallback using timestamp suffix
    var fallback = String(Date.now() % 1000000);
    while (fallback.length < 6) {
      fallback = '0' + fallback;
    }
    return '588-' + fallback;
  }

  /**
   * 使用 Canvas 壓縮匯款截圖回傳 Promise<dataUrl>
   */
  function compressReceiptImage(file, maxWidth, quality) {
    var targetWidth = typeof maxWidth === 'number' && maxWidth > 0 ? maxWidth : 900;
    var targetQuality = typeof quality === 'number' && quality > 0 && quality <= 1 ? quality : 0.72;

    if (!file) {
      return Promise.resolve('');
    }
    if (typeof file === 'string') {
      return Promise.resolve(file);
    }
    if (file.type && String(file.type).indexOf('image/') !== 0) {
      return Promise.reject(new Error('請選擇圖片檔案（JPG、PNG、WEBP）'));
    }
    if (typeof FileReader === 'undefined') {
      return Promise.resolve('');
    }

    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('讀取圖片檔案失敗，請重新選擇'));
      };
      reader.onload = function (ev) {
        var dataUrl = ev && ev.target ? ev.target.result : '';
        if (!dataUrl) {
          resolve('');
          return;
        }
        if (typeof Image === 'undefined' || typeof document === 'undefined') {
          resolve(String(dataUrl));
          return;
        }
        var img = new Image();
        img.onerror = function () {
          reject(new Error('圖片格式無法解析，請更換其他圖片'));
        };
        img.onload = function () {
          try {
            var width = img.naturalWidth || img.width || targetWidth;
            var height = img.naturalHeight || img.height || targetWidth;
            if (width > targetWidth) {
              height = Math.round((height * targetWidth) / width);
              width = targetWidth;
            }
            var canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            var ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(String(dataUrl));
              return;
            }
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            var compressed = canvas.toDataURL('image/jpeg', targetQuality);
            resolve(compressed || String(dataUrl));
          } catch (err) {
            resolve(String(dataUrl));
          }
        };
        img.src = String(dataUrl);
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * 判斷是否啟用 Google 試算表雲端模式
   */
  function isCloudMode() {
    var cfg = getConfig();
    return Boolean(cfg && cfg.apiUrl && String(cfg.apiUrl).trim().length > 0);
  }

  /**
   * 驗證後台管理密碼
   */
  function verifyAdminPassword(password) {
    var cfg = getConfig();
    return String(password == null ? '' : password) === String(cfg.adminPassword || '');
  }

  /**
   * 計算商品小計、運費與總金額
   */
  function calculatePricing(quantity, deliveryMethod) {
    var cfg = getConfig();
    var qty = Math.floor(Number(quantity) || 0);
    if (qty < 1) qty = 1;
    var unitPrice = Number(cfg.unitPrice) || 280;
    var subtotal = qty * unitPrice;
    var method = deliveryMethod === 'pickup' ? 'pickup' : 'delivery';
    var freeThreshold = Number(cfg.freeShippingThreshold) || 2000;
    var baseShipping = Number(cfg.shippingFee) || 160;
    var shippingFee = (method === 'pickup' || subtotal >= freeThreshold) ? 0 : baseShipping;
    var totalAmount = subtotal + shippingFee;

    return {
      quantity: qty,
      unitPrice: unitPrice,
      subtotal: subtotal,
      shippingFee: shippingFee,
      totalAmount: totalAmount,
      deliveryMethod: method
    };
  }

  /**
   * 驗證並正規化訂單輸入資料
   */
  function validateOrderInput(data, allowCustomStatus) {
    if (!data || typeof data !== 'object') {
      return { ok: false, error: '訂單資料格式錯誤' };
    }
    var customerName = String(data.customerName || '').trim();
    if (!customerName) {
      return { ok: false, error: '請填寫訂購姓名' };
    }
    var phone = normalizePhone(data.phone);
    if (!phone) {
      return { ok: false, error: '請填寫連絡手機' };
    }
    if (!/^\d{8,15}$/.test(phone)) {
      return { ok: false, error: '請輸入正確的連絡手機號碼（8～15 位數字）' };
    }

    var deliveryMethod = data.deliveryMethod === 'pickup' ? 'pickup' : 'delivery';
    var address = String(data.address || '').trim();
    if (deliveryMethod === 'delivery' && !address) {
      return { ok: false, error: '選擇郵寄宅配時，請填寫郵寄地址' };
    }

    var quantity = Math.floor(Number(data.quantity));
    if (!isFinite(quantity) || quantity < 1) {
      return { ok: false, error: '訂購數量至少須為 1 份' };
    }

    var accountLast5 = String(data.accountLast5 || '').replace(/\s+/g, '').trim();
    if (accountLast5 && !/^\d{5}$/.test(accountLast5)) {
      return { ok: false, error: '匯款帳號後五碼須為 5 位數字' };
    }

    var cfg = getConfig();
    var statuses = Array.isArray(cfg.statuses) ? cfg.statuses : [DEFAULT_STATUS];
    var status = DEFAULT_STATUS;
    if (allowCustomStatus && data.status && statuses.indexOf(data.status) !== -1) {
      status = data.status;
    }

    var pricing = calculatePricing(quantity, deliveryMethod);

    return {
      ok: true,
      cleaned: {
        customerName: customerName,
        maskedName: maskName(customerName),
        phone: phone,
        deliveryMethod: pricing.deliveryMethod,
        address: address,
        quantity: pricing.quantity,
        unitPrice: pricing.unitPrice,
        shippingFee: pricing.shippingFee,
        totalAmount: pricing.totalAmount,
        accountLast5: accountLast5,
        receiptImage: String(data.receiptImage || '').trim(),
        note: String(data.note || '').trim(),
        status: status
      }
    };
  }

  /**
   * 產生公開查詢用的遮罩訂單物件（絕不洩漏真實全名）
   */
  function toPublicOrder(order) {
    if (!order) return null;
    var masked = order.maskedName || maskName(order.customerName);
    return {
      id: order.id,
      customerName: masked,
      maskedName: masked,
      phone: order.phone,
      deliveryMethod: order.deliveryMethod,
      address: order.address,
      quantity: order.quantity,
      unitPrice: order.unitPrice,
      shippingFee: order.shippingFee,
      totalAmount: order.totalAmount,
      accountLast5: order.accountLast5,
      receiptImage: order.receiptImage,
      note: order.note,
      status: order.status,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt
    };
  }

  /**
   * 呼叫 Google Apps Script 後端（使用 text/plain;charset=utf-8 避免 CORS preflight）
   */
  function postToCloud(payload) {
    var cfg = getConfig();
    var url = String(cfg.apiUrl || '').trim();
    if (!url) {
      return Promise.resolve({ ok: false, error: '尚未設定雲端同步網址' });
    }
    if (typeof fetch !== 'function') {
      return Promise.resolve({ ok: false, error: '目前環境不支援網路請求' });
    }
    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload)
    })
      .then(function (resp) {
        if (!resp.ok) {
          throw new Error('雲端伺服器回應異常（HTTP ' + resp.status + '）');
        }
        return resp.json();
      })
      .catch(function (err) {
        return {
          ok: false,
          error: (err && err.message) ? err.message : '雲端連線失敗，請稍後再試'
        };
      });
  }

  /**
   * 顧客建立訂單
   */
  function createOrder(data) {
    var check = validateOrderInput(data, false);
    if (!check.ok) {
      return Promise.resolve({ ok: false, error: check.error });
    }

    var now = new Date().toISOString();
    var existing = readLocalOrders();
    var orderId = generateOrderId(existing);
    var order = Object.assign({ id: orderId }, check.cleaned, {
      createdAt: now,
      updatedAt: now
    });

    if (isCloudMode()) {
      return postToCloud({ action: 'create', order: order }).then(function (res) {
        if (!res || !res.ok) {
          return { ok: false, error: (res && res.error) || '雲端建立訂單失敗' };
        }
        return { ok: true, order: res.order || order };
      });
    }

    existing.unshift(order);
    try {
      writeLocalOrders(existing);
    } catch (err) {
      return Promise.resolve({
        ok: false,
        error: '本機儲存空間不足，請減少圖片大小或清理舊訂單'
      });
    }
    return Promise.resolve({ ok: true, order: order });
  }

  /**
   * 顧客查詢訂單進度：必須「訂單編號」與「連絡手機（正規化後）」兩者皆吻合
   */
  function queryOrder(orderId, phone) {
    var cleanId = String(orderId == null ? '' : orderId).trim().toUpperCase();
    var cleanPhone = normalizePhone(phone);

    if (!cleanId || !cleanPhone) {
      return Promise.resolve({
        ok: false,
        error: '請同時輸入訂單編號與連絡手機'
      });
    }

    if (isCloudMode()) {
      return postToCloud({
        action: 'query',
        orderId: cleanId,
        phone: cleanPhone
      }).then(function (res) {
        if (!res || !res.ok || !res.order) {
          return {
            ok: false,
            error: (res && res.error) || '查無此訂單，請確認訂單編號與連絡手機是否正確'
          };
        }
        return { ok: true, order: toPublicOrder(res.order) };
      });
    }

    var orders = readLocalOrders();
    for (var i = 0; i < orders.length; i++) {
      var item = orders[i];
      if (
        item &&
        String(item.id || '').trim().toUpperCase() === cleanId &&
        normalizePhone(item.phone) === cleanPhone
      ) {
        return Promise.resolve({ ok: true, order: toPublicOrder(item) });
      }
    }

    return Promise.resolve({
      ok: false,
      error: '查無此訂單，請確認訂單編號與連絡手機是否正確'
    });
  }

  /**
   * 後台：取得所有訂單清單
   */
  function listOrders(password) {
    if (isCloudMode()) {
      return postToCloud({ action: 'list', password: String(password || '') }).then(function (res) {
        if (!res || !res.ok) {
          return { ok: false, error: (res && res.error) || '無法讀取雲端訂單' };
        }
        return { ok: true, orders: Array.isArray(res.orders) ? res.orders : [] };
      });
    }

    if (!verifyAdminPassword(password)) {
      return Promise.resolve({ ok: false, error: '管理密碼錯誤' });
    }
    return Promise.resolve({ ok: true, orders: readLocalOrders() });
  }

  /**
   * 後台：管理員新增訂單
   */
  function adminCreateOrder(data, password) {
    var check = validateOrderInput(data, true);
    if (!check.ok) {
      return Promise.resolve({ ok: false, error: check.error });
    }

    var now = new Date().toISOString();
    var existing = readLocalOrders();
    var orderId = generateOrderId(existing);
    var order = Object.assign({ id: orderId }, check.cleaned, {
      createdAt: now,
      updatedAt: now
    });

    if (isCloudMode()) {
      return postToCloud({
        action: 'adminCreate',
        order: order,
        password: String(password || '')
      }).then(function (res) {
        if (!res || !res.ok) {
          return { ok: false, error: (res && res.error) || '雲端新增訂單失敗' };
        }
        return {
          ok: true,
          order: res.order || order,
          orders: Array.isArray(res.orders) ? res.orders : undefined
        };
      });
    }

    if (!verifyAdminPassword(password)) {
      return Promise.resolve({ ok: false, error: '管理密碼錯誤' });
    }

    existing.unshift(order);
    try {
      writeLocalOrders(existing);
    } catch (err) {
      return Promise.resolve({
        ok: false,
        error: '本機儲存空間不足，請減少圖片大小或清理舊訂單'
      });
    }
    return Promise.resolve({ ok: true, order: order, orders: existing });
  }

  /**
   * 後台：更新訂單（狀態或完整欄位）
   */
  function updateOrder(orderId, patch, password) {
    var cleanId = String(orderId || '').trim().toUpperCase();
    if (!cleanId) {
      return Promise.resolve({ ok: false, error: '缺少訂單編號' });
    }
    if (!patch || typeof patch !== 'object') {
      return Promise.resolve({ ok: false, error: '缺少更新內容' });
    }

    if (isCloudMode()) {
      return postToCloud({
        action: 'update',
        orderId: cleanId,
        patch: patch,
        password: String(password || '')
      }).then(function (res) {
        if (!res || !res.ok) {
          return { ok: false, error: (res && res.error) || '雲端更新訂單失敗' };
        }
        return {
          ok: true,
          order: res.order,
          orders: Array.isArray(res.orders) ? res.orders : undefined
        };
      });
    }

    if (!verifyAdminPassword(password)) {
      return Promise.resolve({ ok: false, error: '管理密碼錯誤' });
    }

    var orders = readLocalOrders();
    var idx = -1;
    for (var i = 0; i < orders.length; i++) {
      if (orders[i] && String(orders[i].id || '').trim().toUpperCase() === cleanId) {
        idx = i;
        break;
      }
    }
    if (idx === -1) {
      return Promise.resolve({ ok: false, error: '找不到指定的訂單編號' });
    }

    var current = orders[idx];
    var mergedInput = Object.assign({}, current, patch);
    var check = validateOrderInput(mergedInput, true);
    if (!check.ok) {
      return Promise.resolve({ ok: false, error: check.error });
    }

    var updated = Object.assign({}, current, check.cleaned, {
      id: current.id,
      createdAt: current.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    orders[idx] = updated;
    try {
      writeLocalOrders(orders);
    } catch (err) {
      return Promise.resolve({
        ok: false,
        error: '本機儲存空間不足，無法儲存變更'
      });
    }
    return Promise.resolve({ ok: true, order: updated, orders: orders });
  }

  /**
   * 後台：刪除單筆訂單
   */
  function deleteOrder(orderId, password) {
    var cleanId = String(orderId || '').trim().toUpperCase();
    if (!cleanId) {
      return Promise.resolve({ ok: false, error: '缺少訂單編號' });
    }

    if (isCloudMode()) {
      return postToCloud({
        action: 'delete',
        orderId: cleanId,
        password: String(password || '')
      }).then(function (res) {
        if (!res || !res.ok) {
          return { ok: false, error: (res && res.error) || '雲端刪除訂單失敗' };
        }
        return { ok: true, orders: Array.isArray(res.orders) ? res.orders : [] };
      });
    }

    if (!verifyAdminPassword(password)) {
      return Promise.resolve({ ok: false, error: '管理密碼錯誤' });
    }

    var orders = readLocalOrders();
    var filtered = orders.filter(function (o) {
      return !(o && String(o.id || '').trim().toUpperCase() === cleanId);
    });
    if (filtered.length === orders.length) {
      return Promise.resolve({ ok: false, error: '找不到指定的訂單編號' });
    }
    writeLocalOrders(filtered);
    return Promise.resolve({ ok: true, orders: filtered });
  }

  /**
   * 後台：清除全部訂單
   */
  function clearAllOrders(password) {
    if (isCloudMode()) {
      return postToCloud({
        action: 'clearAll',
        password: String(password || '')
      }).then(function (res) {
        if (!res || !res.ok) {
          return { ok: false, error: (res && res.error) || '雲端清除訂單失敗' };
        }
        return { ok: true, orders: [] };
      });
    }

    if (!verifyAdminPassword(password)) {
      return Promise.resolve({ ok: false, error: '管理密碼錯誤' });
    }

    writeLocalOrders([]);
    return Promise.resolve({ ok: true, orders: [] });
  }

  var PorkStore = {
    STORAGE_KEY: STORAGE_KEY,
    maskName: maskName,
    normalizePhone: normalizePhone,
    generateOrderId: generateOrderId,
    compressReceiptImage: compressReceiptImage,
    isCloudMode: isCloudMode,
    verifyAdminPassword: verifyAdminPassword,
    calculatePricing: calculatePricing,
    createOrder: createOrder,
    queryOrder: queryOrder,
    listOrders: listOrders,
    adminCreateOrder: adminCreateOrder,
    updateOrder: updateOrder,
    deleteOrder: deleteOrder,
    clearAllOrders: clearAllOrders
  };

  global.PorkStore = PorkStore;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PorkStore;
  }
})(typeof window !== 'undefined' ? window : globalThis);
