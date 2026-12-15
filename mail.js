// 只在本机拼装未发送的邮件。发件账号由用户在邮件客户端选择。
(() => {
  "use strict";

  const prefix = "天曜府项目1栋四单元裙楼建筑物功能转换公示反馈意见+";
  const encoder = new TextEncoder();
  // 正文和附件均为 Base64，不含分隔符中的连字符。
  const boundary = "----Tianyaofu-Objection-Mixed";
  const crlf = "\r\n";

  // RFC 2047 每个编码词独立解码，按字符切开，首行含 Subject 字段也不超过 78 列。
  function encodeSubject(value) {
    const words = [];
    let bytes = [];
    for (const char of value) {
      const next = encoder.encode(char);
      if (bytes.length + next.length > 42) {
        words.push(btoa(String.fromCharCode(...bytes)));
        bytes = [];
      }
      bytes.push(...next);
    }
    words.push(btoa(String.fromCharCode(...bytes)));
    return words.map(word => "=?UTF-8?B?" + word + "?=").join(crlf + " ");
  }

  // 每 57 字节正好编码为 76 列。分块避免把整个文件展开成函数参数。
  function appendBase64(parts, bytes) {
    const block = 57 * 256;
    for (let i = 0; i < bytes.length; i += block) {
      const chunk = btoa(String.fromCharCode(...bytes.subarray(i, i + block)));
      parts.push(chunk.match(/.{1,76}/g).join(crlf) + crlf);
    }
  }

  // 仅识别常见文件头，不信任扩展名、浏览器 MIME 或原文件名。
  // 签字、证件内容及清晰度仍需本人核对。
  function formatOf(bytes) {
    const head = String.fromCharCode(...bytes.subarray(0, 16));
    if (head.startsWith("%PDF-")) return ["application/pdf", "pdf"];
    if (head.startsWith("\x89PNG\r\n\x1a\n")) return ["image/png", "png"];
    if (head.startsWith("\xff\xd8\xff")) return ["image/jpeg", "jpg"];
    if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return ["image/webp", "webp"];
    if (head.slice(4, 8) === "ftyp") {
      const brand = head.slice(8, 12);
      if (["heic", "heix", "hevc", "hevx", "heim", "heis"].includes(brand)) return ["image/heic", "heic"];
      if (["mif1", "msf1"].includes(brand)) return ["image/heif", "heif"];
    }
    return null;
  }

  // attachments[0] 为已签署的意见函，其后为身份证明和本人选择的其他材料。
  window.buildDraft = async function buildDraft({subject, body, attachments}) {
    if (typeof subject !== "string" || !subject.startsWith(prefix) ||
        !subject.slice(prefix.length).trim() || /[\u0000-\u001f\u007f\u2028\u2029{}【】]/.test(subject)) {
      throw new Error("请按公示格式填写邮件主题，在 + 号后写上真实姓名。");
    }
    if (typeof body !== "string" || !body.trim()) throw new Error("请先填写邮件正文。");
    if (!Array.isArray(attachments) || attachments.length < 2) {
      throw new Error("请同时选择已签署的意见函和有效身份证明复印件。");
    }
    const files = attachments.slice();
    if (files.some(file => !(file instanceof Blob) || !file.size)) {
      throw new Error("附件缺失或为空，请重新选择。");
    }
    if (files.reduce((sum, file) => sum + file.size, 0) > 15 * 1024 * 1024) {
      throw new Error("本页生成草稿支持合计不超过 15 MiB 的附件，请压缩后重试或在邮箱手动添加。");
    }

    const parts = [[
      "X-Unsent: 1",
      "To: longhglj@pnr.sz.gov.cn",
      "Subject: " + encodeSubject(subject),
      "Date: " + new Date().toUTCString().replace("GMT", "+0000"),
      "MIME-Version: 1.0",
      'Content-Type: multipart/mixed; boundary="' + boundary + '"',
      "",
      "--" + boundary,
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "", ""
    ].join(crlf)];
    appendBase64(parts, encoder.encode(body.replace(/\r\n?|\n/g, crlf)));

    const previous = [];
    for (const [index, file] of files.entries()) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const format = formatOf(bytes);
      if (!format) {
        throw new Error("第 " + (index + 1) + " 份附件格式无法识别，请选择 PDF、PNG、JPG、HEIC、HEIF 或 WEBP。");
      }
      if (previous.some(other => other.length === bytes.length && other.every((b, i) => b === bytes[i]))) {
        throw new Error("第 " + (index + 1) + " 份附件和前面的文件重复，请核对已签署的意见函及身份证明。");
      }
      previous.push(bytes);
      const [type, ext] = format;
      const base = index === 0 ? "signed-letter" : "document-" + String(index + 1).padStart(2, "0");
      const name = base + "." + ext;
      parts.push([
        "--" + boundary,
        'Content-Type: ' + type + '; name="' + name + '"',
        "Content-Transfer-Encoding: base64",
        'Content-Disposition: attachment; filename="' + name + '"',
        "", ""
      ].join(crlf));
      appendBase64(parts, bytes);
    }
    parts.push("--" + boundary + "--" + crlf);
    return new Blob(parts, {type: "message/rfc822"});
  };
})();
