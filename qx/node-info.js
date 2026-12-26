/*
 * 节点信息测试 (Quantumult X)
 * 用法：QX → 脚本 → 添加本地脚本/从文件导入，点运行；测哪个节点先切到哪个节点
 * [task_local] 写法示例：
 * event-interaction https://raw.githubusercontent.com/frankgoing/sub-gary/main/qx/node-info.js, tag=节点信息, img-url=https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Server.png, enabled=true
 */
// 节点信息测试：出口IP / 归属地 / 运营商 / 解锁 / 风险
// 在 Stash 脚本编辑器里直接运行，或作为定时脚本运行

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function get(url, headers) {
  const start = Date.now();
  let nodeTag = undefined;
  try { const prm = $environment.params; nodeTag = typeof prm === "string" ? prm : (prm && (prm.policy || prm.tag || prm.server || prm.name)) || undefined; } catch (e) {}
  return $task.fetch({ url, method: "GET", opts: nodeTag ? { policy: nodeTag } : {}, headers: Object.assign({ "User-Agent": UA }, headers || {}), timeout: 10 }).then(resp => ({
    err: null, status: resp.statusCode, headers: resp.headers || {}, body: resp.body || "", ms: Date.now() - start
  })).catch(e => ({ err: String(e), status: 0, headers: {}, body: "", ms: Date.now() - start }));
}
function json(r) { try { return JSON.parse(r.body); } catch (e) { return null; } }
function pick(o, keys) { const out = {}; keys.forEach(k => { if (o && o[k] !== undefined && o[k] !== "") out[k] = o[k]; }); return out; }

async function ipInfo() {
  const [a, b, c] = await Promise.all([
    get("https://ipinfo.io/json"),
    get("http://ip-api.com/json/?lang=zh-CN&fields=status,country,regionName,city,district,zip,lat,lon,timezone,isp,org,as,asname,reverse,mobile,proxy,hosting,query"),
    get("https://api.ip.sb/geoip"),
  ]);
  const i1 = json(a) || {}, i2 = json(b) || {}, i3 = json(c) || {};
  return {
    出口IP: i1.ip || i2.query || i3.ip || "获取失败",
    IPv6: null,
    国家: i2.country || i3.country || i1.country,
    地区: i2.regionName || i3.region,
    城市: i2.city || i3.city,
    区县: i2.district,
    邮编: i2.zip || i3.postal_code,
    坐标: (i2.lat !== undefined) ? i2.lat + "," + i2.lon : i1.loc,
    时区: i2.timezone || i3.timezone || i1.timezone,
    运营商ISP: i2.isp || i3.isp,
    组织Org: i2.org || i3.organization || i1.org,
    ASN: i2.as || i3.asn,
    ASN名称: i2.asname || i3.asn_organization,
    反向DNS: i2.reverse,
    移动网络: i2.mobile,
    代理标记: i2.proxy,
    机房IP: i2.hosting,
    延迟ms: a.ms,
  };
}

async function ipv6() {
  const urls = ["https://api-ipv6.ip.sb/geoip", "https://v6.ident.me/", "https://api6.ipify.org?format=json", "https://ipv6.icanhazip.com/", "https://api64.ipify.org?format=json"];
  const codes = [];
  for (const u of urls) {
    const r = await get(u);
    codes.push(r.status || r.err || 0);
    const j = json(r);
    const ip = (j && (j.ip || j.address)) || (r.body || "").trim();
    if (ip && ip.includes(":")) return ip;
  }
  return "无IPv6出口(探测状态 " + codes.join("/") + ")";
}

async function risk(ip) {
  const [a, b] = await Promise.all([
    get("https://ipapi.is/?q=" + ip),
    get("https://api.ipquery.io/" + ip + "?format=json"),
  ]);
  const i1 = json(a) || {}, i2 = json(b) || {};
  const loc = i1.location || {}, asn = i1.asn || {}, risk1 = i2.risk || {};
  return {
    IP类型: asn.type || (i1.is_datacenter ? "datacenter" : undefined),
    数据中心: i1.is_datacenter,
    VPN: i1.is_vpn !== undefined ? i1.is_vpn : risk1.is_vpn,
    Tor: i1.is_tor !== undefined ? i1.is_tor : risk1.is_tor,
    代理: i1.is_proxy !== undefined ? i1.is_proxy : risk1.is_proxy,
    滥用标记: i1.is_abuser,
    移动: i1.is_mobile,
    卫星: i1.is_satellite,
    风险分: risk1.risk_score,
    欺诈分: risk1.fraud_score,
    位置国家: loc.country,
    位置城市: loc.city,
  };
}

async function unlock() {
  const tests = {
    Netflix: async () => {
      const r = await get("https://www.netflix.com/title/81280792");
      if (r.status === 200) return "解锁(完整)";
      if (r.status === 404) return "仅自制剧";
      return "状态" + r.status;
    },
    YouTube: async () => {
      const r = await get("https://www.youtube.com/premium");
      const m = r.body.match(/"countryCode":"([A-Z]{2})"/) || r.body.match(/GL":"([A-Z]{2})"/);
      return (r.status === 200 ? "可用" : "状态" + r.status) + (m ? " 地区" + m[1] : "");
    },
    ChatGPT: async () => {
      const r = await get("https://chat.openai.com/cdn-cgi/trace");
      const m = r.body.match(/loc=([A-Z]{2})/);
      const r2 = await get("https://api.openai.com/compliance/cookie_requirements");
      return (r2.status !== 403 ? "可用" : "不支持地区") + (m ? " loc=" + m[1] : "");
    },
    Claude: async () => {
      const r = await get("https://claude.ai/cdn-cgi/trace");
      const m = r.body.match(/loc=([A-Z]{2})/);
      return "loc=" + (m ? m[1] : "?") + " 状态" + r.status;
    },
    Gemini: async () => {
      const r = await get("https://gemini.google.com/");
      if (/not available|isn't available|unsupported/i.test(r.body)) return "未解锁(地区不支持)";
      return r.status === 200 ? "可用" : "状态" + r.status;
    },
    DisneyPlus: async () => {
      const r = await get("https://www.disneyplus.com/");
      const m = r.body.match(/inSupportedLocation\s*[:=]\s*(true|false)/);
      if (m) return m[1] === "true" ? "解锁" : "未解锁";
      return r.body.includes("not available") ? "未解锁" : "状态" + r.status;
    },
    Spotify: async () => {
      const r = await get("https://www.spotify.com/");
      const m = r.body.match(/"country":"([A-Z]{2})"/) || r.body.match(/spotify\.com\/([a-z]{2})-/);
      return "状态" + r.status + (m ? " 地区" + m[1].toUpperCase() : "");
    },
    TikTok: async () => {
      const r = await get("https://www.tiktok.com/");
      const m = r.body.match(/"region":"([A-Z]{2})"/);
      return "状态" + r.status + (m ? " 地区" + m[1] : "");
    },
    PrimeVideo: async () => {
      const r = await get("https://www.primevideo.com/");
      const m = r.body.match(/currentTerritory["']?\s*[:=]\s*["']([A-Z]{2})/) || r.body.match(/"territory":"([A-Z]{2})"/);
      return m ? "解锁 地区" + m[1] : "状态" + r.status;
    },
    HBO_Max: async () => {
      const r = await get("https://www.max.com/");
      if (/not available in your|unavailable/i.test(r.body.slice(0,8000))) return "未解锁";
      const m = r.body.match(/"countryCode":"([A-Z]{2})"/) || r.body.match(/max\.com\/([a-z]{2})\//);
      return r.status === 200 ? "可用" + (m ? " 地区" + m[1].toUpperCase() : "") : "状态" + r.status;
    },
    Bahamut动画疯: async () => {
      const r = await get("https://ani.gamer.com.tw/ajax/token.php");
      const j = json(r);
      return j && j.sn ? "解锁" : "未解锁";
    },
    Abema: async () => {
      const r = await get("https://api.abema.io/v1/ip/check");
      const j = json(r);
      if (j && j.isoCountryCode) return j.isoCountryCode === "JP" ? "解锁 地区JP" : "未解锁(地区" + j.isoCountryCode + ")";
      return "状态" + r.status;
    },
    Bilibili港澳台: async () => {
      const r = await get("https://api.bilibili.com/pgc/player/web/playurl?avid=18281381&cid=29892777&qn=0&type=&otype=json&ep_id=183799&fourk=1");
      const j = json(r);
      return j && j.code === 0 ? "解锁" : "未解锁(code=" + (j ? j.code : "?") + ")";
    },
    Google搜索: async () => {
      const r = await get("https://www.google.com/");
      return "状态" + r.status + " " + r.ms + "ms";
    },
    Wikipedia: async () => {
      const r = await get("https://zh.wikipedia.org/");
      return "状态" + r.status + " " + r.ms + "ms";
    },
  };
  const names = Object.keys(tests);
  const results = await Promise.all(names.map(async (n) => {
    try { return [n, await tests[n]()]; } catch (e) { return [n, "错误 " + e]; }
  }));
  const out = {};
  results.forEach(([n, v]) => out[n] = v);
  return out;
}


async function dnsLeak() {
  const r = await get("https://edns.ip-api.com/json");
  const j = json(r) || {};
  const dns = j.dns || {};
  return { DNS服务器: dns.ip, DNS归属: dns.geo, 说明: "国外域名解析应走国外DoH, 若显示国内运营商即泄漏" };
}

async function blacklist(ip) {
  const rev = ip.split(".").reverse().join(".");
  const lists = { Spamhaus: "zen.spamhaus.org", SpamCop: "bl.spamcop.net", Barracuda: "b.barracudacentral.org", SORBS: "dnsbl.sorbs.net" };
  const out = {};
  await Promise.all(Object.keys(lists).map(async (n) => {
    const r = await get("https://dns.google/resolve?name=" + rev + "." + lists[n] + "&type=A");
    const j = json(r) || {};
    out[n] = j.Answer ? "已列入黑名单" : "干净";
  }));
  return out;
}

async function latency() {
  const targets = { Cloudflare: "https://www.cloudflare.com/cdn-cgi/trace", Google: "https://www.google.com/generate_204", GitHub: "https://github.com/", Apple: "https://www.apple.com/", Microsoft: "https://www.microsoft.com/", Telegram: "https://telegram.org/", X: "https://x.com/", Wikipedia: "https://zh.wikipedia.org/" };
  const out = {};
  await Promise.all(Object.keys(targets).map(async (n) => {
    const times = [];
    for (let i = 0; i < 3; i++) { const r = await get(targets[n]); if (r.status) times.push(r.ms); }
    out[n] = times.length ? Math.min(...times) + "ms (3次:" + times.join("/") + ")" : "不通";
  }));
  return out;
}

async function speed() {
  const url = "https://speed.cloudflare.com/__down?bytes=5000000";
  const start = Date.now();
  const r = await get(url);
  const sec = (Date.now() - start) / 1000;
  const bytes = r.body ? r.body.length : 0;
  return { 下载: bytes ? (bytes * 8 / sec / 1000000).toFixed(1) + " Mbps" : "测速失败", 用时: sec.toFixed(1) + "s", 数据量: (bytes / 1000000).toFixed(1) + "MB" };
}

async function moreUnlock(info) {
  // expect: 服务支持的国家(中文名), null=多国; blocked: 页面地区拦截文案
  const tests = {
    Hulu: ["https://www.hulu.com/", ["美国"]], Peacock: ["https://www.peacocktv.com/", ["美国"]],
    ParamountPlus: ["https://www.paramountplus.com/", null], BBC_iPlayer: ["https://www.bbc.co.uk/iplayer", ["英国"]],
    Crunchyroll: ["https://www.crunchyroll.com/", null], DAZN: ["https://www.dazn.com/", null],
    ESPN: ["https://www.espn.com/", null], TVB: ["https://www.tvb.com/", ["香港"]], Viu: ["https://www.viu.com/", null],
    DMM: ["https://www.dmm.com/", ["日本"]], U_NEXT: ["https://video.unext.jp/", ["日本"]],
    Niconico: ["https://www.nicovideo.jp/", ["日本"]], Copilot: ["https://copilot.microsoft.com/", null],
    Perplexity: ["https://www.perplexity.ai/", null], Grok: ["https://grok.com/", null],
    Steam: ["https://store.steampowered.com/", null], PlayStation: ["https://www.playstation.com/", null],
    Xbox: ["https://www.xbox.com/", null], PayPal: ["https://www.paypal.com/", null],
    Apple官网: ["https://www.apple.com/", null], DockerHub: ["https://hub.docker.com/", null],
    Reddit: ["https://www.reddit.com/", null],
  };
  const out = {};
  await Promise.all(Object.keys(tests).map(async (n) => {
    const [url, expect] = tests[n];
    const r = await get(url);
    const body = r.body.slice(0, 8000);
    const blocked = /not available in your|unavailable in your|not supported in your|geo.?block|outside (the )?(united states|uk|japan)|お住まいの地域|海外からは|地区限制|not available in this/i.test(body);
    if (r.status === 403 || r.status === 451) out[n] = "未解锁(HTTP " + r.status + " 机房IP常被拦)";
    else if (blocked) out[n] = "未解锁(页面地区拦截)";
    else if (expect && info && !expect.includes(info.国家)) out[n] = "未解锁(需" + expect.join("/") + "IP, 当前" + info.国家 + ")";
    else if (r.status === 200 && expect) out[n] = "解锁(地区符合)";
    else if (r.status === 200) out[n] = "仅连通(未验证地区)";
    else out[n] = "状态" + r.status;
  }));
  const usca = info && (info.国家 === "美国" || info.国家 === "加拿大");
  if (!usca) out.Talkatone = "未解锁(非美加IP)";
  else if (info.机房IP || info.代理标记) out.Talkatone = "未解锁(机房IP风控段 " + (info.ASN || "") + ")";
  else out.Talkatone = "可用(住宅IP)";
  return out;
}

async function googleRisk() {
  const r = await get("https://www.google.com/search?q=test");
  return { Google搜索: r.body.includes("/sorry/") || r.status === 429 ? "触发验证码/风控" : "正常 状态" + r.status };
}

(async () => {
  const info = await ipInfo();
  info.IPv6 = await ipv6();
  const [r, u, dl, bl, lat, sp, mu, gr] = await Promise.all([risk(info.出口IP), unlock(), dnsLeak(), blacklist(info.出口IP), latency(), speed(), moreUnlock(info), googleRisk()]);
  const report = { 节点信息: info, 风险情况: r, DNS泄漏检测: dl, IP黑名单: bl, Google风控: gr, 解锁情况: u, 更多解锁: mu, 延迟测试: lat, 下载测速: sp };
  const esc = (s) => String(s === undefined || s === null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;");
  const cc = (info.国家 === "美国" ? "US" : info.国家 === "香港" ? "HK" : info.国家 === "日本" ? "JP" : info.国家 === "新加坡" ? "SG" : info.国家 === "台湾" ? "TW" : info.国家 === "德国" ? "DE" : "");
  const norm = (v) => {
    v = String(v);
    const region = (v.match(/地区([A-Z]{2})/) || v.match(/loc=([A-Z]{2})/) || [])[1] || cc;
    if (/仅连通/.test(v)) return { good:false, warn:true, label:"仅连通 · [" + region + "]", sub:"页面可打开, 未验证地区解锁" };
    if (/未解锁|不可用|状态(0|4|5)|错误|疑似|触发/.test(v)) return { good:false, label:"不可用" + (region ? " · [" + region + "]" : ""), sub:v.replace(/状态/, "HTTP ") };
    return { good:true, label:"解锁" + (region ? " · [" + region + "]" : ""), sub:/状态200/.test(v) ? "HTTP 200" : v };
  };
  const item = (name, v) => {
    const n = norm(v);
    return `<div style="margin:12px 0 0;font-size:15px"><span>${n.good ? "✅" : n.warn ? "⚠️" : "❌"}</span> <b>${esc(name)}</b>&nbsp; <span style="color:${n.good ? "#0a9d6c" : n.warn ? "#e8930c" : "#e5484d"}">${esc(n.label)}</span>` +
      `<div style="color:#8a8a8e;font-size:12px;margin:2px 0 0 28px">${esc(n.sub)}</div></div>`;
  };
  const sec = (icon, t) => `<div style="color:#0a84ff;font-weight:700;margin:20px 0 2px;font-size:16px">${icon} ${t}</div>`;
  const row = (icon, k, v) => (v === undefined || v === "" || v === null) ? "" :
    `<div style="margin:8px 0 0">${icon} <span style="color:#8a8a8e">${esc(k)}</span>&nbsp; <b>${esc(v)}</b></div>`;
  let h = `<div style="font-family:-apple-system;font-size:15px;line-height:1.5;padding:2px">`;
  h += `<div style="background:rgba(10,132,255,.12);border-radius:12px;padding:10px 12px;margin:4px 0 2px"><div style="color:#8a8a8e;font-size:12px">🌐 出口 IP${(typeof $environment !== "undefined" && $environment.params) ? " · 节点 " + esc(typeof $environment.params === "string" ? $environment.params : JSON.stringify($environment.params)) : ""}</div><div style="font-size:22px;font-weight:800;color:#0a84ff;letter-spacing:.5px">${esc(info.出口IP)}</div><div style="font-size:13px;margin-top:2px">📍 ${esc([info.国家, info.地区, info.城市].filter(Boolean).join(" · "))} ${cc ? "[" + cc + "]" : ""}</div></div>`;
  h += sec("🌐","出口信息");
  h += row("🔢","IPv6", info.IPv6) + row("✉️","邮编", info.邮编) + row("📍","坐标", info.坐标) + row("🕐","时区", info.时区);
  h += row("🏢","运营商", info.运营商ISP) + row("🏛️","组织", info.组织Org) + row("🛣️","ASN", info.ASN);
  h += row("🏷️","IP 类型", info.机房IP ? "机房 IP" : "住宅/其他") + row("↩️","反向 DNS", info.反向DNS);
  h += sec("🛡️","风险情况");
  h += row("📊","风险分", r.风险分) + row("🎭","欺诈分", r.欺诈分);
  h += row("🕵️","VPN / Tor / 代理", [r.VPN, r.Tor, r.代理].map(x => x ? "是" : "否").join(" / "));
  h += row("🧭","DNS 服务器", dl.DNS服务器 + "（" + dl.DNS归属 + "）");
  h += row("🚫","IP 黑名单", Object.keys(bl).map(k => k + " " + bl[k]).join(" / "));
  h += item("Google 风控", gr.Google搜索);
  h += sec("🔓","IP解锁详情");
  Object.keys(u).forEach(k => h += item(k, u[k]));
  h += sec("🎬","更多解锁");
  Object.keys(mu).forEach(k => h += item(k, mu[k]));
  h += sec("⏱️","延迟测试");
  Object.keys(lat).forEach(k => h += row("📶", k, lat[k]));
  h += sec("🚀","下载测速");
  h += row("⬇️","速度", sp.下载) + row("⌛","用时", sp.用时);
  h += `</div>`;
  console.log(h);
  $done({ title: "节点解锁检测", htmlMessage: h });
})();
