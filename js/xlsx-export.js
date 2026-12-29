/**
 * 588 鹹豬肉線上訂購系統 — 純 JS 零相依 .xlsx 匯出模組 window.PorkXlsx
 * 直接在瀏覽器組裝 OOXML + STORE ZIP 二進位檔案，無需任何外部套件
 */
(function (global) {
  'use strict';

  // CRC32 lookup table
  var crcTable = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function strToUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    var utf8 = unescape(encodeURIComponent(str));
    var arr = new Uint8Array(utf8.length);
    for (var i = 0; i < utf8.length; i++) {
      arr[i] = utf8.charCodeAt(i);
    }
    return arr;
  }

  function escapeXml(value) {
    var s = value == null ? '' : String(value);
    s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function sanitizeSheetName(name) {
    var cleaned = String(name || 'Sheet').replace(/[\\\/\?\*\[\]:]/g, '_').trim();
    if (!cleaned) cleaned = 'Sheet';
    return cleaned.slice(0, 31);
  }

  function colIndexToLetter(idx) {
    var letter = '';
    var n = idx + 1;
    while (n > 0) {
      var rem = (n - 1) % 26;
      letter = String.fromCharCode(65 + rem) + letter;
      n = Math.floor((n - 1) / 26);
    }
    return letter;
  }

  function formatTimestamp(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return (
      d.getFullYear() + '-' +
      pad(d.getMonth() + 1) + '-' +
      pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' +
      pad(d.getMinutes())
    );
  }

  function formatDateStamp() {
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  }

  function buildWorksheetXml(headers, rows, colWidths) {
    var xml = [];
    xml.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
    xml.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">');

    // Freeze header row
    xml.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');

    // Column widths
    if (colWidths && colWidths.length) {
      xml.push('<cols>');
      for (var c = 0; c < colWidths.length; c++) {
        xml.push('<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + colWidths[c] + '" customWidth="1"/>');
      }
      xml.push('</cols>');
    }

    xml.push('<sheetData>');

    // Header row (style 1)
    xml.push('<row r="1" ht="24" customHeight="1">');
    for (var h = 0; h < headers.length; h++) {
      var hRef = colIndexToLetter(h) + '1';
      xml.push('<c r="' + hRef + '" t="inlineStr" s="1"><is><t>' + escapeXml(headers[h]) + '</t></is></c>');
    }
    xml.push('</row>');

    // Data rows (style 2 for text, style 3 for numbers)
    for (var r = 0; r < rows.length; r++) {
      var rowNum = r + 2;
      var row = rows[r];
      xml.push('<row r="' + rowNum + '" ht="21" customHeight="1">');
      for (var j = 0; j < row.length; j++) {
        var cellRef = colIndexToLetter(j) + rowNum;
        var val = row[j];
        if (typeof val === 'number' && isFinite(val)) {
          xml.push('<c r="' + cellRef + '" s="3"><v>' + val + '</v></c>');
        } else {
          xml.push('<c r="' + cellRef + '" t="inlineStr" s="2"><is><t xml:space="preserve">' + escapeXml(val) + '</t></is></c>');
        }
      }
      xml.push('</row>');
    }

    xml.push('</sheetData>');
    xml.push('</worksheet>');
    return xml.join('');
  }

  function buildStylesXml() {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2">' +
          '<font><sz val="11"/><color rgb="FF3B1B12"/><name val="Microsoft JhengHei"/></font>' +
          '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft JhengHei"/></font>' +
        '</fonts>' +
        '<fills count="3">' +
          '<fill><patternFill patternType="none"/></fill>' +
          '<fill><patternFill patternType="gray125"/></fill>' +
          '<fill><patternFill patternType="solid"><fgColor rgb="FFC62828"/><bgColor indexed="64"/></patternFill></fill>' +
        '</fills>' +
        '<borders count="2">' +
          '<border><left/><right/><top/><bottom/><diagonal/></border>' +
          '<border>' +
            '<left style="thin"><color rgb="FFE2D5C3"/></left>' +
            '<right style="thin"><color rgb="FFE2D5C3"/></right>' +
            '<top style="thin"><color rgb="FFE2D5C3"/></top>' +
            '<bottom style="thin"><color rgb="FFE2D5C3"/></bottom>' +
            '<diagonal/>' +
          '</border>' +
        '</borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="4">' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
          '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
        '</cellXfs>' +
      '</styleSheet>'
    );
  }

  function buildZip(files) {
    var localParts = [];
    var centralParts = [];
    var offset = 0;

    function writeU16(view, pos, val) { view.setUint16(pos, val & 0xFFFF, true); }
    function writeU32(view, pos, val) { view.setUint32(pos, val >>> 0, true); }

    for (var i = 0; i < files.length; i++) {
      var nameBytes = strToUtf8Bytes(files[i].name);
      var dataBytes = strToUtf8Bytes(files[i].content);
      var crc = crc32(dataBytes);
      var size = dataBytes.length;

      // Local file header (30 bytes + filename)
      var lh = new Uint8Array(30 + nameBytes.length);
      var lhv = new DataView(lh.buffer);
      writeU32(lhv, 0, 0x04034B50);
      writeU16(lhv, 4, 20);
      writeU16(lhv, 6, 0x0800);
      writeU16(lhv, 8, 0);
      writeU16(lhv, 10, 0);
      writeU16(lhv, 12, 0);
      writeU32(lhv, 14, crc);
      writeU32(lhv, 18, size);
      writeU32(lhv, 22, size);
      writeU16(lhv, 26, nameBytes.length);
      writeU16(lhv, 28, 0);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      // Central directory header (46 bytes + filename)
      var ch = new Uint8Array(46 + nameBytes.length);
      var chv = new DataView(ch.buffer);
      writeU32(chv, 0, 0x02014B50);
      writeU16(chv, 4, 20);
      writeU16(chv, 6, 20);
      writeU16(chv, 8, 0x0800);
      writeU16(chv, 10, 0);
      writeU16(chv, 12, 0);
      writeU16(chv, 14, 0);
      writeU32(chv, 16, crc);
      writeU32(chv, 20, size);
      writeU32(chv, 24, size);
      writeU16(chv, 28, nameBytes.length);
      writeU16(chv, 30, 0);
      writeU16(chv, 32, 0);
      writeU16(chv, 34, 0);
      writeU16(chv, 36, 0);
      writeU32(chv, 38, 0);
      writeU32(chv, 42, offset);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    }

    var centralSize = 0;
    for (var j = 0; j < centralParts.length; j++) {
      centralSize += centralParts[j].length;
    }

    // End of central directory (22 bytes)
    var eocd = new Uint8Array(22);
    var eocdv = new DataView(eocd.buffer);
    writeU32(eocdv, 0, 0x06054B50);
    writeU16(eocdv, 4, 0);
    writeU16(eocdv, 6, 0);
    writeU16(eocdv, 8, files.length);
    writeU16(eocdv, 10, files.length);
    writeU32(eocdv, 12, centralSize);
    writeU32(eocdv, 16, offset);
    writeU16(eocdv, 20, 0);

    var totalLen = offset + centralSize + eocd.length;
    var out = new Uint8Array(totalLen);
    var pos = 0;
    for (var a = 0; a < localParts.length; a++) {
      out.set(localParts[a], pos);
      pos += localParts[a].length;
    }
    for (var b = 0; b < centralParts.length; b++) {
      out.set(centralParts[b], pos);
      pos += centralParts[b].length;
    }
    out.set(eocd, pos);
    return out;
  }

  function buildXlsxBytes(sheets) {
    var files = [];

    var contentTypeOverrides = [
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    ];
    var wbSheetsXml = [];
    var wbRelsXml = [
      '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    ];

    var usedNames = {};
    sheets.forEach(function (sheet, idx) {
      var sheetNum = idx + 1;
      var baseName = sanitizeSheetName(sheet.name);
      var finalName = baseName;
      var suffix = 2;
      while (usedNames[finalName]) {
        finalName = baseName.slice(0, 28) + '_' + suffix;
        suffix++;
      }
      usedNames[finalName] = true;

      var target = 'worksheets/sheet' + sheetNum + '.xml';
      contentTypeOverrides.push(
        '<Override PartName="/xl/' + target + '" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      );
      wbSheetsXml.push(
        '<sheet name="' + escapeXml(finalName) + '" sheetId="' + sheetNum + '" r:id="rId' + sheetNum + '"/>'
      );
      wbRelsXml.push(
        '<Relationship Id="rId' + sheetNum + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="' + target + '"/>'
      );

      files.push({
        name: 'xl/' + target,
        content: buildWorksheetXml(sheet.headers, sheet.rows, sheet.colWidths)
      });
    });

    files.unshift(
      {
        name: '[Content_Types].xml',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
            '<Default Extension="xml" ContentType="application/xml"/>' +
            contentTypeOverrides.join('') +
          '</Types>'
      },
      {
        name: '_rels/.rels',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>'
      },
      {
        name: 'xl/workbook.xml',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
            '<sheets>' + wbSheetsXml.join('') + '</sheets>' +
          '</workbook>'
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
            wbRelsXml.join('') +
          '</Relationships>'
      },
      {
        name: 'xl/styles.xml',
        content: buildStylesXml()
      }
    );

    return buildZip(files);
  }

  var ORDER_HEADERS = [
    '訂單編號',
    '下單時間',
    '訂購姓名',
    '遮罩姓名',
    '連絡手機',
    '取貨方式',
    '郵寄地址',
    '數量',
    '運費',
    '總金額',
    '帳號後五碼',
    '匯款紀錄狀態',
    '備註',
    '處理進度'
  ];

  var ORDER_WIDTHS = [15, 18, 12, 12, 15, 12, 28, 8, 10, 12, 12, 22, 24, 20];

  function describeReceiptStatus(receiptImage) {
    var img = String(receiptImage || '').trim();
    if (!img) return '未上傳';
    if (/^https?:\/\//i.test(img)) return img;
    return '已上傳匯款截圖';
  }

  function buildOrderSheets(orders) {
    var list = Array.isArray(orders) ? orders : [];
    var totalQty = 0;
    var totalShipping = 0;
    var totalRevenue = 0;
    var statusCounts = {};

    var rows = list.map(function (o) {
      var qty = Number(o.quantity) || 0;
      var ship = Number(o.shippingFee) || 0;
      var total = Number(o.totalAmount) || 0;
      var st = o.status || '已下單（待確認付款）';
      totalQty += qty;
      totalShipping += ship;
      totalRevenue += total;
      statusCounts[st] = (statusCounts[st] || 0) + 1;

      var masked = o.maskedName || (global.PorkStore ? global.PorkStore.maskName(o.customerName) : '');
      return [
        o.id || '',
        formatTimestamp(o.createdAt),
        o.customerName || '',
        masked,
        o.phone || '',
        o.deliveryMethod === 'pickup' ? '店面自取' : '郵寄宅配',
        o.address || '',
        qty,
        ship,
        total,
        o.accountLast5 || '',
        describeReceiptStatus(o.receiptImage),
        o.note || '',
        st
      ];
    });

    var summaryRows = [
      ['總訂單筆數', list.length],
      ['總訂購份數', totalQty],
      ['總運費金額', totalShipping],
      ['總營業額（含運費）', totalRevenue]
    ];

    var cfgStatuses = (global.PorkConfig && Array.isArray(global.PorkConfig.statuses))
      ? global.PorkConfig.statuses
      : ['已下單（待確認付款）', '確認付款', '開始製作', '製完寄出', '製完自取', '完成訂單'];

    cfgStatuses.forEach(function (st) {
      summaryRows.push(['進度：' + st, statusCounts[st] || 0]);
    });

    return [
      {
        name: '訂單明細',
        headers: ORDER_HEADERS,
        rows: rows,
        colWidths: ORDER_WIDTHS
      },
      {
        name: '訂單統計',
        headers: ['統計項目', '數值'],
        rows: summaryRows,
        colWidths: [28, 16]
      }
    ];
  }

  function buildOrdersWorkbookBytes(orders) {
    return buildXlsxBytes(buildOrderSheets(orders));
  }

  function buildOrdersWorkbookBlob(orders) {
    var bytes = buildOrdersWorkbookBytes(orders);
    return new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);
  }

  function downloadOrders(orders, filename) {
    var blob = buildOrdersWorkbookBlob(orders);
    var finalName = filename || ('588鹹豬肉_訂單紀錄_' + formatDateStamp() + '.xlsx');
    triggerDownload(blob, finalName);
    return finalName;
  }

  var PorkXlsx = {
    ORDER_HEADERS: ORDER_HEADERS,
    buildOrdersWorkbookBytes: buildOrdersWorkbookBytes,
    buildOrdersWorkbookBlob: buildOrdersWorkbookBlob,
    downloadOrders: downloadOrders
  };

  global.PorkXlsx = PorkXlsx;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PorkXlsx;
  }
})(typeof window !== 'undefined' ? window : globalThis);
