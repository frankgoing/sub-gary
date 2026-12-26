// 节点信息测试：出口IP / 归属地 / 运营商 / 解锁 / 风险
// 在 Stash 脚本编辑器里直接运行，或作为定时脚本运行

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function get(url, headers) {
  return new Promise((resolve) => {
    const start = Date.now();
    $httpClient.get({ url, headers: Object.assign({ "User-Agent": UA }, headers || {}), timeout: 10 }, (err, resp, data) => {
      resolve({ err: err ? String(err) : null, status: resp ? resp.status : 0, headers: resp ? resp.headers : {}, body: data || "", ms: Date.now() - start });
    });
  });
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
  const r = await get("https://api64.ipify.org?format=json");
  const j = json(r);
  return j && j.ip.includes(":") ? j.ip : "无IPv6出口";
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
      return r.status === 200 ? "可用" : "状态" + r.status;
    },
    DisneyPlus: async () => {
      const r = await get("https://www.disneyplus.com/");
      return r.body.includes("not available") || r.body.includes("unavailable") ? "未解锁" : "状态" + r.status;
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
      return "状态" + r.status;
    },
    HBO_Max: async () => {
      const r = await get("https://www.max.com/");
      return "状态" + r.status;
    },
    Bahamut动画疯: async () => {
      const r = await get("https://ani.gamer.com.tw/ajax/token.php");
      const j = json(r);
      return j && j.sn ? "解锁" : "未解锁";
    },
    Abema: async () => {
      const r = await get("https://abema.tv/");
      return r.body.includes("not available") ? "未解锁" : "状态" + r.status;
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

async function moreUnlock() {
  const tests = {
    Hulu: "https://www.hulu.com/", Peacock: "https://www.peacocktv.com/", ParamountPlus: "https://www.paramountplus.com/",
    BBC_iPlayer: "https://www.bbc.co.uk/iplayer", Crunchyroll: "https://www.crunchyroll.com/", DAZN: "https://www.dazn.com/",
    ESPN: "https://www.espn.com/", TVB: "https://www.tvb.com/", Viu: "https://www.viu.com/",
    DMM: "https://www.dmm.com/", U_NEXT: "https://video.unext.jp/", Niconico: "https://www.nicovideo.jp/",
    Copilot: "https://copilot.microsoft.com/", Perplexity: "https://www.perplexity.ai/", Grok: "https://grok.com/",
    Steam: "https://store.steampowered.com/", PlayStation: "https://www.playstation.com/", Xbox: "https://www.xbox.com/",
    PayPal: "https://www.paypal.com/", Apple官网: "https://www.apple.com/", DockerHub: "https://hub.docker.com/",
  };
  const out = {};
  await Promise.all(Object.keys(tests).map(async (n) => {
    const r = await get(tests[n]);
    const blocked = /not available|unavailable in your|geo|地区|not supported/i.test(r.body.slice(0, 5000));
    out[n] = "状态" + r.status + (blocked ? " 疑似地区限制" : "");
  }));
  return out;
}

async function googleRisk() {
  const r = await get("https://www.google.com/search?q=test");
  return { Google搜索: r.body.includes("/sorry/") || r.status === 429 ? "触发验证码/风控" : "正常 状态" + r.status };
}

(async () => {
  const info = await ipInfo();
  info.IPv6 = await ipv6();
  const [r, u, dl, bl, lat, sp, mu, gr] = await Promise.all([risk(info.出口IP), unlock(), dnsLeak(), blacklist(info.出口IP), latency(), speed(), moreUnlock(), googleRisk()]);
  const report = { 节点信息: info, 风险情况: r, DNS泄漏检测: dl, IP黑名单: bl, Google风控: gr, 解锁情况: u, 更多解锁: mu, 延迟测试: lat, 下载测速: sp };
  const text = JSON.stringify(report, null, 2);
  console.log(text);
  $notification.post("节点信息测试", info.出口IP + " " + (info.国家 || "") + " " + (info.城市 || ""), text);
  $done({ title: "节点信息", content: info.出口IP + " " + (info.国家||"") + (info.城市||"") + " NF:" + u.Netflix + " GPT:" + u.ChatGPT + " 风险:" + r.风险分, icon: "network" });
})();
