/* 엑셀·CSV 파일을 2차원 배열로 바꾸는 워커. 파일은 이 브라우저 안에서만 읽는다. */
importScripts('vendor/xlsx.full.min.js');
onmessage = ({ data: buf }) => {
  try {
    const b = new Uint8Array(buf), bin = (b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf);
    let wb;
    if (bin) wb = XLSX.read(b, { type: 'array', raw: true });
    else { // CSV이거나, 확장자만 xls인 HTML 표
      let s;
      if (b[0] === 0xff && b[1] === 0xfe) s = new TextDecoder('utf-16le').decode(b);
      else try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { s = new TextDecoder('euc-kr').decode(b); }
      wb = XLSX.read(s.replace(/^\ufeff/, ''), { type: 'string', raw: true });
    }
    postMessage({ names: wb.SheetNames, sheets: wb.SheetNames.map(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '', blankrows: false })) });
  } catch (e) { postMessage({ error: /password|encrypt/i.test(e?.message) ? 'password' : 'read' }); }
};
