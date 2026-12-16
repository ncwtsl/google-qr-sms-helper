(() => {
  "use strict";

  // 诊断标记：用来区分"脚本没注入"和"注入了但这一页不该挂面板"
  try {
    window.__qrsmsLoaded = "2.21.0";
  } catch (e) {}

  const isCloudConsole = location.hostname === "console.cloud.google.com";
  // Google 的挑战路径段会在 iap / ipp 之间切换（2026-11 实测新账号落到 /challenge/ipp/qrcode），
  // 只认 iap 会让整个脚本在第 8 行 return —— 页面上一根毛都不出现，用户看到的就是"插件没反应"。
  const isQrPage = /\/challenge\/(iap|ipp)\/qrcode/.test(location.pathname);
  // ipp 是 2026-11 起的新版"用已绑定手机扫码"挑战（走 AccountsSignInUi），
  // 老的短信降级接口（DevicePhoneVerificationUi）在这类页面上不再受理。
  const isIppPage = /\/challenge\/ipp\//.test(location.pathname);
  // 降级成功后落在 /challenge/(iap|ipp)?idv_xdevice=1（短信页）：只挂提示，不干预跳转
  const isSmsPage = !isQrPage && /\/challenge\/(iap|ipp|uplevelingstep)/.test(location.pathname);
  // 2026-12 实测：ipp 扫码页的短链会 302 到 /devicephoneverification/consent。
  // 这个页面才是"要用绑定手机发一条短信"的入口，它的 MTflnb 接口能直接吐出短号和正文。
  const isDpvPage = /^\/devicephoneverification\//.test(location.pathname);
  if (!isCloudConsole && !isQrPage && !isSmsPage && !isDpvPage) return;
  if (window.__qrsmsPanelMounted) return;
  window.__qrsmsPanelMounted = true;

  // ---------------------------------------------------------------- UI
  // 默认收起成小圆点：不遮住 Google 卡片右下角的「下一步」
  const dot = document.createElement("div");
  dot.textContent = "⚡";
  dot.title = "Google 验证降级助手（点开）";
  dot.style.cssText =
    "position:fixed;right:14px;bottom:14px;z-index:2147483647;width:42px;height:42px;border-radius:50%;" +
    "background:#1a73e8;color:#fff;display:flex;align-items:center;justify-content:center;font-size:19px;" +
    "box-shadow:0 4px 14px rgba(0,0,0,.32);cursor:pointer;user-select:none;font-family:system-ui,sans-serif;";

  const panel = document.createElement("div");
  panel.style.cssText =
    "position:fixed;bottom:64px;right:14px;z-index:2147483647;background:#1a73e8;color:#fff;" +
    "padding:12px 14px;border-radius:10px;box-shadow:0 6px 22px rgba(0,0,0,.28);" +
    "font-family:system-ui,-apple-system,sans-serif;font-size:13px;display:none;" +
    "flex-direction:column;gap:8px;width:330px;max-height:calc(100vh - 110px);overflow:auto;";

  const title = document.createElement("div");
  title.style.cssText =
    "font-weight:600;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:8px;";
  title.textContent = "⚡ Google 验证降级助手 v" + (() => { try { return chrome.runtime.getManifest().version; } catch (e) { return "?"; } })();
  const x = document.createElement("span");
  x.textContent = "×";
  x.title = "收起";
  x.style.cssText = "cursor:pointer;opacity:.75;font-size:16px;line-height:1;";
  x.onclick = () => {
    panel.style.display = "none";
    dot.style.display = "flex";
  };
  title.appendChild(x);
  panel.appendChild(title);

  const statusEl = document.createElement("div");
  statusEl.style.cssText =
    "font-size:12px;color:#e8f0fe;word-break:break-word;line-height:1.5;max-height:220px;overflow:auto;white-space:pre-wrap;";
  panel.appendChild(statusEl);

  const btn = document.createElement("button");
  btn.style.cssText =
    "background:#fff;color:#1a73e8;border:none;padding:9px 12px;border-radius:6px;" +
    "font-weight:600;cursor:pointer;font-size:13px;";
  panel.appendChild(btn);

  // v2.20.3：ipp 扫码页给出的「手机直接打开」链接（shorturl?sc=<码>），不用相机扫码
  const copyBtn = document.createElement("button");
  copyBtn.style.cssText =
    "background:rgba(255,255,255,.16);color:#fff;border:1px solid rgba(255,255,255,.55);" +
    "padding:8px 10px;border-radius:6px;cursor:pointer;font-size:12px;display:none;";
  copyBtn.textContent = "📋 复制「手机直接打开」链接";
  panel.appendChild(copyBtn);

  const manualBtn = document.createElement("button");
  manualBtn.style.cssText =
    "background:transparent;color:#e8f0fe;border:1px solid rgba(255,255,255,.45);" +
    "padding:6px 10px;border-radius:6px;cursor:pointer;font-size:12px;display:none;";
  manualBtn.textContent = "手动粘贴二维码链接";
  panel.appendChild(manualBtn);

  // v2.21：ipp 扫码页专用 —— 在本机打开短信页，才能取到"要发什么短信"
  const openBtn = document.createElement("button");
  openBtn.style.cssText =
    "background:#fff;color:#1a73e8;border:none;padding:9px 12px;border-radius:6px;" +
    "font-weight:600;cursor:pointer;font-size:13px;display:none;";
  openBtn.textContent = "🔗 在本机打开短信页（看要发什么）";
  panel.appendChild(openBtn);

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = "粘贴 g.co/verify/... 或 devicephoneverification/begin?...";
  input.style.cssText =
    "display:none;width:100%;box-sizing:border-box;padding:6px 8px;border-radius:6px;" +
    "border:none;font-size:11px;color:#202124;";
  panel.appendChild(input);

  const logEl = document.createElement("div");
  logEl.style.cssText =
    "font-size:11px;color:#bcd4fb;line-height:1.45;max-height:140px;overflow:auto;white-space:pre-wrap;display:none;";
  panel.appendChild(logEl);

  document.body.appendChild(panel);
  document.body.appendChild(dot);
  dot.onclick = () => {
    dot.style.display = "none";
    panel.style.display = "flex";
  };

  const setStatus = (s) => {
    statusEl.textContent = s;
  };
  const setLog = (lines) => {
    if (!lines || !lines.length) return;
    logEl.style.display = "block";
    logEl.textContent = lines.join("\n");
  };

  // ---------------------------------------------------------------- 页面令牌
  function pageTokens() {
    const q = new URLSearchParams(location.search);
    const html = document.documentElement ? document.documentElement.innerHTML : "";
    const grab = (re) => (html.match(re) || [])[1] || "";
    const at = grab(/"SNlM0e"\s*:\s*"([^"]+)"/);
    const dshHtml = grab(/"Qzxixc"\s*:\s*"([^"]+)"/);
    let tlHtml = grab(/key:\s*['"]ds:0['"][^}]{0,160}?data:\["([^"]+)"/);
    if (!tlHtml) tlHtml = grab(/ADG-[A-Za-z0-9_\-]{20,}/);
    const tlUrl = q.get("TL") || q.get("tl") || "";
    const dshUrl = q.get("dsh") || "";
    return {
      at,
      dsh: dshHtml || dshUrl,
      tl: tlHtml || tlUrl,
      hasPageTokens: Boolean((dshHtml || dshUrl) && (tlHtml || tlUrl)),
    };
  }

  // ---------------------------------------------------------------- 二维码解析
  function toCanvas(el) {
    const w = el.naturalWidth || el.width || el.clientWidth || 0;
    const h = el.naturalHeight || el.height || el.clientHeight || 0;
    if (!w || !h) return null;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    try {
      ctx.drawImage(el, 0, 0, w, h);
    } catch (e) {
      return null;
    }
    return c;
  }

  async function decodeCanvas(c) {
    if ("BarcodeDetector" in window) {
      try {
        const det = new window.BarcodeDetector({ formats: ["qr_code"] });
        const codes = await det.detect(c);
        if (codes && codes.length && codes[0].rawValue) return codes[0].rawValue;
      } catch (e) {
        /* 平台不支持 barcode，落到 jsQR */
      }
    }
    if (typeof self.jsQR === "function") {
      try {
        const ctx = c.getContext("2d", { willReadFrequently: true });
        const img = ctx.getImageData(0, 0, c.width, c.height);
        const r = self.jsQR(img.data, c.width, c.height, { inversionAttempts: "attemptBoth" });
        if (r && r.data) return r.data;
      } catch (e) {
        /* canvas 被跨域图片污染 */
      }
    }
    return "";
  }

  async function extractQrUrlFromPage() {
    // 二维码里往往才是关键：devicephoneverification/begin?...&plt=...&dsh=...
    try {
      const dec = await decodeQrOnly();
      if (dec && /devicephoneverification\/begin\?/.test(dec)) return dec;
      if (dec && /g\.co\/verify\//.test(dec)) return dec.startsWith("http") ? dec : "https://" + dec;
    } catch (e) {}
    // 兜底：页面文本里印的短链
    const text = document.body ? document.body.innerText || "" : "";
    const short = text.match(/g\.co\/verify\/[A-Za-z0-9_-]+/);
    if (short) return "https://" + short[0];
    // 最后再扫一遍图片（非 begin 的结果也用）
    const media = Array.from(document.querySelectorAll("img, canvas"));
    media.sort((a, b) => (b.naturalWidth || b.width || 0) - (a.naturalWidth || a.width || 0));
    for (const el of media) {
      const cw = el.clientWidth || el.naturalWidth || 0;
      const ch = el.clientHeight || el.naturalHeight || 0;
      if (cw < 80 || ch < 80) continue;
      if (cw / ch < 0.7 || cw / ch > 1.45) continue;
      const c = toCanvas(el);
      if (!c) continue;
      const v = await decodeCanvas(c);
      if (v) return v.startsWith("http") ? v : "https://" + v.replace(/^\/+/, "");
    }
    const text2 = document.body ? document.body.innerText || "" : "";
    const short2 = text2.match(/g\.co\/verify\/[A-Za-z0-9_-]+/);
    if (short2) return "https://" + short2[0];
    return "";
  }

  async function decodeQrOnly() {
    const media = Array.from(document.querySelectorAll("img, canvas"));
    media.sort((a, b) => (b.naturalWidth || b.width || 0) - (a.naturalWidth || a.width || 0));
    for (const el of media) {
      const cw = el.clientWidth || el.naturalWidth || 0;
      const ch = el.clientHeight || el.naturalHeight || 0;
      if (cw < 80 || ch < 80) continue;
      if (cw / ch < 0.7 || cw / ch > 1.45) continue;
      const c = toCanvas(el);
      if (!c) continue;
      const v = await decodeCanvas(c);
      if (v) return v;
    }
    return "";
  }

  // ---------------------------------------------------------------- 跳转目标
  function stripParam(u, name) {
    return u
      .replace(new RegExp("([?&])" + name + "=[^&]*&?", "g"), "$1")
      .replace(/\?&/, "?")
      .replace(/[?&]$/, "");
  }

  function buildTarget() {
    const params = new URLSearchParams(location.search);
    let cont = params.get("continue") || "";
    if (cont && cont.startsWith("https://accounts.google.com/uplevelingstep/")) {
      cont = stripParam(cont, "idv_xdevice");
      cont = cont.replace(/([?&])authuser(&|$)/, "$1authuser=0$2");
      return cont + (cont.includes("?") ? "&" : "?") + "idv_xdevice=1";
    }
    let t = stripParam(
      location.href.replace(/\/challenge\/(iap|ipp)\/qrcode/, "/challenge/$1"),
      "idv_xdevice"
    );
    return t + (t.includes("?") ? "&" : "?") + "idv_xdevice=1";
  }

  // ---------------------------------------------------------------- 主流程
  async function runDowngrade(manualQr) {
    btn.disabled = true;
    btn.textContent = "处理中…";
    manualBtn.style.display = "none";
    try {
      const pt = pageTokens();
      let qrUrl = manualQr || "";

      setStatus(
        `页面令牌：tl ${pt.tl ? "✓" : "✗"} / dsh ${pt.dsh ? "✓" : "✗"} / at ${pt.at ? "✓" : "✗"}`
      );

      if (!pt.hasPageTokens && !qrUrl) {
        setStatus("页面没带令牌，正在识别二维码…");
      }
      if (!qrUrl) {
        try {
          qrUrl = await extractQrUrlFromPage();
        } catch (e) {}
      }
      if (!pt.hasPageTokens && !qrUrl) throw new Error("没识别到二维码，点「手动粘贴二维码链接」");
      setStatus(
        (pt.hasPageTokens ? "先用页面令牌发 RPC" : "用二维码取 begin 页令牌") +
          (qrUrl ? "（二维码：" + qrUrl.slice(-20) + "）" : "") +
          "\n正在执行 MypxBd / consent / YDtwf…"
      );

      const res = await chrome.runtime.sendMessage({
        action: "downgradeQr",
        at: pt.at,
        dsh: pt.dsh,
        tl: pt.tl,
        qrUrl,
      });
      if (!res) throw new Error("后台无响应（扩展刚被重载？刷新页面再试）");
      setLog(res.log);

      if (res.error) throw new Error(res.error);

      if (!res.hit) {
        const so = res.smsOut;
        if (res.reason === "qr-only" && so && so.to) {
          // Google 这一版走的是「上行短信」：不是它发验证码，而是让你用那台手机发一条指定短信
          setStatus(
            "📨 Google 这次要的是「用那台手机发一条短信」，不是它发验证码给你。\n\n" +
              "① 收件人（短号）：" + so.to + "\n" +
              "② 正文（照抄，一个字都别改）：\n" + so.body + "\n\n" +
              "用那台尾号 36 的手机把这条短信发到 " + so.to + "，发完本页会自动通过。\n" +
              "⚠️ 正文里的一次性令牌跟当前会话绑定：一旦刷新页面或换新码，就要重新点按钮取一次。"
          );
          copyBtn.style.display = "block";
          copyBtn.onclick = async () => {
            try {
              await navigator.clipboard.writeText(so.body);
              setStatus("📋 已复制短信正文 —— 用那台手机发到 " + so.to + " 即可。");
            } catch (e) {
              setStatus("复制失败，请手动选中上面的正文复制。");
            }
          };
          btn.disabled = false;
          btn.textContent = "重新获取短信正文";
          manualBtn.style.display = "block";
          return;
        }
        const reasons = {
          "qr-only":
            "⚠️ Google 这次只开了「用已绑定的那台手机」这一种验证（页面原文：在号码为 ••• •••••45 的手机上扫码）。\n" +
            "已试过：直接把短信服务接口换成它自己的令牌（HTTP 200）→ 服务端回 [13]；直接开 /devicephoneverification/consent → 302 error。\n" +
            "→ 唯一的办法是用上面那个「手机直接打开」链接，在那台绑定手机上完成；或者换一个账号。",
          "at-mismatch":
            "⚠️ 挑战页与短信页的访问令牌不是同一套（HTTP 400），服务端拒收老的短信接口。",
          "no-uuid":
            "❌ 短信页没下发验证会话 UUID：这次挑战没有可用的短信通道。",
        };
        const diag = (res.diag || []).join(" · ");
        setStatus(
          "❌ 未拿到 [3,null,4]" +
            (diag ? "（" + diag + "）" : "") +
            "\n" +
            (reasons[res.reason] ||
              "服务端返回 HTTP " + res.ydStatus + "：" + (res.ydResp || res.reason || "未知") + "\n返回体里没有回落状态，流程未生效。") +
            "\n想再来一次请先按 F5 刷新本页拿新二维码——同一张二维码只能用一次。"
        );
        btn.disabled = false;
        btn.textContent = "F5 刷新后再点这里";
        manualBtn.style.display = "block";
        return;
      }

      setStatus("✅ 命中 [3,null,4]，正在跳转短信验证选择页…");
      try {
        sessionStorage.setItem("qrsms_ipad", "1");
      } catch (e) {}
      location.replace(buildTarget());
    } catch (e) {
      setStatus("❌ " + ((e && e.message) || e));
      btn.disabled = false;
      btn.textContent = "F5 刷新后再点这里";
      manualBtn.style.display = "block";
    }
  }

  // ---------------------------------------------------------------- 上行短信（设备验证）
  // Google 的 /devicephoneverification/consent 是"设备对设备"验证流：不发验证码给你，
  // 而是让你用绑定的那台手机主动发一条短信到短号。短信正文里带一次性令牌。
  // MTflnb 就是取这条模板的接口（2026-12 实测返回 ["96831","Send this code ... (xxxx)"]）。
  async function dpvSmsInfo() {
    const q = new URLSearchParams(location.search);
    const rid = q.get("request_id") || "";
    const html = document.documentElement ? document.documentElement.innerHTML : "";
    const at = (html.match(/"SNlM0e"\s*:\s*"([^"]+)"/) || [])[1] || "";
    const sid = (html.match(/"FdrFJe"\s*:\s*"([^"]+)"/) || [])[1] || "";
    if (!rid) return { ok: false, err: "URL 里没有 request_id（这一页不是短信验证页）" };
    if (!at) return { ok: false, err: "页面还没下发 at 令牌，等两秒再点一次" };

    const rpc = async (id, params, sp) => {
      const body =
        "f.req=" +
        encodeURIComponent(JSON.stringify([[[id, JSON.stringify(params), null, "generic"]]])) +
        "&at=" +
        encodeURIComponent(at);
      const u =
        "/devicephoneverification/_/DevicePhoneVerificationUi/data/batchexecute?rpcids=" +
        id +
        "&source-path=" +
        encodeURIComponent(sp) +
        (sid ? "&f.sid=" + encodeURIComponent(sid) : "") +
        "&hl=zh-CN&rt=c";
      const r = await fetch(u, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body,
      });
      return { status: r.status, text: await r.text() };
    };

    const tries = [[rid], [rid, "96831"], [rid, null]];
    const trace = [];
    for (const params of tries) {
      let r;
      try {
        r = await rpc("MTflnb", params, "/devicephoneverification/verify");
      } catch (e) {
        return { ok: false, err: "请求被拦：" + ((e && e.message) || e) };
      }
      trace.push("MTflnb" + JSON.stringify(params) + "=" + r.status);
      if (r.status !== 200) continue;
      const un = r.text.replace(/\\"/g, '"');
      const m = un.match(/\[\s*"(\d{4,9})"\s*,\s*"([^"]{10,400})"\s*\]/);
      if (m) return { ok: true, short: m[1], text: m[2], rid, trace };
    }
    return { ok: false, err: "MTflnb 没返回短信模板（" + trace.join(" ") + "）", trace };
  }

  // ---------------------------------------------------------------- 挂载
  if (isQrPage) {
    // 调试：直接把二维码真实内容、页面文本短链上报到本地 sink（content 端直连，绕开 SW）
    const debug = location.hash.includes("qrsms-debug");
    const sink = (name, data) => {
      if (!debug) return;
      try {
        fetch("http://127.0.0.1:8799/", {
          method: "POST",
          body: JSON.stringify({ name, data }),
        }).catch(() => {});
      } catch (e) {}
    };
    setTimeout(async () => {
      try {
        const decoded = await decodeQrOnly();
        const printed = (document.body.innerText || "").match(/g\.co\/verify\/[A-Za-z0-9_-]+/);
        const imgs = Array.from(document.querySelectorAll("img")).map(
          (i) => (i.src || "").slice(0, 60) + "|" + (i.naturalWidth || 0) + "x" + (i.naturalHeight || 0)
        );
        sink(
          "qr-probe",
          JSON.stringify(
            { decoded, printed: printed ? printed[0] : "", url: location.href, imgs },
            null,
            2
          )
        );
        let ippDirect = "";
        if (isIppPage) {
          const scm = String(printed ? printed[0] : "").match(/verify\/([A-Za-z0-9]{5,20})/);
          if (scm) {
            ippDirect = "https://accounts.google.com/shorturl?ns=1&sc=" + scm[1] + "&src=1";
          }
        }
        if (ippDirect) {
          copyBtn.style.display = "block";
          openBtn.style.display = "block";
          openBtn.onclick = () => {
            location.href = ippDirect;
          };
          copyBtn.onclick = async () => {
            try {
              await navigator.clipboard.writeText(ippDirect);
              copyBtn.textContent = "✅ 已复制，去手机上打开";
            } catch (e) {
              copyBtn.textContent = "复制失败，请手动选中上面的链接";
            }
            setTimeout(() => {
              copyBtn.textContent = "📋 复制「手机直接打开」链接";
            }, 3200);
          };
        }
        setStatus(
          decoded
            ? ippDirect
              ? "✅ 已识别 ipp 扫码验证页（这一页要你用绑定手机扫码，不是填号码）。\n📱 手机直接打开（把整段链接发到手机上，不用相机扫）：\n" +
                ippDirect +
                "\n\n💡 想看要发什么短信：点「🔗 在本机打开短信页」，插件会把短号和正文列出来。\n" +
                "⚠️ Google 会校验是不是绑定的那台手机。"
              : "✅ 已识别页面二维码，点下面按钮一键降级到短信选择框。"
            : "⚠️ 没解出二维码，可用「手动粘贴二维码链接」兜底。\n页面短链：" +
                (printed ? printed[0] : "无")
        );
        btn.textContent = "⚡ 手动降级到短信页（ipp 页通常降不了）";
        btn.onclick = () => runDowngrade("");
      } catch (e) {
        setStatus("探测异常：" + ((e && e.message) || e));
      }
    }, 2000);
  }
  if (isDpvPage) {
    btn.style.display = "none";
    manualBtn.style.display = "none";
    let dpvText = "";
    let dpvShort = "";
    const loadSms = async () => {
      setStatus("⏳ 正在向 Google 取「这次要发的那条短信」…");
      const r = await dpvSmsInfo();
      if (!r.ok) {
        setStatus(
          "❌ 没取到短信模板\n" +
            r.err +
            "\n\n你可以直接在页面上点「发送短信」，然后看手机上会出现什么；" +
            "或者在手机上扫码，Google 会把要发的短信内容显示在那里。"
        );
        return;
      }
      dpvShort = r.short;
      dpvText = r.text;
      const token = (dpvText.match(/\(([A-Za-z0-9]{6,20})\)/) || [])[1] || "";
      setStatus(
        "📨 这一版 Google 不发验证码，而是要你**用绑定的那台手机发一条短信**。\n\n" +
          "收件人（短号）：" +
          dpvShort +
          "\n\n正文（一字不能改）：\n" +
          dpvText +
          (token ? "\n\n其中 (" + token + ") 是本次会话的一次性令牌。" : "") +
          "\n\n① 复制正文 → ② 在绑定手机上新建短信，收件人填 " +
          dpvShort +
          " → 发送 → ③ 回到本页，Google 会自动校验通过。"
      );
      copyBtn.style.display = "block";
      copyBtn.textContent = "📋 复制短信正文";
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(dpvText);
          copyBtn.textContent = "✅ 正文已复制";
        } catch (e) {
          copyBtn.textContent = "复制失败，请手动选中正文";
        }
        setTimeout(() => {
          copyBtn.textContent = "📋 复制短信正文";
        }, 3200);
      };
      // 再来一个：整条短信（短号+正文）一起复制，方便粘贴到手机短信 App
      setLog(["短号=" + dpvShort, "正文=" + dpvText, "request_id=" + r.rid, "trace=" + (r.trace || []).join(" ")]);
    };
    setTimeout(loadSms, 800);
    setTimeout(loadSms, 4000);
  }
  if (isSmsPage) {
    // 短信页诊断/无人值守：URL 带 #qrsms-debug 时把页面控件结构 dump 到本地 sink
    const smsDebug = /qrsms-(debug|fill)/.test(location.hash) || (() => {
      try {
        return sessionStorage.getItem("qrsms_dbg") === "1";
      } catch (e) {
        return false;
      }
    })();
    const sinkSms = (name, data) => {
      if (!smsDebug) return;
      try {
        fetch("http://127.0.0.1:8799/", { method: "POST", body: JSON.stringify({ name, data }) }).catch(() => {});
      } catch (e) {}
    };
    const dumpSmsDom = () => {
      const out = {
        url: location.href,
        selects: Array.from(document.querySelectorAll("select")).map((s) => ({
          name: s.name,
          id: s.id,
          jsname: s.getAttribute("jsname"),
          aria: s.getAttribute("aria-label"),
          cls: (s.className || "").toString().slice(0, 80),
          value: s.value,
          options: Array.from(s.options)
            .slice(0, 8)
            .map((o) => (o.textContent || "").trim() + " = " + o.value),
          optCount: s.options.length,
        })),
        telInputs: Array.from(
          document.querySelectorAll('input[type="tel"], input[name="phoneNumber"], input[jsname="YPqjbf"]')
        ).map((i) => ({
          type: i.type,
          name: i.name,
          jsname: i.getAttribute("jsname"),
          id: i.id,
          aria: i.getAttribute("aria-label"),
          value: i.value,
          outer: i.outerHTML.slice(0, 400),
        })),
        countryish: Array.from(document.querySelectorAll("[role='combobox'], [aria-haspopup='listbox'], [jsname]"))
          .slice(0, 30)
          .map((e) => ({
            tag: e.tagName,
            jsname: e.getAttribute("jsname"),
            role: e.getAttribute("role"),
            aria: e.getAttribute("aria-label"),
            text: (e.textContent || "").trim().slice(0, 40),
          })),
        buttons: Array.from(document.querySelectorAll("button")).map((b) => ({
          text: (b.textContent || "").trim().slice(0, 24),
          aria: b.getAttribute("aria-label"),
          jsname: b.getAttribute("jsname"),
        })),
      };
      sinkSms("sms-dom", JSON.stringify(out, null, 2));
    };
    const saved = (() => {
      let v = "";
      try {
        v = localStorage.getItem("qrsms_phone") || "";
      } catch (e) {}
      // 之前几轮重复写入会把输入框内容叠成 +57 52245757… 这种脏值，长度超限就重置
      const digits = v.replace(/[^\d]/g, "");
      if (!v || digits.length > 12) {
        v = "+57 3186522457";
        try {
          localStorage.setItem("qrsms_phone", v);
        } catch (e) {}
      }
      return v;
    })();
    const tip = document.createElement("div");
    tip.textContent =
      "✅ 已到短信页。下方填入接码号后点「填入并下一步」，收到 6 位码再手动填。\n" +
      "（+86 会被 Google 拒，用 +1/+44/+57 等）";
    panel.insertBefore(tip, btn);

    const phoneInput = document.createElement("input");
    phoneInput.type = "text";
    phoneInput.value = saved;
    phoneInput.placeholder = "+57 3186522457";
    phoneInput.style.cssText =
      "width:100%;box-sizing:border-box;padding:6px 8px;border-radius:6px;border:none;font-size:12px;color:#202124;";
    panel.insertBefore(phoneInput, btn);

    const setNative = (el, val) => {
      const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value");
      if (desc && desc.set) desc.set.call(el, val);
      else el.value = val;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    btn.style.display = "block";
    btn.textContent = "填入号码并点下一步";

    // Google 的区号选择器：优先原生 <select>，其次自定义 combobox（需点开列表再点选项）
    const applySelect = (s, opt) => {
      const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(s), "value");
      if (desc && desc.set) desc.set.call(s, opt.value);
      else s.value = opt.value;
      s.dispatchEvent(new Event("input", { bubbles: true }));
      s.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const findCountrySelect = (dialDigits) => {
      const sels = Array.from(document.querySelectorAll("select"));
      for (const s of sels) {
        const hit = Array.from(s.options).find((o) => {
          const t = (o.textContent || "") + " " + (o.value || "");
          return new RegExp("\\+\\s*" + dialDigits + "(?!\\d)").test(t) || o.value === dialDigits;
        });
        if (hit) return { s, opt: hit };
      }
      return null;
    };
    const switchCountry = (dialDigits) => {
      const sel = findCountrySelect(dialDigits);
      if (!sel) return "";
      applySelect(sel.s, sel.opt);
      return (sel.opt.textContent || "").trim();
    };
    const countryNow = () => {
      const s = document.querySelector("select");
      if (!s) return "";
      const o = s.selectedIndex >= 0 ? s.options[s.selectedIndex] : null;
      return o ? (o.textContent || "").trim() + " = " + o.value : "";
    };

    const fillAndNext = async () => {
      const raw = (phoneInput.value || "").trim();
      if (!raw) {
        setStatus("⚠️ 先填号码");
        return;
      }
      // 统一成完整国际格式：+573186522457
      const digits = raw.replace(/[^\d]/g, "");
      const full = "+" + digits;

      const field =
        document.querySelector("input#phoneNumberId") ||
        document.querySelector('input[type="tel"]') ||
        document.querySelector('input[name="phoneNumber"]') ||
        document.querySelector('input[jsname="YPqjbf"]');
      if (!field) {
        setStatus("⚠️ 没找到电话号码输入框，请手动填");
        return;
      }
      if (smsDebug) dumpSmsDom();

      // Google 的号码框会自己解析 "+57…" 并把国家切过去，
      // 所以一次性插完整国际号；别再走「切国家 + 只填本地号」那条路（那条会叠成 18 位）。
      field.focus();
      try {
        field.select();
      } catch (e) {}
      try {
        document.execCommand("delete", false);
      } catch (e) {}
      setNative(field, "");
      // v2.19: 清空会让受控输入立刻回填「+国家码」，等它重排完再插，否则会和旧值叠成 18 位
      await new Promise((r) => setTimeout(r, 180));
      try {
        document.execCommand("insertText", false, full);
      } catch (e) {}
      let got = (field.value || "").replace(/[^\d]/g, "");
      if (got !== digits) {
        setNative(field, full);
        got = (field.value || "").replace(/[^\d]/g, "");
      }

      const combo = document.querySelector('div[role="combobox"]');
      const country = combo ? (combo.textContent || "").replace(/\s+/g, " ").trim() : "";
      const ok = got === digits;
      setStatus(
        (ok ? "✅ " : "⚠️ ") +
          "号码：" +
          (field.value || "（空）") +
          "\n国家：" +
          (country || "未识别") +
          "\n" +
          (ok
            ? "长度正确（" + got.length + " 位），正在点「下一步」…"
            : "长度不对（该是 " + digits.length + " 位，实得 " + got.length + " 位），已停止，没有提交。")
      );
      if (!ok) return;

      setTimeout(() => {
        const next = Array.from(document.querySelectorAll("button")).find(
          (b) => /^(下一步|Next)$/.test((b.textContent || "").trim()) && b.getBoundingClientRect().width > 0
        );
        if (next) {
          next.click();
          setStatus("✅ 已提交 " + full + "，等短信到达后填 6 位码。");
        } else {
          setStatus("✅ 已填入 " + full + "，请手动点「下一步」。");
        }
      }, 600);
      try {
        localStorage.setItem("qrsms_phone", raw);
      } catch (e) {}
    };

    btn.onclick = fillAndNext;

    // 盯住 Google 的「出了点问题」弹窗：它是 Google 服务端拒绝，不是插件没跑
    let lastDialogText = "";
    const watchDialog = () => {
      const d = document.querySelector("[role=dialog],[role=alertdialog]");
      const txt = d ? (d.innerText || "").replace(/\s+/g, " ").trim() : "";
      if (!txt) {
        lastDialogText = "";
        return;
      }
      if (!/出了点问题|抱歉|retry|went wrong/i.test(txt)) return;
      if (txt === lastDialogText) return;
      lastDialogText = txt;
      setStatus(
        "❌ Google 拒绝了这次提交：" +
          txt.slice(0, 80) +
          "\n\n这通常不是插件的问题，而是 Google 侧风控：" +
          "\n· 号码被当成虚拟号/接码号（换国家或号段再试）" +
          "\n· 账号或当前 IP 已进风控（换账号、换 IP）" +
          "\n\n点下面的按钮 → 重新开始，然后要重新取二维码。"
      );
      btn.textContent = "重新开始（重新取二维码）";
      btn.onclick = () => {
        const d2 = document.querySelector("[role=dialog],[role=alertdialog]");
        const rb = d2
          ? Array.from(d2.querySelectorAll("button,div[role=button]")).find((b) =>
              /重新开始|Restart/i.test(b.textContent || "")
            )
          : null;
        if (rb) rb.click();
        else location.href = location.origin + "/restart";
      };
    };
    setInterval(watchDialog, 1500);
    if (smsDebug) {
      dumpSmsDom();
      if (location.hash.includes("qrsms-fill")) setTimeout(fillAndNext, 1500);
    }
  } else if (isCloudConsole) {
    setStatus("第一步：点击右上角终端图标 [>_] 唤出 Verify 弹窗");
    btn.textContent = "1. 自动点击 Cloud Shell 终端图标";
    btn.onclick = () => {
      const shellBtn = document.querySelector(
        'button[aria-label*="Cloud Shell"], button[mattooltip*="Cloud Shell"], [id*="cloudshell"]'
      );
      if (!shellBtn) {
        setStatus("⚠️ 未找到终端按钮，请手动点右上角 [>_] 图标");
        return;
      }
      shellBtn.click();
      setStatus("✅ 已点终端图标，等待 Verify 按钮出现…");
      setTimeout(() => {
        const v = Array.from(document.querySelectorAll("button, a")).find(
          (b) => (b.textContent || "").trim() === "Verify"
        );
        if (v) {
          v.click();
          setStatus("✅ 已点 Verify，等待二维码页");
        } else {
          setStatus("⚠️ 没找到 Verify 按钮，请手动点");
        }
      }, 2500);
    };
  } else {
    let ippSc = "";
    if (isIppPage) {
      const m = (document.body.innerText || "").match(/g\.co\/verify\/([A-Za-z0-9]{5,20})/);
      ippSc = m ? m[1] : "";
    }
    if (isIppPage && ippSc) {
      const direct = "https://accounts.google.com/shorturl?ns=1&sc=" + ippSc + "&src=1";
      setStatus(
        "已识别新版扫码验证页（ipp）。\n" +
          "📱 手机直接打开（不用相机扫码，把整段链接发到手机上）：\n" +
          direct +
          "\n\n💡 想知道要发什么短信：点下面「🔗 在本机打开短信页」，插件会把短号和正文列出来。\n" +
          "⚠️ Google 会校验你是不是绑定的那台手机。"
      );
      copyBtn.style.display = "block";
      openBtn.style.display = "block";
      openBtn.onclick = () => {
        location.href = direct;
      };
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(direct);
          copyBtn.textContent = "✅ 已复制，去手机上打开";
        } catch (e) {
          copyBtn.textContent = "复制失败，请手动选中上面的链接";
        }
        setTimeout(() => {
          copyBtn.textContent = "📋 复制「手机直接打开」链接";
        }, 3200);
      };
    } else {
      setStatus(
        (isIppPage
          ? "已识别新版扫码验证页（ipp）。点按钮试降级——若 Google 只给「用已绑定手机扫码」，面板会明确告诉你，别再反复点（每点一次都会换一张码）。"
          : "已检测到二维码验证页。插件不会自动跳转 —— 点下面的按钮才会降级。")
      );
    }
    btn.textContent = "⚡ 手动降级到短信页";
    btn.onclick = () => runDowngrade("");
    // 调试/无人值守触发：URL 带 #qrsms-auto 或 sessionStorage.qrsms_auto=1 时自动跑一次
    let auto = false;
    try {
      auto = sessionStorage.getItem("qrsms_auto") === "1";
    } catch (e) {}
    if (!auto && location.hash.includes("qrsms-auto")) auto = true;
    // v2.19: 扫码页默认「绝不自动降级」——必须由用户点面板按钮才跳短信页
    // 无人值守场景保留显式开关：URL 带 #qrsms-auto 或 sessionStorage.qrsms_auto=1
    if (auto) {
      setTimeout(() => runDowngrade(""), 1200);
    }
    manualBtn.onclick = () => {
      input.style.display = "block";
      input.focus();
      btn.disabled = false;
      btn.textContent = "用粘贴的链接降级";
      btn.onclick = () => {
        const v = input.value.trim();
        if (!v) return;
        runDowngrade(v);
      };
      setStatus("粘贴二维码里的链接（g.co/verify/... 或 devicephoneverification/begin?...）");
    };
  }
})();



