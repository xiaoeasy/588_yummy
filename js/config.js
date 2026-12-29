/**
 * 588 鹹豬肉線上訂購系統 — 系統設定檔
 * 前台與後台共用此設定物件 window.PorkConfig
 */
(function (global) {
  'use strict';

  var PorkConfig = {
    brandName: '588 鹹豬肉',
    productName: '招牌秘製鹹豬肉（真空包／份）',
    unitPrice: 380,
    shippingFee: 160,
    freeShippingThreshold: 2000,
    bankInfo: {
      bankName: '玉山銀行（808）',
      accountName: '588 鹹豬肉商行',
      accountNumber: '0588-940-168888',
      note: '請於下單後 24 小時內完成匯款，並填寫帳號後五碼或上傳匯款截圖，方便店家快速核對出貨。'
    },
    storePickupInfo: {
      address: '台中市西屯區福星路 588 號',
      hours: '週二至週日 11:00 - 20:00（週一公休）',
      phone: '04-2452-0588',
      note: '當訂單進度更新為「製完自取」後，即可憑訂單編號與手機號碼至店面取貨。'
    },
    adminPassword: '588168',
    apiUrl: 'https://script.google.com/macros/s/AKfycbxDQx6Ivk0AWhgiFU8YbTnFuDf3wxFcIJJ4xJNbNL7gtga2aUBUO61QNAgO8LwgnKvC/exec',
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

  global.PorkConfig = PorkConfig;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PorkConfig;
  }
})(typeof window !== 'undefined' ? window : globalThis);
