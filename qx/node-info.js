/*
 * 节点全能检测 · Quantumult X event-interaction
 * 融合: IP风险检测 + 节点解锁检测 + 节点阻断检测 + 节点信息(延迟/测速/DNS/黑名单/更多解锁)
 * 长按节点运行, 测哪个节点长按哪个。
 * [task_local]
 * event-interaction https://raw.githubusercontent.com/frankgoing/sub-gary/main/qx/node-info.js, tag=节点全能检测, img-url=shield.lefthalf.filled.system, enabled=true
 */
var $persistentStore={read:function(k){try{return $prefs.valueForKey(k);}catch(e){return null;}},write:function(v,k){try{return $prefs.setValueForKey(v,k);}catch(e){return false;}}};
function __part(fn){return new Promise(function(resolve){var done=false;function finish(v){if(!done){done=true;resolve(v&&v.htmlMessage?v.htmlMessage:"<div>"+((v&&v.content)||"无结果")+"</div>");}}setTimeout(function(){finish({content:"⏱️ 该部分检测超时"});},45000);try{fn(finish);}catch(e){finish({content:"检测异常: "+e});}});}
function __IPfengxian($done){
/**
 * IP风险检测 · Quantumult X event-interaction 脚本
 * 由 Loon generic 脚本移植而来，原作者 MaYIHEI
 *
 * 使用: 在 QX 首页「服务器」列表长按目标节点或策略组 → 执行「IP风险检测」
 *
 * @Author: MaYIHEI <https://github.com/MaYIHEI/paperclip>（原 Loon 版本）
 * @Reference: @Roddy-D <https://github.com/Roddy-D/Loon_plugins>
 * @Reference: @xykt <https://github.com/xykt/IPQuality>
 * @Channel: Telegram 频道 https://t.me/mayihei
 * @Updated: 2026-07-19
 *
 * ===== Quantumult X =====
 * [task_local]
 * event-interaction https://raw.githubusercontent.com/frankgoing/sub-gary/refs/heads/main/sub-fix/sub-flies-main/Qutuanmult%20x/jiedianjiance#mask_ip=false&map_notification=false, tag=IP风险检测, img-url=shield.lefthalf.filled.system, enabled=true
 *
 * 两个开关通过脚本 URL 井号后的参数控制（QX $environment.variables），改参数即可切换：
 *   mask_ip=true|false          是否打码显示 IP（默认 false）
 *   map_notification=true|false 是否在完成后额外推送一条含地图链接的通知（默认 false）
 *
 * 本版本只保留「基础信息」「IP 类型属性」「风险评分」三块，流媒体/AI 检测、风险因素、数据状态审计已移除。
 *
 * 与 Loon 版本的差异（QX 平台限制所致）：
 * - QX 没有 Loon 的 $utils.ipasn/ipaso 本地库查询，网络信息完全依赖在线数据源。
 * - QX 的聚合接口请求不强制 ALPN=h2（QX 无此参数），不影响结果，仅可能略慢。
 * - $done() 仅使用 title/htmlMessage/content 字段，Loon 的 icon、title-color 面板着色在 QX 上无对应项，
 *   风险等级颜色仍完整保留在 htmlMessage 内的文字颜色中。
 */

const SCRIPT_VERSION = "2026-07-19.r9-qx";
const IPPURE_URL = "https://my.ippure.com/v1/info";
const IPIFY_URL = "https://api4.ipify.org?format=json";
const IPAPI_URL = "https://api.ipapi.is/";
const IPAPI_COM_URL = "http://ip-api.com/json/";
const IPQUALITY_BACKEND = "https://ipinfo.check.place";
const USER_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";

// QX event-interaction: $environment.params 直接就是被长按的节点/策略组名称（字符串）。
const nodeName = typeof $environment !== "undefined" && $environment.params
    ? String($environment.params).trim()
    : "";
// QX 的 URL 井号参数会解析进 $environment.variables，用来替代 Loon 的 #!select 开关面板。
const scriptArgs = typeof $environment !== "undefined" && $environment.variables
    ? $environment.variables
    : {};
const maskIP = readSwitch("mask_ip", false);
const mapNotificationEnabled = readSwitch("map_notification", false);

console.log(`[INFO] IP风险检测 ${SCRIPT_VERSION}`);
console.log(`[INFO] 节点: ${nodeName || "未获取"}`);

if (!nodeName) {
    finishError("未获取到节点或策略组名称");
} else {
    run().catch((error) => finishError(`检测异常: ${errorMessage(error)}`));
}

async function run() {
    const discovery = await discoverIP();
    if (!discovery.ip) throw new Error("无法获取所选节点的出口 IP");

    const ip = discovery.ip;
    const data = await collectDatabases(ip, discovery);
    render(ip, data);
}

async function discoverIP() {
    const definitions = [
        ["ipinfo.check.place", requestText(`${IPQUALITY_BACKEND}/cdn-cgi/trace`)],
        ["myip.check.place", requestText("https://myip.check.place")],
        ["ip-api", requestJson(`${IPAPI_COM_URL}?fields=status,message,query`)],
        ["ipify", requestJson(IPIFY_URL)],
        ["ident.me", requestText("https://v4.ident.me/")],
        ["icanhazip", requestText("https://ipv4.icanhazip.com/")],
        ["IPPure", requestIppure()],
        ["ipapi", requestJson(IPAPI_URL)],
    ];
    const settled = await Promise.all(definitions.map((item) => capture(item[1])));
    const observations = [];
    let ippure = null;
    let ippureError = "";
    let ipapi = null;

    definitions.forEach((item, index) => {
        const result = settled[index];
        if (!result.ok) {
            if (item[0] === "IPPure") ippureError = result.error;
            console.log(`[WARN] 出口探针 ${item[0]}: ${result.error}`);
            return;
        }
        const value = result.value;
        if (item[0] === "IPPure") ippure = value;
        if (item[0] === "ipapi") ipapi = value;
        const candidate = item[0] === "ipinfo.check.place"
            ? cloudflareTraceIP(value)
            : item[0] === "ip-api"
                ? value && value.query
                : item[0] === "ipify"
                    ? value && value.ip
                    : item[0] === "IPPure" || item[0] === "ipapi"
                        ? value && value.ip
                        : String(value || "").trim();
        const normalizedCandidate = normalizeIPAddress(candidate);
        if (normalizedCandidate) observations.push({
            source: item[0],
            ip: normalizedCandidate,
        });
    });

    if (!observations.length) {
        return { ip: "", ippure: null, ipapi: null, probe: { matched: 0, total: 0 } };
    }

    const counts = {};
    observations.forEach((item) => {
        counts[item.ip] = (counts[item.ip] || 0) + 1;
    });
    // 优先 IPv4 出口（部分数据库不支持 IPv6 查询）：从 IPv4 观测中选，没有 IPv4 才用 IPv6
    const ipv4Observations = observations.filter((item) => isIPv4(item.ip));
    const preferredPool = ipv4Observations.length ? ipv4Observations : observations;
    const backendObservation = preferredPool.find((item) => item.source === "ipinfo.check.place")
        || preferredPool.find((item) => item.source === "myip.check.place");
    const ip = backendObservation ? backendObservation.ip : preferredPool
        .map((item) => item.ip)
        .sort((left, right) => {
            const countDiff = counts[right] - counts[left];
            if (countDiff) return countDiff;
            const ipv4Diff = Number(isIPv4(right)) - Number(isIPv4(left));
            if (ipv4Diff) return ipv4Diff;
            return observations.findIndex((item) => item.ip === left)
                - observations.findIndex((item) => item.ip === right);
        })[0];
    const matchingIpapi = ipapi && normalizeIPAddress(ipapi.ip) === ip ? ipapi : null;
    const unique = Object.keys(counts);
    if (unique.length > 1) {
        console.log(`[WARN] 出口探针不一致: ${observations.map((item) => `${item.source}=${item.ip}`).join(", ")}`);
    }

    return {
        ip,
        ippure,
        ippureError,
        ipapi: matchingIpapi,
        probe: {
            matched: counts[ip],
            total: observations.length,
            unique: unique.length,
        },
    };
}

async function collectDatabases(ip, discovery) {
    const pathIP = encodeURIComponent(ip);
    const tasks = {
        maxmind: requestBackendJson(`${IPQUALITY_BACKEND}/${pathIP}?lang=cn`),
        maxmindBackup: requestBackendJson(`${IPQUALITY_BACKEND}/${pathIP}?lang=en`),
        ippure: discovery.ippure
            ? Promise.resolve(discovery.ippure)
            : Promise.reject(new Error(discovery.ippureError || "IPPure 请求失败")),
        ipapi: discovery.ipapi
            ? Promise.resolve(discovery.ipapi)
            : requestJson(`${IPAPI_URL}?q=${pathIP}`),
        ipinfo: requestJson(`https://ipinfo.io/widget/demo/${pathIP}`),
        ipwhois: requestJson(`https://ipwho.is/${pathIP}`),
        scamalytics: requestScamalytics(pathIP),
        abuseipdb: requestBackendJson(`${IPQUALITY_BACKEND}/${pathIP}?db=abuseipdb`),
        ip2locationFull: requestBackendJson(`${IPQUALITY_BACKEND}/${pathIP}?db=ip2location`),
        ipdata: requestBackendJson(`${IPQUALITY_BACKEND}/${pathIP}?db=ipdata`),
        ipqs: requestBackendJson(`${IPQUALITY_BACKEND}/${pathIP}?db=ipqualityscore`),
        ip2location: requestText(`https://www.ip2location.io/${pathIP}`),
        proxycheck: requestJson(`https://proxycheck.io/v2/${pathIP}?vpn=1&asn=1&risk=1`),
        dbip: requestText(`https://db-ip.com/${pathIP}`),
        ipregistry: requestIpregistry(pathIP),
    };
    if (isIPv4(ip)) {
        tasks.ipApiCom = requestJson(
            `${IPAPI_COM_URL}${pathIP}?fields=status,message,country,countryCode,regionName,city,zip,lat,lon,timezone,isp,org,as,asname,mobile,proxy,hosting,query`
        );
    }

    const keys = Object.keys(tasks);
    const settled = await Promise.all(keys.map((key) => capture(tasks[key])));
    const data = {
        _errors: {},
        _warnings: {},
        _probe: discovery.probe || { matched: 0, total: 0, unique: 0 },
    };
    keys.forEach((key, index) => {
        const value = settled[index].ok ? settled[index].value : null;
        const mismatch = value ? databaseIPMismatch(key, value, ip) : "";
        if (key === "ippure" && value && !normalizeIPAddress(value.ip)) {
            data[key] = null;
            data._errors[key] = "IPPure 未返回可核验的出口 IP";
            console.log(`[WARN] ${key}: ${data._errors[key]}`);
            return;
        }
        if (key === "ippure" && value && mismatch) {
            data[key] = Object.assign({}, value, { _egressMismatch: true });
            data._warnings[key] = mismatch;
            console.log(`[WARN] ${key}: ${mismatch}，保留为分流出口结果`);
            return;
        }
        data[key] = mismatch ? null : value;
        if (!settled[index].ok || mismatch) {
            data._errors[key] = mismatch || settled[index].error;
            console.log(`[WARN] ${key}: ${data._errors[key]}`);
        }
    });
    return data;
}

async function requestBackendJson(url) {
    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
            return await requestJson(url);
        } catch (error) {
            lastError = error;
            // HTTP 4xx/5xx 是服务端明确拒绝，重试无意义；仅网络层错误才重试
            if (/HTTP [45]\d\d\b/i.test(errorMessage(error)) || attempt >= 3) throw error;
            console.log(`[WARN] 聚合接口第 ${attempt} 次网络失败，重试: ${errorMessage(error)}`);
        }
    }
    throw lastError || new Error("聚合接口请求失败");
}

async function requestIppure() {
    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
            const value = await requestJson(IPPURE_URL, {
                headers: {},
                timeout: 6000,
            });
            if (!normalizeIPAddress(value && value.ip)) {
                throw new Error("未返回可核验的出口 IP");
            }
            const fraudScore = numberOrNull(value.fraudScore);
            // 免费接口已不返回 fraudScore（付费 key 才有）：评分字段改为可选，不再因此判整个源失败
            if (fraudScore !== null && (fraudScore < 0 || fraudScore > 100)) {
                throw new Error("风险评分无效");
            }
            return value;
        } catch (error) {
            lastError = error;
            if (attempt < 3) {
                console.log(`[WARN] IPPure 第 ${attempt} 次请求失败，正在重试: ${errorMessage(error)}`);
            }
        }
    }
    throw lastError || new Error("IPPure 请求失败");
}

async function requestScamalytics(pathIP) {
    try {
        const backend = await requestBackendJson(`${IPQUALITY_BACKEND}/${pathIP}?db=scamalytics`);
        if (numberOrNull(valueAt(backend, "scamalytics.scamalytics_score")) === null) {
            throw new Error("聚合接口未返回评分");
        }
        return backend;
    } catch (backendError) {
        console.log(`[WARN] Scamalytics 聚合接口失败，尝试经节点访问官网: ${errorMessage(backendError)}`);
        const html = await requestText(`https://scamalytics.com/ip/${pathIP}`, {
            headers: browserHeaders(),
        });
        const parsed = parseScamalyticsHtml(html, decodeURIComponent(pathIP));
        if (!parsed) throw new Error("Scamalytics 官网页面解析失败");
        return parsed;
    }
}

async function requestIpregistry(pathIP) {
    let key = "sb69ksjcajfs4c";
    try {
        const homepage = await requestText("https://ipregistry.co");
        const match = String(homepage).match(/apiKey=["']([a-zA-Z0-9]+)["']/i);
        if (match) key = match[1];
    } catch (error) {
        console.log(`[WARN] ipregistry 首页密钥获取失败，使用备用密钥: ${errorMessage(error)}`);
    }
    return requestJson(`https://api.ipregistry.co/${pathIP}?hostname=true&key=${key}`, {
        headers: {
            Accept: "application/json",
            Origin: "https://ipregistry.co",
            Referer: "https://ipregistry.co/",
            "User-Agent": USER_AGENT,
        },
    });
}

function databaseIPMismatch(key, value, expectedIP) {
    const paths = {
        maxmind: ["IP", "ip"],
        maxmindBackup: ["IP", "ip"],
        ippure: ["ip"],
        ipapi: ["ip"],
        ipinfo: ["data.ip"],
        ipwhois: ["ip"],
        scamalytics: ["ip"],
        abuseipdb: ["data.ipAddress"],
        ip2locationFull: ["ip"],
        ipdata: ["ip"],
        ipregistry: ["ip"],
        ipApiCom: ["query"],
    };
    const candidates = paths[key] || [];
    let reported = "";
    if (key === "proxycheck") {
        reported = Object.keys(value || {}).find((name) => isIPAddress(name)) || "";
    }
    for (let i = 0; i < candidates.length; i += 1) {
        const candidate = cleanValue(valueAt(value, candidates[i]));
        if (candidate) {
            reported = candidate;
            break;
        }
    }
    if (!reported) return "";
    const normalizedReported = normalizeIPAddress(reported);
    const normalizedExpected = normalizeIPAddress(expectedIP);
    return normalizedReported && normalizedExpected && normalizedReported === normalizedExpected
        ? ""
        : `响应 IP ${reported} 与检测 IP ${expectedIP} 不一致`;
}

function render(ip, data) {
    const basic = buildBasic(ip, data);
    const risks = buildRisks(data);
    const factors = buildFactors(data);
    const displayNodeName = truncateText(nodeName, 30);

    const html = [
        '<div style="font-family:-apple-system,BlinkMacSystemFont;font-size:14px;line-height:1.5;text-align:left;overflow-wrap:anywhere">',
        '<div style="font-size:12px;line-height:12px">&nbsp;</div>',
        '<div style="font-size:18px;font-weight:700;line-height:1.2;margin-bottom:12px">IP风险检测</div>',
        `<div style="color:#8e8e93;font-size:11px;margin-bottom:10px">节点 · ${escapeHtml(displayNodeName)}</div>`,
        summaryCard(basic),
        section("风险评分", renderRiskList(risks)),
        section("风险因素", renderFactorCards(factors)),
        '<div style="font-size:9px;line-height:9px">&nbsp;</div>',
        '<div style="color:#8e8e93;font-size:10px;line-height:1.45">'
            + '评分分档与风险字段遵循 xykt/IPQuality 的展示口径；各库结果独立展示，不生成综合结论。'
            + '部分数据库不可用时自动跳过（直连源不受影响）。</div>',
        "</div>",
    ].join("");

    postMapNotification(basic, displayNodeName);
    $done({
        title: "IP风险检测",
        htmlMessage: html,
    });
}

function buildBasic(ip, data) {
    const ipapi = data.ipapi || {};
    const ippure = data.ippure && !data.ippure._egressMismatch ? data.ippure : {};
    const ip2 = getIp2location(data) || {};
    const ipinfo = data.ipinfo && data.ipinfo.data ? data.ipinfo.data : {};
    const ipwhois = data.ipwhois && data.ipwhois.success !== false ? data.ipwhois : {};
    const ipApiCom = data.ipApiCom && data.ipApiCom.status === "success" ? data.ipApiCom : {};
    const proxycheck = proxycheckRecord(data.proxycheck) || {};
    const maxmind = mergeFallback(data.maxmind, data.maxmindBackup) || {};
    const maxmindASN = maxmind.ASN || {};
    const maxmindCity = maxmind.City || {};
    const maxmindCountry = maxmind.Country || {};
    const maxmindRegistered = maxmindCountry.RegisteredCountry || {};
    const location = ipapi.location || {};
    const asn = ipapi.asn || {};
    const maxmindRegion = cleanValue(maxmindCountry.IsoCode) || cleanValue(maxmindCountry.Name)
        ? maxmindCountry
        : valueAt(maxmindCity, "Country") || {};
    const maxmindCityParts = [];
    if (Array.isArray(maxmindCity.Subdivisions)) {
        maxmindCity.Subdivisions.forEach((item) => {
            const name = cleanValue(item && item.Name);
            if (name && maxmindCityParts.indexOf(name) === -1) maxmindCityParts.push(name);
        });
    }
    const preferredCity = cleanValue(maxmindCity.Name);
    if (preferredCity && maxmindCityParts.indexOf(preferredCity) === -1) {
        maxmindCityParts.push(preferredCity);
    }

    // 基础信息按整组来源选择，避免把不同数据库的国家、坐标、ASN 拼成一条合成记录。
    const profiles = [
        {
            source: "MaxMind",
            countryCode: cleanValue(maxmindRegion.IsoCode),
            countryName: cleanValue(maxmindRegion.Name),
            registeredCode: cleanValue(maxmindRegistered.IsoCode),
            registeredName: cleanValue(maxmindRegistered.Name),
            cityParts: maxmindCityParts,
            asn: cleanASN(maxmindASN.AutonomousSystemNumber),
            organization: cleanValue(maxmindASN.AutonomousSystemOrganization),
            latitude: numberOrNull(maxmindCity.Latitude),
            longitude: numberOrNull(maxmindCity.Longitude),
            timezone: cleanValue(valueAt(maxmindCity, "Location.TimeZone")),
            route: cleanValue(maxmindASN.Network) || cleanValue(maxmind.Network),
        },
        {
            source: "IPinfo",
            countryCode: cleanValue(ipinfo.country),
            countryName: cleanValue(ipinfo.country_name),
            registeredCode: cleanValue(valueAt(ipinfo, "abuse.country")),
            registeredName: "",
            cityParts: uniqueValues([ipinfo.region, ipinfo.city]),
            asn: cleanASN(valueAt(ipinfo, "asn.asn")),
            organization: cleanValue(valueAt(ipinfo, "asn.name")),
            latitude: numberOrNull(splitCoordinate(ipinfo.loc, 0)),
            longitude: numberOrNull(splitCoordinate(ipinfo.loc, 1)),
            timezone: cleanValue(ipinfo.timezone),
            route: cleanValue(valueAt(ipinfo, "asn.route")),
        },
        {
            source: "ipapi",
            countryCode: cleanValue(location.country_code),
            countryName: cleanValue(location.country),
            registeredCode: "",
            registeredName: "",
            cityParts: uniqueValues([location.state, location.city]),
            asn: cleanASN(asn.asn),
            organization: cleanValue(asn.org),
            latitude: numberOrNull(location.latitude),
            longitude: numberOrNull(location.longitude),
            timezone: cleanValue(location.timezone),
            route: cleanValue(asn.route),
        },
        {
            source: "IPWhois",
            countryCode: cleanValue(ipwhois.country_code),
            countryName: cleanValue(ipwhois.country),
            registeredCode: "",
            registeredName: "",
            cityParts: uniqueValues([ipwhois.region, ipwhois.city]),
            asn: cleanASN(valueAt(ipwhois, "connection.asn")),
            organization: cleanValue(valueAt(ipwhois, "connection.org")),
            latitude: numberOrNull(ipwhois.latitude),
            longitude: numberOrNull(ipwhois.longitude),
            timezone: cleanValue(valueAt(ipwhois, "timezone.id")),
            route: "",
        },
        {
            source: "ip-api",
            countryCode: cleanValue(ipApiCom.countryCode),
            countryName: cleanValue(ipApiCom.country),
            registeredCode: "",
            registeredName: "",
            cityParts: uniqueValues([ipApiCom.regionName, ipApiCom.city]),
            asn: cleanASN(ipApiCom.as),
            organization: cleanValue(ipApiCom.asname) || cleanValue(ipApiCom.org),
            latitude: numberOrNull(ipApiCom.lat),
            longitude: numberOrNull(ipApiCom.lon),
            timezone: cleanValue(ipApiCom.timezone),
            route: "",
        },
        {
            source: "IPPure",
            countryCode: cleanValue(ippure.countryCode),
            countryName: cleanValue(ippure.country),
            registeredCode: "",
            registeredName: "",
            cityParts: uniqueValues([ippure.city]),
            asn: cleanASN(ippure.asn),
            organization: cleanValue(ippure.asOrganization),
            latitude: numberOrNull(ippure.latitude),
            longitude: numberOrNull(ippure.longitude),
            timezone: cleanValue(ippure.timezone),
            route: "",
        },
        {
            source: "IP2Location",
            countryCode: cleanValue(ip2.country_code),
            countryName: cleanValue(ip2.country_name),
            registeredCode: "",
            registeredName: "",
            cityParts: uniqueValues([ip2.city_name]),
            asn: cleanASN(ip2.asn),
            organization: cleanValue(ip2.as),
            latitude: numberOrNull(ip2.latitude),
            longitude: numberOrNull(ip2.longitude),
            timezone: cleanValue(ip2.time_zone),
            route: "",
        },
        {
            source: "proxycheck",
            countryCode: cleanValue(proxycheck.isocode),
            countryName: cleanValue(proxycheck.country),
            registeredCode: "",
            registeredName: "",
            cityParts: uniqueValues([proxycheck.region, proxycheck.city]),
            asn: cleanASN(proxycheck.asn),
            organization: cleanValue(proxycheck.organisation),
            latitude: numberOrNull(proxycheck.latitude),
            longitude: numberOrNull(proxycheck.longitude),
            timezone: cleanValue(proxycheck.timezone),
            route: cleanValue(proxycheck.range),
        },
    ];
    const profile = profiles.find((item) => item.countryCode || item.countryName)
        || profiles.find((item) => item.asn || item.organization || item.cityParts.length)
        || { source: "", cityParts: [] };
    const loonNetwork = loonNetworkProfile(ip);
    const networkProfile = profiles.find((item) => item.asn)
        || (loonNetwork.asn ? loonNetwork : null)
        || profiles.find((item) => item.organization)
        || (loonNetwork.organization ? loonNetwork : null)
        || profile;
    const networkOrganization = cleanValue(networkProfile.organization)
        || (networkProfile.asn && networkProfile.asn === loonNetwork.asn
            ? cleanValue(loonNetwork.organization)
            : "");
    const sourceParts = [cleanValue(profile.source)];
    if (networkProfile.source && networkProfile.source !== profile.source) {
        sourceParts.push(`网络 ${networkProfile.source}`);
    }
    const code = cleanValue(profile.countryCode);
    const country = cleanValue(profile.countryName);
    const registeredCode = cleanValue(profile.registeredCode);
    const registeredName = cleanValue(profile.registeredName)
        || (registeredCode && code && registeredCode.toUpperCase() === code.toUpperCase()
            ? country
            : "");
    const latitude = numberOrNull(profile.latitude);
    const longitude = numberOrNull(profile.longitude);
    const hasCoordinates = latitude !== null && longitude !== null;
    const nature = code && registeredCode
        ? code.toUpperCase() === registeredCode.toUpperCase()
            ? "原生 IP"
            : "广播 IP"
        : "";

    return {
        ip: maskIPAddress(ip),
        source: sourceParts.filter(Boolean).join(" · "),
        asn: networkProfile.asn ? `AS${networkProfile.asn}` : "",
        organization: networkOrganization,
        coordinates: hasCoordinates
            ? `${toDMS(latitude, true)}, ${toDMS(longitude, false)}`
            : "",
        map: hasCoordinates
            ? buildMapURL(latitude, longitude, null)
            : "",
        city: uniqueValues(profile.cityParts).slice(0, 2).join(" · "),
        actualRegion: code
            ? `${flagEmoji(code)} [${String(code).toUpperCase()}] ${country || ""}`.trim()
            : country,
        registeredRegion: registeredCode
            ? `[${String(registeredCode).toUpperCase()}] ${registeredName || ""}`.trim()
            : "",
        timezone: cleanValue(profile.timezone),
        nature,
        route: cleanValue(networkProfile.route),
    };
}

function parseIpregistry(payload) {
    if (!payload || typeof payload !== "object") return null;
    const security = payload.security || {};
    const connection = payload.connection || {};
    return {
        country: cleanValue(valueAt(payload, "location.country_code"))
            || cleanValue(valueAt(payload, "location.country.code")),
        proxy: booleanOrNull(security.is_proxy),
        tor: anyTrue([security.is_tor, security.is_tor_exit]),
        vpn: booleanOrNull(security.is_vpn),
        server: connection.type === "hosting" ? true : (connection.type ? false : null),
        abuser: booleanOrNull(security.is_abuser),
        relay: null,
        anonymous: null,
        threat: null,
    };
}

function buildFactors(data) {
    const ipinfo = data.ipinfo && data.ipinfo.data ? data.ipinfo.data : {};
    const ipregistry = parseIpregistry(data.ipregistry);
    const ipapi = data.ipapi;
    const ip2 = getIp2location(data);
    const dbip = parseDbip(data.dbip);
    const ip2Proxy = ip2 && ip2.proxy ? ip2.proxy : {};
    const ipqs = data.ipqs && data.ipqs.success !== false ? data.ipqs : null;
    const scamRoot = data.scamalytics;
    const scam = scamRoot && scamRoot.scamalytics ? scamRoot.scamalytics : null;
    const ipdata = data.ipdata && data.ipdata.success !== false ? data.ipdata : null;

    return [
        factorSource("IP2Location", ip2 ? {
            country: ip2.country_code,
            checks: {
                proxy: anyTrue([ip2.is_proxy, ip2Proxy.is_public_proxy, ip2Proxy.is_web_proxy]),
                Tor: ip2Proxy.is_tor,
                VPN: ip2Proxy.is_vpn,
                datacenter: ip2Proxy.is_data_center,
                spam: ip2Proxy.is_spammer,
                bot: anyTrue([ip2Proxy.is_web_crawler, ip2Proxy.is_scanner, ip2Proxy.is_botnet]),
            },
        } : null),
        factorSource("ipapi", ipapi ? {
            country: valueAt(ipapi, "location.country_code"),
            checks: {
                VPN: ipapi.is_vpn,
                proxy: ipapi.is_proxy,
                Tor: ipapi.is_tor,
                datacenter: ipapi.is_datacenter,
                abuse: ipapi.is_abuser,
                crawler: ipapi.is_crawler,
            },
        } : null),
        factorSource("ipregistry", ipregistry ? {
            country: ipregistry.country,
            checks: {
                VPN: ipregistry.vpn,
                proxy: ipregistry.proxy,
                Tor: ipregistry.tor,
                relay: ipregistry.relay,
                server: ipregistry.server,
                abuse: ipregistry.abuser,
                anonymous: ipregistry.anonymous,
                threat: ipregistry.threat,
            },
        } : null),
        factorSource("IPQS", ipqs ? {
            country: ipqs.country_code,
            checks: {
                proxy: ipqs.proxy,
                Tor: ipqs.tor,
                VPN: ipqs.vpn,
                datacenter: null,
                abuse: ipqs.recent_abuse,
                bot: ipqs.bot_status,
            },
        } : null),
        factorSource("Scamalytics", scam ? {
            country: valueAt(scamRoot, "external_datasources.maxmind_geolite2.ip_country_code"),
            checks: {
                proxy: valueAt(scamRoot, "external_datasources.firehol.is_proxy"),
                Tor: valueAt(scamRoot, "external_datasources.x4bnet.is_tor"),
                VPN: valueAt(scam, "scamalytics_proxy.is_vpn"),
                datacenter: valueAt(scam, "scamalytics_proxy.is_datacenter"),
                abuse: scam.is_blacklisted_external,
                bot: anyTrue([
                    valueAt(scamRoot, "external_datasources.x4bnet.is_blacklisted_spambot"),
                    valueAt(scamRoot, "external_datasources.x4bnet.is_bot_operamini"),
                    valueAt(scamRoot, "external_datasources.x4bnet.is_bot_semrush"),
                ]),
            },
        } : null),
        factorSource("ipdata", ipdata ? {
            country: ipdata.country_code,
            checks: {
                proxy: valueAt(ipdata, "threat.is_proxy"),
                Tor: valueAt(ipdata, "threat.is_tor"),
                datacenter: valueAt(ipdata, "threat.is_datacenter"),
                abuse: anyTrue([
                    valueAt(ipdata, "threat.is_threat"),
                    valueAt(ipdata, "threat.is_known_abuser"),
                    valueAt(ipdata, "threat.is_known_attacker"),
                ]),
                anonymous: valueAt(ipdata, "threat.is_anonymous"),
            },
        } : null),
        factorSource("IPinfo", ipinfo ? {
            country: ipinfo.country,
            checks: {
                VPN: valueAt(ipinfo, "privacy.vpn"),
                proxy: valueAt(ipinfo, "privacy.proxy"),
                Tor: valueAt(ipinfo, "privacy.tor"),
                relay: valueAt(ipinfo, "privacy.relay"),
                hosting: valueAt(ipinfo, "privacy.hosting"),
            },
        } : null),
        factorSource("DB-IP", dbip ? {
            country: dbip.country,
            checks: {
                proxy: dbip.proxy,
                robot: dbip.robot,
                abuser: dbip.abuser,
            },
        } : null),
    ].filter((source) => source.available);
}
function factorSource(name, values) {
    const source = Object.assign({
        name,
        country: null,
        checks: {},
    }, values || {});
    const booleanCount = Object.keys(source.checks).filter((key) => {
        return booleanOrNull(source.checks[key]) !== null;
    }).length;
    source.available = booleanCount > 0;
    return source;
}

function buildRisks(data) {
    const ippureScore = numberOrNull(data.ippure && data.ippure.fraudScore);
    const ippureMismatch = !!(data.ippure && data.ippure._egressMismatch);
    const ipapiText = data.ipapi && data.ipapi.company
        ? data.ipapi.company.abuser_score
        : "";
    const ipapiMatch = String(ipapiText || "").match(/([0-9.]+)\s*\(([^)]+)\)/);
    const ipapiRatio = ipapiMatch ? Number(ipapiMatch[1]) : NaN;
    const ipapiLevel = ipapiMatch ? ipapiMatch[2] : "";
    const ip2 = getIp2location(data);
    const ip2Score = numberOrNull(ip2 && ip2.fraud_score);
    const scam = data.scamalytics && data.scamalytics.scamalytics
        ? data.scamalytics.scamalytics
        : null;
    const scamScore = numberOrNull(scam && scam.scamalytics_score);
    const abuseScore = numberOrNull(valueAt(data, "abuseipdb.data.abuseConfidenceScore"));
    const ipqsScore = numberOrNull(data.ipqs && data.ipqs.success !== false
        ? data.ipqs.fraud_score
        : null);
    const ipqsSkipped = ipqsUpstreamUnavailable(data);
    const dbipRisk = parseDbipRisk(data.dbip);
    
    // proxycheck: risk score 0-100
    const proxycheckRec = proxycheckRecord(data.proxycheck) || {};
    const proxycheckRisk = numberOrNull(proxycheckRec.risk);

    const ippureRisk = scoreRisk(ippureMismatch ? "IPPure（分流出口）" : "IPPure（补充）", ippureScore, [
            [80, 4, "极高风险"],
            [70, 3, "高风险"],
            [40, 2, "中风险"],
            [0, 0, "低风险"],
        ]);
    if (ippureRisk.available && ippureMismatch) {
        ippureRisk.detail = `${ippureRisk.detail} · ${maskIPAddress(data.ippure.ip)}`;
        ippureRisk.affectsReport = false;
    }

    return [
        ippureRisk,
        ipapiMatch && Number.isFinite(ipapiRatio)
            ? {
                name: "ipapi",
                available: true,
                severity: ipapiSeverity(ipapiLevel),
                label: translateRisk(ipapiLevel),
                detail: `${round(ipapiRatio * 100, 2)}%`,
            }
            : unavailableRisk("ipapi"),
        scoreRisk("IP2Location", ip2Score, [
            [66, 3, "高风险"],
            [33, 2, "中风险"],
            [0, 0, "低风险"],
        ]),
        proxycheckRisk !== null
            ? scoreRisk("proxycheck", proxycheckRisk, [
                [80, 4, "高风险"],
                [50, 3, "中风险"],
                [25, 2, "可疑"],
                [0, 0, "低风险"],
              ])
            : unavailableRisk("proxycheck"),
        scoreRisk("Scamalytics", scamScore, [
            [90, 4, "极高风险"],
            [60, 3, "高风险"],
            [20, 2, "中风险"],
            [0, 0, "低风险"],
        ]),
        scoreRisk("AbuseIPDB", abuseScore, [
            [75, 4, "建议封禁"],
            [25, 3, "高风险"],
            [0, 0, "低风险"],
        ]),
        ipqsSkipped ? null : scoreRisk("IPQS", ipqsScore, [
            [90, 4, "高风险"],
            [85, 3, "存在风险"],
            [75, 2, "可疑"],
            [0, 0, "低风险"],
        ]),
        dbipRisk
            ? {
                name: "DB-IP",
                available: true,
                severity: dbipRisk === "high" ? 3 : dbipRisk === "medium" ? 2 : 0,
                label: dbipRisk === "high" ? "高风险" : dbipRisk === "medium" ? "中风险" : "低风险",
                detail: dbipRisk,
            }
            : unavailableRisk("DB-IP"),
    ].filter(Boolean);
}

function parseIp2location(html) {
    if (!html) return null;
    const text = String(html);
    const usage = text.match(/Usage\s*Type<\/label>\s*<p[^>]*>\s*\(([A-Z]+(?:\/[A-Z]+)*)\)/i)
        || text.match(/Usage\s*Type<\/label>\s*<p[^>]*>\s*([A-Z]+(?:\/[A-Z]+)*)\b/i);
    const fraud = text.match(/Fraud\s*Score<\/label>\s*<p[^>]*>\s*(\d+(?:\.\d+)?)/i);
    const proxyBlock = text.match(/>Proxy<\/label>\s*<p[^>]*>([\s\S]{0,300}?)<\/p>/i);
    const proxy = proxyBlock ? proxyBlock[1].match(/\b(Yes|No)\b/i) : null;
    const proxyType = text.match(/Proxy\s*Type<\/label>\s*<p[^>]*>\s*([^<]+)/i);
    const threat = text.match(/>Threat<\/label>\s*<p[^>]*>\s*([^<]+)/i);
    const addressType = text.match(/Address\s*Type<\/label>\s*<p[^>]*>\s*([^<]+)/i);
    const country = text.match(/>Country<\/label>[\s\S]{0,400}?<a[^>]*>([^(<]+)\(([A-Z]{2})\)<\/a>/i);
    const city = text.match(/>City<\/label>\s*<p[^>]*>\s*([^<]+)<\/p>/i);
    const asn = text.match(/>ASN<\/label>[\s\S]{0,400}?<a[^>]*>\s*(?:AS)?(\d+)<\/a>/i);
    const asOrg = text.match(/>AS<\/label>[\s\S]{0,400}?<a[^>]*>\s*([^<]+)<\/a>/i);
    const latitude = text.match(/>Latitude<\/label>\s*<p[^>]*>\s*(-?\d+(?:\.\d+)?)/i);
    const longitude = text.match(/>Longitude<\/label>\s*<p[^>]*>\s*(-?\d+(?:\.\d+)?)/i);
    if (!usage && !fraud && !proxy && !country && !asn) return null;
    return {
        usageType: usage ? usage[1].toUpperCase() : null,
        fraudScore: fraud ? Number(fraud[1]) : null,
        proxy: proxy ? proxy[1].toLowerCase() === "yes" : null,
        proxyType: proxyType ? cleanValue(proxyType[1]) : null,
        threat: threat ? cleanValue(threat[1]) : null,
        addressType: addressType ? cleanValue(addressType[1]) : null,
        country: country ? cleanValue(country[1]) : null,
        countryCode: country ? country[2].toUpperCase() : null,
        city: city ? cleanValue(city[1]) : null,
        asn: asn ? asn[1] : null,
        asOrg: asOrg ? cleanValue(asOrg[1]) : null,
        latitude: latitude ? Number(latitude[1]) : null,
        longitude: longitude ? Number(longitude[1]) : null,
    };
}

function parseScamalyticsHtml(html, ip) {
    if (!html || /Attention Required|unable to access|cf-error-details/i.test(String(html))) {
        return null;
    }
    const text = String(html);
    const targetIP = normalizeIPAddress(ip);
    const ipPattern = targetIP
        ? new RegExp(`(^|[^0-9a-f:.])${escapeRegExp(targetIP)}([^0-9a-f:.]|$)`, "i")
        : null;
    if (!ipPattern || !/Scamalytics/i.test(text) || !ipPattern.test(text)) return null;
    const score = text.match(/Fraud\s*Score\s*[:：]?\s*(?:<[^>]+>\s*){0,3}(\d{1,3})(?!\d)/i);
    if (!score) return null;
    const scoreValue = Number(score[1]);
    if (!Number.isFinite(scoreValue) || scoreValue < 0 || scoreValue > 100) return null;
    return {
        ip,
        scamalytics: {
            scamalytics_score: scoreValue,
            scamalytics_proxy: {
                is_vpn: null,
                is_datacenter: null,
            },
            is_blacklisted_external: null,
        },
        _fallback: true,
    };
}

function getIp2location(data) {
    const full = data && data.ip2locationFull;
    if (full && typeof full === "object"
        && (cleanValue(full.ip) || cleanValue(full.usage_type)
            || numberOrNull(full.fraud_score) !== null || full.proxy)) {
        return full;
    }
    const parsed = parseIp2location(data && data.ip2location);
    if (!parsed) return null;
    return {
        country_code: parsed.countryCode,
        country_name: parsed.country,
        city_name: parsed.city,
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        asn: parsed.asn,
        as: parsed.asOrg,
        usage_type: parsed.usageType,
        fraud_score: parsed.fraudScore,
        as_info: { as_usage_type: null },
        is_proxy: parsed.proxy,
        proxy: {
            is_public_proxy: null,
            is_web_proxy: null,
            is_tor: null,
            is_vpn: null,
            is_data_center: null,
            is_spammer: null,
            is_web_crawler: null,
            is_scanner: null,
            is_botnet: null,
        },
        _fallback: true,
    };
}

function parseDbip(html) {
    if (!html) return null;
    const start = String(html).search(/<th class=['"]text-center['"]>Crawler/i);
    if (start < 0) return null;
    const block = String(html).slice(start, start + 8000);
    const matches = [];
    const pattern = /<span class="sr-only">\s*(Yes|No)(?:&nbsp;|\s)*<\/span>/gi;
    let match;
    while ((match = pattern.exec(block)) && matches.length < 3) {
        matches.push(match[1].toLowerCase() === "yes");
    }
    const country = String(html).match(/"countryCode"\s*:\s*"([A-Z]{2})"/i)
        || String(html).match(/\/img\/flags\/([A-Z]{2})\.png/i);
    return {
        country: country ? country[1].toUpperCase() : null,
        robot: matches.length > 0 ? matches[0] : null,
        proxy: matches.length > 1 ? matches[1] : null,
        abuser: matches.length > 2 ? matches[2] : null,
    };
}

function parseDbipRisk(html) {
    if (!html) return "";
    const match = String(html).match(/Estimated threat level for this IP address is\s*<span[^>]*>\s*([^<\s]+)/i);
    return match ? String(match[1]).toLowerCase() : "";
}

function scoreRisk(name, score, thresholds) {
    if (score === null) return unavailableRisk(name);
    for (let i = 0; i < thresholds.length; i += 1) {
        if (score >= thresholds[i][0]) {
            return {
                name,
                available: true,
                severity: thresholds[i][1],
                label: thresholds[i][2],
                detail: String(round(score, 2)),
            };
        }
    }
    return unavailableRisk(name);
}

function unavailableRisk(name) {
    return { name, available: false, severity: 0, label: "", detail: "" };
}

function ipqsUpstreamUnavailable(data) {
    return !!(data && data.ipqs && data.ipqs.success === false
        && /insufficient\s+credits?/i.test(data.ipqs.message || ""));
}

function ipapiSeverity(level) {
    const value = String(level || "").toLowerCase();
    if (value === "very high") return 4;
    if (value === "high") return 3;
    if (value === "elevated") return 2;
    return 0;
}

function translateRisk(level) {
    const map = {
        "very low": "极低风险",
        low: "低风险",
        elevated: "较高风险",
        high: "高风险",
        "very high": "极高风险",
    };
    return map[String(level || "").toLowerCase()] || String(level || "未知");
}

function summaryCard(basic) {
    const asn = [basic.asn, basic.organization].filter(Boolean).join(" · ");
    return '<div style="margin-bottom:10px">'
        + `<div style="font-size:22px;font-weight:800;line-height:1.1;letter-spacing:0.2px">${escapeHtml(basic.ip)}</div>`
        + (basic.nature
            ? `<div style="margin-top:3px;color:#0A84FF;font-size:11px;font-weight:600">${escapeHtml(basic.nature)}</div>`
            : "")
        + (basic.actualRegion
            ? `<div style="margin-top:4px;font-size:13px;font-weight:600;line-height:1.25">${escapeHtml(basic.actualRegion)}</div>`
            : "")
        + (basic.city
            ? `<div style="margin-top:1px;color:#8e8e93;font-size:11px;line-height:1.3">${escapeHtml(basic.city)}</div>`
            : "")
        + (asn ? `<div style="margin-top:3px;color:#8e8e93;font-size:10px;line-height:1.3">${escapeHtml(asn)}</div>` : "")
        + "</div>";
}

function postMapNotification(basic, displayNodeName) {
    if (!mapNotificationEnabled || !basic || !basic.map) return;
    $notify(
        "节点 IP 地图",
        displayNodeName || basic.ip || "",
        basic.coordinates || "点击查看出口 IP 坐标",
        { "open-url": basic.map }
    );
}

function renderRiskList(rows) {
    const available = rows.filter((row) => row.available);
    const unavailable = rows.filter((row) => !row.available).map((row) => row.name);
    const body = available.map((row) => {
        const color = row.severity === null ? "#0A84FF" : riskColor(row.severity);
        return '<div style="margin-bottom:7px">'
            + `<span style="color:${color};font-size:11px">●</span>&nbsp;`
            + `<span style="font-weight:700">${escapeHtml(row.name)}</span>&nbsp;&nbsp;`
            + `<span style="color:${color};font-weight:600">${escapeHtml([row.detail, row.label].filter(Boolean).join(" · "))}</span>`
            + "</div>";
    }).join("");
    const missing = unavailable.length
        ? mutedLine(`本次未返回：${unavailable.join("、")}`)
        : "";
    return (body || mutedLine("本次没有可验证的风险评分")) + missing;
}

function renderFactorCards(sources) {
    if (!sources.length) return mutedLine("本次没有可验证的风险标记");
    return sources.map((source) => {
        const hit = [];
        const clear = [];
        Object.keys(source.checks).forEach((key) => {
            const value = booleanOrNull(source.checks[key]);
            if (value === true) hit.push(key);
            if (value === false) clear.push(key);
        });
        const region = cleanValue(source.country);
        const lines = [];
        if (hit.length) {
            lines.push(`<span style="color:#ff453a;font-weight:600">命中 ${escapeHtml(hit.join("、"))}</span>`);
        }
        if (clear.length) {
            lines.push(`<span style="color:#30d158">未命中 ${escapeHtml(clear.join("、"))}</span>`);
        }
        const title = region && region.length === 2
            ? `${source.name} · ${flagEmoji(region)} [${region.toUpperCase()}]`
            : source.name;
        return '<div style="margin-bottom:7px">'
            + `<div style="font-weight:700;font-size:13px">${escapeHtml(title)}</div>`
            + `<div style="margin-top:1px;font-size:11px;line-height:1.35">${lines.join('<br/>')}</div>`
            + "</div>";
    }).join("");
}

function riskColor(severity) {
    if (severity >= 4) return "#8e0000";
    if (severity >= 3) return "#ff3b30";
    if (severity >= 2) return "#ff9500";
    return "#00a67d";
}

function section(title, content) {
    return '<div style="font-size:6px;line-height:6px">&nbsp;</div>'
        + '<div>'
        + `<div style="color:#0A84FF;font-weight:700;font-size:14px;margin-bottom:6px">▌${escapeHtml(title)}</div>`
        + `${content}</div>`;
}

function mutedLine(value) {
    return `<div style="color:#8e8e93;font-size:11px;margin:5px 0;line-height:1.45">${escapeHtml(value)}</div>`;
}

function browserHeaders() {
    return {
        Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": USER_AGENT,
    };
}

function backendHeaders() {
    return {
        Accept: "application/json",
        // 用浏览器 UA 而非 curl：curl UA 容易被 Cloudflare 按指纹拦截（2026 年实测）
        "User-Agent": USER_AGENT,
    };
}

function requestJson(url, options) {
    const config = options || {};
    return request(config.method || "GET", url, config).then((response) => {
        try {
            return JSON.parse(response.body);
        } catch (_) {
            throw new Error("JSON 响应解析失败");
        }
    });
}

function requestText(url, options) {
    const config = options || {};
    return request(config.method || "GET", url, config).then((response) => response.body);
}

function request(method, url, options) {
    const config = options || {};
    const backendRequest = String(url).indexOf(IPQUALITY_BACKEND) === 0;
    // config.node 未显式指定时，默认经由被长按的目标节点/策略组（QX 用 opts.policy 指定出口）。
    // config.node === "DIRECT" 时不写 opts.policy，QX 脚本请求默认走本机直连。
    const targetPolicy = typeof config.node !== "undefined" ? cleanValue(config.node) : nodeName;
    const requestOptions = {
        url,
        method: String(method || config.method || "GET").toUpperCase(),
        headers: config.headers || (backendRequest ? backendHeaders() : browserHeaders()),
        opts: {},
    };
    if (targetPolicy && targetPolicy.toUpperCase() !== "DIRECT") {
        requestOptions.opts.policy = targetPolicy;
    }
    if (numberOrNull(config.timeout) !== null) requestOptions.timeout = Number(config.timeout);
    else requestOptions.timeout = 10; // 默认 10s 超时：不设超时会导致失效源把整个检测挂死
    if (typeof config.body !== "undefined") requestOptions.body = config.body;
    return $task.fetch(requestOptions).then((response) => {
        const status = Number(response && response.statusCode);
        if (!config.allowHttpErrors && (!Number.isFinite(status) || status < 200 || status >= 300)) {
            throw new Error(`HTTP ${status || "?"}`);
        }
        return { status, body: String((response && response.body) || ""), response: response || {} };
    }, (reason) => {
        throw new Error(errorMessage(reason && reason.error ? reason.error : reason));
    });
}

function capture(promise) {
    return Promise.resolve(promise).then(
        (value) => ({ ok: true, value }),
        (error) => ({ ok: false, error: errorMessage(error) })
    );
}

function readSwitch(key, defaultValue) {
    // 优先读取脚本 URL 井号参数（$environment.variables），未提供时回退到 $persistentStore，
    // 方便习惯用 BoxJS/持久化存储管理开关的用户覆盖默认值。
    let value = scriptArgs && Object.prototype.hasOwnProperty.call(scriptArgs, key)
        ? scriptArgs[key]
        : null;
    if (value === null || typeof value === "undefined" || value === "") {
        value = $persistentStore.read(key);
    }
    if (value === null || typeof value === "undefined" || value === "") return defaultValue;
    return !(value === false || value === 0 || value === "false" || value === "0");
}

function isIPAddress(value) {
    if (!value) return false;
    const text = String(value).trim();
    return isIPv4(text) || (/^[0-9a-f:]+$/i.test(text) && text.indexOf(":") >= 0);
}

function isIPv4(value) {
    const parts = String(value || "").trim().split(".");
    return parts.length === 4 && parts.every((part) => {
        return /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255;
    });
}

function normalizeIPAddress(value) {
    const text = String(value || "").trim().toLowerCase();
    if (!isIPAddress(text)) return "";
    if (isIPv4(text)) return text;
    try {
        return new URL(`http://[${text}]/`).hostname.replace(/^\[|\]$/g, "").toLowerCase();
    } catch (_) {
        return text;
    }
}

function loonNetworkProfile(ip) {
    // QX 没有 Loon 的 $utils.ipasn/ipaso 本地 ASN 库查询能力，这里保留空结构占位，
    // buildBasic() 中的来源筛选逻辑会自动跳过它、改用在线数据源（MaxMind/IPinfo/ipapi 等）。
    void ip;
    return { source: "", asn: "", organization: "", route: "" };
}

function cloudflareTraceIP(value) {
    const match = String(value || "").match(/(?:^|\n)ip=([^\r\n]+)/);
    return match ? match[1].trim() : "";
}

function maskIPAddress(ip) {
    if (!maskIP || !ip) return ip;
    const text = String(ip);
    const parts = text.split(".");
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
    const v6 = text.split(":");
    return v6.length > 3 ? `${v6.slice(0, 4).join(":")}:*` : text;
}

function valueAt(object, path) {
    if (!object) return null;
    const keys = String(path).split(".");
    let value = object;
    for (let i = 0; i < keys.length; i += 1) {
        if (value === null || typeof value === "undefined") return null;
        value = value[keys[i]];
    }
    return value;
}

function proxycheckRecord(payload) {
    if (!payload || String(payload.status || "").toLowerCase() !== "ok") return null;
    const key = Object.keys(payload).find((name) => {
        return name !== "status" && name !== "query time" && name !== "message"
            && payload[name] && typeof payload[name] === "object";
    });
    return key ? payload[key] : null;
}

function uniqueValues(values) {
    const result = [];
    (values || []).forEach((value) => {
        const clean = cleanValue(value);
        if (clean && result.indexOf(clean) < 0) result.push(clean);
    });
    return result;
}

function mergeFallback(primary, fallback) {
    if (Array.isArray(primary)) {
        if (!primary.length) return Array.isArray(fallback) ? fallback : primary;
        if (!Array.isArray(fallback)) return primary;
        return primary.map((item, index) => mergeFallback(item, fallback[index]));
    }
    if (primary && typeof primary === "object") {
        const result = {};
        const backup = fallback && typeof fallback === "object" ? fallback : {};
        const keys = uniqueValues(Object.keys(primary).concat(Object.keys(backup)));
        keys.forEach((key) => {
            result[key] = mergeFallback(primary[key], backup[key]);
        });
        return result;
    }
    return cleanValue(primary) ? primary : fallback;
}

function cleanASN(value) {
    const clean = cleanValue(value).replace(/^AS/i, "");
    const match = clean.match(/^\d+/);
    return match ? match[0] : "";
}

function splitCoordinate(value, index) {
    const parts = String(value || "").split(",");
    return parts.length > index ? parts[index] : null;
}

function anyTrue(values) {
    const normalized = values.map(booleanOrNull);
    if (normalized.some((value) => value === true)) return true;
    if (normalized.length && normalized.every((value) => value === false)) return false;
    return null;
}

function booleanOrNull(value) {
    if (value === true || value === "true" || value === 1 || value === "1") return true;
    if (value === false || value === "false" || value === 0 || value === "0") return false;
    return null;
}

function cleanValue(value) {
    if (value === null || typeof value === "undefined") return "";
    const text = String(value).trim();
    if (!text || /^(null|undefined|n\/a|unknown|-)$/i.test(text)) return "";
    return text;
}

function truncateText(value, maxLength) {
    const text = String(value || "");
    const limit = Number(maxLength) || 0;
    return limit > 1 && text.length > limit
        ? `${text.slice(0, limit - 1)}…`
        : text;
}

function toDMS(value, latitude) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "";
    const absolute = Math.abs(number);
    let degrees = Math.floor(absolute);
    const minutesFloat = (absolute - degrees) * 60;
    let minutes = Math.floor(minutesFloat);
    let seconds = round((minutesFloat - minutes) * 60, 2);
    if (seconds >= 60) {
        seconds = 0;
        minutes += 1;
    }
    if (minutes >= 60) {
        minutes = 0;
        degrees += 1;
    }
    const direction = latitude
        ? number >= 0 ? "N" : "S"
        : number >= 0 ? "E" : "W";
    return `${degrees}°${minutes}′${seconds}″${direction}`;
}

function buildMapURL(latitude, longitude, radius) {
    let zoom = 15;
    const accuracy = numberOrNull(radius);
    if (accuracy !== null && accuracy > 1000) zoom = 12;
    else if (accuracy !== null && accuracy > 500) zoom = 13;
    else if (accuracy !== null && accuracy > 250) zoom = 14;
    const label = encodeURIComponent("节点 IP 出口");
    return `https://maps.apple.com/?ll=${latitude},${longitude}&q=${label}&z=${zoom}&t=m`;
}

function flagEmoji(code) {
    const value = String(code || "").toUpperCase();
    if (value.length !== 2) return "";
    return String.fromCodePoint(value.charCodeAt(0) + 127397, value.charCodeAt(1) + 127397);
}

function numberOrNull(value) {
    if (value === null || typeof value === "undefined" || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

function round(value, digits) {
    const factor = Math.pow(10, digits || 0);
    return Math.round(value * factor) / factor;
}

function escapeHtml(value) {
    return String(value === null || typeof value === "undefined" ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function escapeRegExp(value) {
    return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function errorMessage(error) {
    return error && error.message ? String(error.message) : String(error);
}

function finishError(message) {
    $done({
        title: "IP风险检测",
        content: message,
    });
}

}

function __IPjiesuo($done){
/**
 * 流媒体解锁检测 · Quantumult X event-interaction 脚本（流媒体 / AI 解锁检测版）
 * 由 Loon generic 脚本移植而来，原作者 MaYIHEI
 * Dazn / Paramount+ / Discovery+ 三项检测逻辑移植自 KOP-XIAO/QuantumultX 的 streaming-ui-check.js
 *
 * 使用: 在 QX 首页「服务器」列表长按目标节点或策略组 → 执行「流媒体解锁检测」
 *
 * @Author: MaYIHEI <https://github.com/MaYIHEI/paperclip>（原 Loon 版本）
 * @Reference: KOP-XIAO <https://github.com/KOP-XIAO/QuantumultX>（Dazn/Paramount+/Discovery+ 检测方式）
 * @Channel: Telegram 频道 https://t.me/mayihei
 * @Updated: 2026-07-19
 *
 * ===== Quantumult X =====
 * [task_local]
 * event-interaction https://raw.githubusercontent.com/frankgoing/sub-gary/refs/heads/main/sub-fix/sub-flies-main/Qutuanmult%20x/jiedianjiance, tag=流媒体解锁检测, img-url=shield.lefthalf.filled.system, enabled=true
 *
 * 本版本只保留「流媒体与 AI」解锁检测：TikTok / Disney+ / Netflix / YouTube / Prime Video / Reddit / ChatGPT /
 * Dazn / Paramount+ / Discovery+ 共 10 项，另附 Talkatone 电话解锁可用性检测（共 11 项）。
 * IP 基础信息、IP 类型属性、风险评分、风险因素均已移除（Talkatone 检测内部仍会查询出口 IP 属性）。
 *
 * 注意：Discovery+ 检测沿用原脚本里写死的一段分析用 Cookie（非登录凭证），
 * 一旦 Discovery+ 后端接口调整，这一项最可能先失效，其余 9 项不受影响。
 */

const SCRIPT_VERSION = "2026-07-19.r12-qx-media-talkatone";
const USER_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const DISNEY_CLIENT_TOKEN = "ZGlzbmV5JmJyb3dzZXImMS4wLjA.Cu56AgSfBTDag5NiRA81oLHkDZfu5L3CKadnefEAY84";

// Talkatone 风控是服务端 ASN/IP 段级黑名单，纯探测无法区分（实测校准用）。
// 实测不可用的 ASN 加到这里（格式 "AS<数字>"），命中直接判 ❌。
// 当前默认值来自实测：AS36352（RackNerd/HostPapa 段）注册/登录被 Talkatone 风控。
const TALKATONE_BLOCKED_ASNS = ["AS36352"];

// QX event-interaction: $environment.params 直接就是被长按的节点/策略组名称（字符串）。
const nodeName = typeof $environment !== "undefined" && $environment.params
    ? String($environment.params).trim()
    : "";

console.log(`[INFO] 节点解锁检测 ${SCRIPT_VERSION}`);
console.log(`[INFO] 节点: ${nodeName || "未获取"}`);

if (!nodeName) {
    finishError("未获取到节点或策略组名称");
} else {
    run().catch((error) => finishError(`检测异常: ${errorMessage(error)}`));
}

async function run() {
    const [media, ipResult] = await Promise.all([
        collectMedia(),
        capture(getEgressIpInfo()),
    ]);
    // 检测窗口结束后再查一次出口 IP：若两次不同，说明检测期间出口 IP 在轮换（结果跳变的根源）
    const ipResult2 = await capture(getEgressIpInfo());
    const ipChanged = !!(ipResult.ok && ipResult2.ok
        && ipResult.value.query && ipResult.value.query !== ipResult2.value.query);
    render(media, ipResult.ok ? ipResult.value : null, ipChanged ? (ipResult2.ok ? ipResult2.value : null) : null);
}

async function collectMedia() {
    const tests = [
        ["TikTok", () => testTikTok()],
        ["Disney+", () => testDisneyPlus()],
        ["Netflix", () => testNetflix()],
        ["YouTube", () => testYouTube()],
        ["Prime Video", () => testPrimeVideo()],
        ["Reddit", () => testReddit()],
        ["ChatGPT", () => testChatGPT()],
        ["Dazn", () => testDazn()],
        ["Paramount+", () => testParamountPlus()],
        ["Talkatone", () => testTalkatone()],
    ];
    // 单轮检测：并行执行 + 网络失败（超时/连接错误）自动重试一次
    const runOnce = async () => {
        const settled = await Promise.all(tests.map((item) => capture(item[1]())));
        for (let i = 0; i < tests.length; i += 1) {
            if (!settled[i].ok) {
                console.log(`[RETRY] ${tests[i][0]} 首次请求失败，重试一次`);
                settled[i] = await capture(tests[i][1]());
            }
        }
        return settled;
    };
    // 两轮检测：网络波动/出口IP轮换时两次结果可能不同，两轮一致才是稳定结论
    const settled = await runOnce();
    console.log("[INFO] 第二轮复检（稳定性确认）");
    const settled2 = await runOnce();
    return tests.map((item, index) => {
        const v1 = settled[index].ok ? settled[index].value : mediaResult(item[0], "unknown", "", "请求失败");
        const v2 = settled2[index].ok ? settled2[index].value : mediaResult(item[0], "unknown", "", "请求失败");
        if (v1.status !== v2.status) {
            console.log(`[WARN] ${item[0]} 两轮不一致: ${v1.status}↔${v2.status}`);
            const detail = `⚠️ 两轮不一致(${statusText(v1.status)}↔${statusText(v2.status)})，以第二轮为准`;
            return mediaResult(item[0], v2.status === "unknown" ? "no" : v2.status, v2.region || v1.region, detail);
        }
        if (v2.status === "unknown") {
            return mediaResult(item[0], "no", v2.region, v2.detail || "未识别到解锁信号");
        }
        return v2;
    });
}

function statusText(status) {
    if (status === "yes") return "解锁";
    if (status === "partial") return "部分可用";
    if (status === "no") return "不可用";
    return "未确认";
}

async function testTikTok() {
    const response = await request("GET", "https://www.tiktok.com/", {
        allowHttpErrors: true,
        headers: browserHeaders(),
    });
    const body = response.body;
    // 403 或明确的封锁文案才判不可用；"access denied" 等宽泛词会命中首页 JS 文案，不能用作判据
    if (response.status === 403 || /not available in your (country|region)|geo-blocked|isn't available in your region/i.test(body)) {
        return mediaResult("TikTok", "no", "", `HTTP ${response.status || "?"}`);
    }
    const region = firstMatch(body, [
        /"region"\s*:\s*"([A-Z]{2})"/i,
        /"storeCountry"\s*:\s*"([A-Z]{2})"/i,
    ]);
    if (region) return mediaResult("TikTok", "yes", region, "页面地区字段");
    return mediaResult("TikTok", "unknown", "", "地区未识别");
}

async function testDisneyPlus() {
    const device = await requestJson("https://disney.api.edge.bamgrid.com/devices", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${DISNEY_CLIENT_TOKEN}`,
            "Content-Type": "application/json; charset=UTF-8",
            "User-Agent": USER_AGENT,
        },
        body: JSON.stringify({
            deviceFamily: "browser",
            applicationRuntime: "chrome",
            deviceProfile: "windows",
            attributes: {},
        }),
    });
    if (!device.assertion) return mediaResult("Disney+", "unknown", "", "设备注册失败");

    const form = [
        "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Atoken-exchange",
        "latitude=0",
        "longitude=0",
        "platform=browser",
        `subject_token=${encodeURIComponent(device.assertion)}`,
        "subject_token_type=urn%3Abamtech%3Aparams%3Aoauth%3Atoken-type%3Adevice",
    ].join("&");
    const token = await requestJson("https://disney.api.edge.bamgrid.com/token", {
        method: "POST",
        allowHttpErrors: true,
        headers: {
            Authorization: `Bearer ${DISNEY_CLIENT_TOKEN}`,
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": USER_AGENT,
        },
        body: form,
    });
    if (token.error_description === "forbidden-location") {
        return mediaResult("Disney+", "no", "", "地区受限");
    }
    if (!token.refresh_token) return mediaResult("Disney+", "unknown", "", "令牌获取失败");

    const graphBody = JSON.stringify({
        query: "mutation refreshToken($input: RefreshTokenInput!) { refreshToken(refreshToken: $input) { activeSession { sessionId } } }",
        variables: { input: { refreshToken: token.refresh_token } },
    });
    const graph = await requestJson("https://disney.api.edge.bamgrid.com/graph/v1/device/graphql", {
        method: "POST",
        allowHttpErrors: true,
        headers: {
            Authorization: DISNEY_CLIENT_TOKEN,
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        },
        body: graphBody,
    });
    const session = graph && graph.extensions && graph.extensions.sdk
        ? graph.extensions.sdk.session || {}
        : {};
    const region = session.location && session.location.countryCode
        ? session.location.countryCode
        : "";
    if (session.inSupportedLocation === true) {
        return mediaResult("Disney+", "yes", region, "inSupportedLocation=true");
    }
    if (session.inSupportedLocation === false) {
        return mediaResult("Disney+", "no", region, "inSupportedLocation=false");
    }
    return mediaResult("Disney+", "unknown", region, "状态未识别");
}

async function testNetflix() {
    const targets = [
        { url: "https://www.netflix.com/title/81280792", id: "81280792" },
        { url: "https://www.netflix.com/title/70143836", id: "70143836" },
    ];
    const responses = await Promise.all(targets.map((t) => request("GET", t.url, {
        allowHttpErrors: true,
        headers: browserHeaders(),
    })));
    if (responses.some((response) => response.status === 403)) {
        return mediaResult("Netflix", "no", "", "HTTP 403");
    }
    const pages = responses.map((response) => response.body);
    const region = firstMatch(pages.join("\n"), [
        /"countryCode"\s*:\s*"([A-Z]{2})"/i,
        /"id"\s*:\s*"([A-Z]{2})"\s*,\s*"countryName"/i,
    ]);
    // 判据：标题页 graphql 数据里存在所请求的 videoId = 该片可访问。
    // 注意："Oh no!" 是 Netflix 未登录页的通用文案，不是不可用信号（曾导致误判）。
    const available = pages.map((body, index) => body.indexOf(`"videoId":${targets[index].id}`) !== -1);
    const unavailable = pages.map((body) => /NSEZ-404/i.test(body));
    if (available[0] || available[1]) {
        return mediaResult("Netflix", "yes", region, "测试片标题页可访问");
    }
    if (unavailable[0] && unavailable[1]) {
        return mediaResult("Netflix", "no", region, "两部测试片均返回不可用");
    }
    return mediaResult("Netflix", "no", region, "测试片不可访问");
}

async function testYouTube() {
    const response = await request("GET", "https://www.youtube.com/premium", {
        allowHttpErrors: true,
        headers: Object.assign(browserHeaders(), {
            "Accept-Language": "en-US,en;q=0.9",
            Cookie: "CONSENT=YES+cb.20220301-11-p0.en+FX+700",
        }),
    });
    const body = response.body;
    if (/www\.google\.cn/i.test(body)) {
        return mediaResult("YouTube", "no", "CN", "重定向至 google.cn");
    }
    const region = firstMatch(body, [/contentRegion[^A-Z]{0,12}([A-Z]{2})"/i]);
    if (/Premium is not available in your country/i.test(body)) {
        return mediaResult("YouTube", "no", region, "页面明确显示 Premium 不可用");
    }
    // 判据：页面含 "YouTube Premium" 特征即可解锁；contentRegion 缺失时不能误判（曾导致明明可看显示不可用）
    if (/YouTube Premium/i.test(body)) {
        return mediaResult("YouTube", "yes", region, "Premium 页面可访问");
    }
    return mediaResult("YouTube", "unknown", region, "状态未识别");
}

async function testPrimeVideo() {
    const response = await request("GET", "https://www.primevideo.com/", {
        allowHttpErrors: true,
        headers: browserHeaders(),
    });
    const region = firstMatch(response.body, [
        /"currentTerritory"\s*:\s*"([A-Z]{2})"/i,
        /currentTerritory\\?"\s*:\s*\\?"([A-Z]{2})/i,
    ]);
    if (region) return mediaResult("Prime Video", "yes", region, "currentTerritory");
    if (response.status === 403 || /not available in your location/i.test(response.body)) {
        return mediaResult("Prime Video", "no", "", "地区受限");
    }
    return mediaResult("Prime Video", "unknown", "", "地区未识别");
}

async function testReddit() {
    const response = await request("GET", "https://www.reddit.com/", {
        allowHttpErrors: true,
        headers: browserHeaders(),
    });
    const region = firstMatch(response.body, [
        /country\s*=\s*"([A-Z]{2})"/i,
        /"countryCode"\s*:\s*"([A-Z]{2})"/i,
    ]);
    if (response.status === 200) return mediaResult("Reddit", "yes", region, "HTTP 200");
    if (response.status === 403) return mediaResult("Reddit", "no", "", "HTTP 403");
    return mediaResult("Reddit", "unknown", region, `HTTP ${response.status || "?"}`);
}

async function testChatGPT() {
    const tasks = await Promise.all([
        capture(request("GET", "https://api.openai.com/compliance/cookie_requirements", {
            allowHttpErrors: true,
            headers: Object.assign(browserHeaders(), {
                Accept: "*/*",
                Authorization: "Bearer null",
                "Content-Type": "application/json",
                Origin: "https://platform.openai.com",
                Referer: "https://platform.openai.com/",
            }),
        })),
        capture(request("GET", "https://ios.chat.openai.com/", {
            allowHttpErrors: true,
            headers: browserHeaders(),
        })),
        capture(request("GET", "https://chatgpt.com/cdn-cgi/trace", {
            allowHttpErrors: true,
            headers: browserHeaders(),
        })),
    ]);
    const web = tasks[0].ok ? tasks[0].value : null;
    const app = tasks[1].ok ? tasks[1].value : null;
    const trace = tasks[2].ok ? tasks[2].value : null;
    const region = trace ? firstMatch(trace.body, [/^loc=([A-Z]{2})$/im]) : "";
    const webState = classifyChatGPTWeb(web);
    const appState = classifyChatGPTApp(app);

    if (!web && !app) return mediaResult("ChatGPT", "unknown", region, "请求失败");
    if (webState === "available" && appState === "available") {
        return mediaResult("ChatGPT", "yes", region, "Web/App 均通过");
    }
    if (webState === "available" && appState === "blocked") {
        return mediaResult("ChatGPT", "partial", region, `仅 Web；App HTTP ${app.status}`);
    }
    if (appState === "available" && webState === "blocked") {
        return mediaResult("ChatGPT", "partial", region, `仅 App；Web HTTP ${web.status}`);
    }
    if (webState === "blocked" && appState === "blocked") {
        return mediaResult("ChatGPT", "no", region, "Web/App 均受限");
    }
    if (webState === "available") {
        return mediaResult("ChatGPT", "partial", region, "Web 通过；App 未确认");
    }
    if (appState === "available") {
        return mediaResult("ChatGPT", "partial", region, "App 通过；Web 未确认");
    }
    const details = [];
    if (webState === "blocked") details.push("Web 受限");
    if (appState === "blocked") details.push("App 受限");
    return mediaResult("ChatGPT", "unknown", region,
        details.length ? `${details.join("；")}；另一端未确认` : "响应不足以确认");
}

async function testDazn() {
    const response = await request("POST", "https://startup.core.indazn.com/misl/v5/Startup", {
        allowHttpErrors: true,
        headers: {
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        },
        body: JSON.stringify({
            LandingPageKey: "generic",
            Platform: "web",
            PlatformAttributes: {},
            Manufacturer: "",
            PromoCode: "",
            Version: "2",
        }),
    });
    const region = firstMatch(response.body, [/"GeolocatedCountry"\s*:\s*"([A-Za-z]{2})"/i]);
    if (region) return mediaResult("Dazn", "yes", region, "GeolocatedCountry 字段");
    if (response.status !== 200) return mediaResult("Dazn", "unknown", "", `HTTP ${response.status || "?"}`);
    return mediaResult("Dazn", "no", "", "未返回地区字段");
}

async function testParamountPlus() {
    const response = await request("GET", "https://www.paramountplus.com/", {
        allowHttpErrors: true,
        redirection: false,
        headers: browserHeaders(),
    });
    if (response.status === 200) return mediaResult("Paramount+", "yes", "", "HTTP 200");
    if (response.status === 302) return mediaResult("Paramount+", "no", "", "HTTP 302 重定向受限页");
    return mediaResult("Paramount+", "unknown", "", `HTTP ${response.status || "?"}`);
}

async function testDiscoveryPlus() {
    // 沿用 KOP-XIAO/QuantumultX 原脚本的检测方式：先拿短期 token，再带一段固定的分析用 Cookie
    // 查询 currentLocationTerritory。这段 Cookie 是原脚本里写死的老值（非登录态凭证，只是分析用途），
    // Discovery+ 后端接口一旦调整这项就可能失效，属于这三项里最容易先失灵的一个。
    const tokenUrl = "https://us1-prod-direct.discoveryplus.com/token?deviceId=d1a4a5d25212400d1e6985984604d740&realm=go&shortlived=true";
    let tokenResp;
    try {
        tokenResp = await requestJson(tokenUrl, {
            headers: { "User-Agent": USER_AGENT },
            verify: false,
        });
    } catch (error) {
        return mediaResult("Discovery+", "unknown", "", `Token 获取失败: ${errorMessage(error)}`);
    }
    const token = tokenResp && tokenResp.data && tokenResp.data.attributes
        ? tokenResp.data.attributes.token
        : "";
    if (!token) return mediaResult("Discovery+", "unknown", "", "Token 字段缺失");

    const cookie = "_gcl_au=1.1.858579665.1632206782; _rdt_uuid=1632206782474.6a9ad4f2-8ef7-4a49-9d60-e071bce45e88;"
        + " _scid=d154b864-8b7e-4f46-90e0-8b56cff67d05; _pin_unauth=dWlkPU1qWTRNR1ZoTlRBdE1tSXdNaTAwTW1Nd0xUbGxORFV0WWpZMU0yVXdPV1l6WldFeQ;"
        + " _sctr=1|1632153600000; aam_fw=aam%3D9354365%3Baam%3D9040990; aam_uuid=24382050115125439381416006538140778858;"
        + ` st=${token}; gi_ls=0; _uetvid=a25161a01aa711ec92d47775379d5e4d;`
        + " AMCV_BC501253513148ED0A490D45%40AdobeOrg=-1124106680%7CMCIDTS%7C18894%7CMCMID%7C24223296309793747161435877577673078228%7CMCAAMLH-1633011393%7C9%7CMCAAMB-1633011393%7CRKhpRz8krg2tLO6pguXWp5olkAcUniQYPHaMWWgdJ3xzPWQmdj0y%7CMCOPTOUT-1632413793s%7CNONE%7CvVersion%7C5.2.0;"
        + " ass=19ef15da-95d6-4b1d-8fa2-e9e099c9cc38.1632408400.1632406594";

    let meResp;
    try {
        meResp = await requestJson("https://us1-prod-direct.discoveryplus.com/users/me", {
            headers: {
                "User-Agent": USER_AGENT,
                Cookie: cookie,
            },
            verify: false,
            ciphers: "DEFAULT@SECLEVEL=1",
            allowHttpErrors: true,
        });
    } catch (error) {
        return mediaResult("Discovery+", "unknown", "", `查询失败: ${errorMessage(error)}`);
    }
    const territory = meResp && meResp.data && meResp.data.attributes
        ? meResp.data.attributes.currentLocationTerritory
        : "";
    if (!territory) return mediaResult("Discovery+", "unknown", "", "字段缺失");
    return territory.toLowerCase() === "us"
        ? mediaResult("Discovery+", "yes", territory.toUpperCase(), "currentLocationTerritory")
        : mediaResult("Discovery+", "no", territory.toUpperCase(), "currentLocationTerritory");
}

async function testTalkatone() {
    // Talkatone 电话解锁可用性检测：出口 IP 地区 + IP 属性（代理/机房/移动）+ Talkatone 相关域名连通性。
    // 只能给出高概率结论，Talkatone 有服务端账号/设备/IP 风控，最终以 App 实测为准。
    try {
        const ip = await getEgressIpInfo();
        const countryCode = String((ip && ip.countryCode) || "").toUpperCase();
        const geoOk = countryCode === "US" || countryCode === "CA";
        const isProxy = !!(ip && ip.proxy);
        const isHosting = !!(ip && ip.hosting);
        const isMobile = !!(ip && ip.mobile);
        const asn = String((ip && ip.asn) || "").toUpperCase();
        const blockedAsn = TALKATONE_BLOCKED_ASNS.indexOf(asn) !== -1;

        // 302/403/404 均视为"已到达服务器"；网络超时/DNS 失败/5xx 视为不通
        const probeUrls = [
            "https://tktn.be/",
            "https://www.talkatone.com/",
            "https://vm.talkatone.com/",
        ];
        const probes = await Promise.all(probeUrls.map((url) => capture(request("GET", url, {
            allowHttpErrors: true,
            headers: browserHeaders(),
            timeout: 8,
        }))));
        let reachable = 0;
        const probeInfo = [];
        probes.forEach((p, index) => {
            const domain = probeUrls[index].replace(/^https?:\/\//, "");
            if (p.ok && Number.isFinite(p.value.status) && p.value.status >= 200 && p.value.status < 500) {
                reachable += 1;
                probeInfo.push(`${domain}=${p.value.status}`);
            } else {
                probeInfo.push(`${domain}=不通`);
            }
        });

        const flags = [];
        if (isProxy) flags.push("代理IP");
        if (isHosting) flags.push("机房IP");
        if (isMobile) flags.push("移动IP");

        // 二值判定：只有 ✅ 可用 / ❌ 不可用，具体原因放 detail
        // 实测反馈：机房 IP（如 DMIT）实际可解锁，不再判死；公开代理才是高概率被风控
        let status;
        let detail;
        if (!ip || !ip.countryCode) {
            status = "no";
            detail = "出口 IP 信息获取失败";
        } else if (!geoOk) {
            status = "no";
            detail = `非 US/CA（${countryCode}）`;
        } else if (reachable < 2) {
            status = "no";
            detail = `探测仅 ${reachable}/3 通`;
        } else if (isProxy) {
            status = "no";
            detail = "公开代理IP，风控风险高";
        } else if (blockedAsn) {
            status = "no";
            detail = `${asn} 实测风控段`;
        } else if (isHosting) {
            status = "yes";
            detail = "机房IP，实测为准";
        } else {
            status = "yes";
            detail = "高概率可用";
        }

        // 详细数据只进日志，弹窗保持与其他检测项一致的简洁格式
        const location = [ip && ip.city, ip && ip.regionName].filter(Boolean).join(" · ");
        const identity = [ip && (ip.isp || ip.org || ""), asn].filter(Boolean).join(" · ");
        console.log(`[Talkatone] 出口IP ${ip ? ip.query : "获取失败"} · ${location} · ${identity} · 属性 ${flags.join("/") || "正常"} · 探测 ${probeInfo.join(" ")}`);
        return mediaResult("Talkatone", status, countryCode, detail);
    } catch (error) {
        return mediaResult("Talkatone", "unknown", "", `检测异常: ${errorMessage(error)}`);
    }
}

async function getEgressIpInfo() {
    // 主源 ip-api.com：免费版仅支持 HTTP（HTTPS 需付费 key），返回 proxy/hosting/mobile 属性
    // 备用源 ipwho.is：HTTPS 可用，但不提供代理/机房标记，失败时降级使用
    const targets = [
        "http://ip-api.com/json/?fields=status,message,country,countryCode,regionName,city,isp,org,as,query,proxy,hosting,mobile",
        "https://ipwho.is/",
    ];
    for (const url of targets) {
        const result = await capture(request("GET", url, {
            allowHttpErrors: true,
            headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
            timeout: 8,
        }));
        if (!result.ok) continue;
        try {
            const data = JSON.parse(result.value.body) || {};
            if (url.indexOf("ip-api.com") !== -1) {
                if (data.status === "success") {
                    return {
                        query: data.query,
                        countryCode: data.countryCode,
                        regionName: data.regionName,
                        city: data.city,
                        isp: data.isp,
                        org: data.org,
                        asn: normalizeAsn(data.as),
                        proxy: data.proxy === true || data.proxy === "true",
                        hosting: data.hosting === true || data.hosting === "true",
                        mobile: data.mobile === true || data.mobile === "true",
                    };
                }
            } else if (data.success === true) {
                return {
                    query: data.ip,
                    countryCode: data.country_code,
                    regionName: data.region,
                    city: data.city,
                    isp: data.connection && data.connection.isp,
                    org: data.connection && data.connection.org,
                    asn: normalizeAsn(data.connection && data.connection.asn),
                    proxy: false,
                    hosting: false,
                    mobile: false,
                };
            }
        } catch (_) { /* 解析失败则尝试下一个源 */ }
    }
    return null;
}

function normalizeAsn(value) {
    const text = String(value === null || typeof value === "undefined" ? "" : value).trim();
    const match = text.match(/AS?\s*(\d+)/i);
    return match ? `AS${match[1]}` : "";
}

function classifyChatGPTWeb(response) {
    if (!response) return "unknown";
    const body = String(response.body || "");
    if (/unsupported_country/i.test(body)
        || /sorry,\s*you have been blocked|access denied|cf-error/i.test(body)) {
        return "blocked";
    }
    if (/cookie_consent_required/i.test(body)) return "available";
    if (response.status >= 200 && response.status < 300) return "available";
    return "unknown";
}

function classifyChatGPTApp(response) {
    if (!response) return "unknown";
    const body = String(response.body || "");
    if (/request is not allowed\.\s*please try again later\./i.test(body)) {
        return "available";
    }
    if (/you may be connected to a disallowed isp|\bVPN\b|unsupported_country/i.test(body)
        || /sorry,\s*you have been blocked|access denied|cf-error/i.test(body)) {
        return "blocked";
    }
    if (response.status >= 200 && response.status < 400) return "available";
    return "unknown";
}

function render(media, ipInfo) {
    const displayNodeName = truncateText(nodeName, 30);
    const ipLine = ipInfo && ipInfo.query
        ? `出口IP · ${ipInfo.query} · ${ipInfo.countryCode || ""}${ipInfo.regionName ? " · " + ipInfo.regionName : ""}`
        : "出口IP · 获取失败";
    const ipWarn = "";

    const html = [
        '<div style="font-family:-apple-system,BlinkMacSystemFont;font-size:14px;line-height:1.5;text-align:left;overflow-wrap:anywhere">',
        '<div style="font-size:12px;line-height:12px">&nbsp;</div>',
        '<div style="font-size:18px;font-weight:700;line-height:1.2;margin-bottom:12px">节点解锁检测</div>',
        `<div style="color:#8e8e93;font-size:11px;margin-bottom:10px">节点 · ${escapeHtml(displayNodeName)}<br>${escapeHtml(ipLine)}</div>${ipWarn}`,
        section("IP解锁详情", renderMediaList(media)),
        '<div style="font-size:9px;line-height:9px">&nbsp;</div>',
        '<div style="color:#8e8e93;font-size:10px;line-height:1.45">各服务检测结果独立展示，不生成综合结论。Talkatone 为高概率判断，最终以 App 实测为准。</div>',
        "</div>",
    ].join("");

    $done({
        title: "\u200B",
        htmlMessage: html,
    });
}

function renderMediaList(rows) {
    if (!rows.length) return mutedLine("本次没有检测结果");
    return rows.map((row) => {
        const status = mediaStatus(row.status);
        const icon = row.status === "yes" ? "✅" : row.status === "partial" ? "🟠" : "❌";
        const summary = `${status.text}${row.region ? ` · [${row.region}]` : ""}`;
        const detail = row.detail
            ? `<div style="font-size:11px;color:#8e8e93;margin-top:1px">${escapeHtml(row.detail)}</div>`
            : "";
        return '<div style="margin-bottom:7px">'
            + `<span>${icon}</span>&nbsp;<span style="font-weight:700">${escapeHtml(row.name)}</span>&nbsp;&nbsp;`
            + `<span style="color:${status.color};font-weight:600">${escapeHtml(summary)}</span>${detail}`
            + "</div>";
    }).join("");
}

function mediaStatus(status) {
    if (status === "yes") return { text: "解锁", color: "#00a67d" };
    if (status === "partial") return { text: "部分可用", color: "#ff9500" };
    if (status === "no") return { text: "不可用", color: "#ff3b30" };
    return { text: "未确认", color: "#8e8e93" };
}

function mediaResult(name, status, region, detail) {
    return { name, status, region: region || "", detail: detail || "" };
}

function section(title, content) {
    return '<div style="font-size:6px;line-height:6px">&nbsp;</div>'
        + '<div>'
        + `<div style="color:#0A84FF;font-weight:700;font-size:14px;margin-bottom:6px">▌${escapeHtml(title)}</div>`
        + `${content}</div>`;
}

function mutedLine(value) {
    return `<div style="color:#8e8e93;font-size:11px;margin:5px 0;line-height:1.45">${escapeHtml(value)}</div>`;
}

function browserHeaders() {
    return {
        Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": USER_AGENT,
    };
}

function requestJson(url, options) {
    const config = options || {};
    return request(config.method || "GET", url, config).then((response) => {
        try {
            return JSON.parse(response.body);
        } catch (_) {
            throw new Error("JSON 响应解析失败");
        }
    });
}

function request(method, url, options) {
    const config = options || {};
    const targetPolicy = typeof config.node !== "undefined" ? String(config.node || "").trim() : nodeName;
    const requestOptions = {
        url,
        method: String(method || config.method || "GET").toUpperCase(),
        headers: config.headers || browserHeaders(),
        opts: {},
    };
    if (targetPolicy && targetPolicy.toUpperCase() !== "DIRECT") {
        requestOptions.opts.policy = targetPolicy;
    }
    // 默认 10s 超时：不设超时在 QX 中会挂起，导致同一节点多次检测结果不一致
    requestOptions.timeout = typeof config.timeout !== "undefined" ? Number(config.timeout) : 10;
    if (typeof config.body !== "undefined") requestOptions.body = config.body;
    if (typeof config.redirection !== "undefined") requestOptions.opts.redirection = config.redirection;
    if (typeof config.verify !== "undefined") requestOptions.verify = config.verify;
    if (typeof config.ciphers !== "undefined") requestOptions.ciphers = config.ciphers;
    return $task.fetch(requestOptions).then((response) => {
        const status = Number(response && response.statusCode);
        if (!config.allowHttpErrors && (!Number.isFinite(status) || status < 200 || status >= 300)) {
            throw new Error(`HTTP ${status || "?"}`);
        }
        return { status, body: String((response && response.body) || ""), response: response || {} };
    }, (reason) => {
        throw new Error(errorMessage(reason && reason.error ? reason.error : reason));
    });
}

function capture(promise) {
    return Promise.resolve(promise).then(
        (value) => ({ ok: true, value }),
        (error) => ({ ok: false, error: errorMessage(error) })
    );
}

function truncateText(value, maxLength) {
    const text = String(value || "");
    const limit = Number(maxLength) || 0;
    return limit > 1 && text.length > limit
        ? `${text.slice(0, limit - 1)}…`
        : text;
}

function firstMatch(text, patterns) {
    for (let i = 0; i < patterns.length; i += 1) {
        const match = String(text || "").match(patterns[i]);
        if (match && match[1]) return String(match[1]).toUpperCase();
    }
    return "";
}

function escapeHtml(value) {
    return String(value === null || typeof value === "undefined" ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function errorMessage(error) {
    return error && error.message ? String(error.message) : String(error);
}

function finishError(message) {
    $done({
        title: "节点解锁检测",
        content: message,
    });
}

}

function __block_check($done){
/**
 * 节点连通性检测 · Quantumult X event-interaction
 * 来源：https://github.com/RavelloH
 *
 * [task_local]
 * event-interaction https://raw.githubusercontent.com/frankgoing/sub-gary/refs/heads/main/sub-fix/sub-flies-main/Qutuanmult%20x/block_check, tag=节点阻断检测, img-url=bolt.horizontal.icloud.fill.system, enabled=true
 */

const IP_API = "http://ip-api.com/json?lang=zh-CN";
const CHECK_HOST = "https://check-host.net";
const GP_API = "https://api.globalping.io/v1/measurements";
const TIMEOUT = 8000;

function run() {
  var tag = $environment.params;
  if (!tag) return done("未获取到节点名称");

  $configuration.sendMessage({
    action: "get_server_description",
    content: tag
  }).then(function(resolve) {
    var host = null, port = null;
    if (resolve.ret && resolve.ret[tag]) {
      var desc = resolve.ret[tag];
      var eq = desc.indexOf("=");
      if (eq !== -1) {
        var afterEq = desc.substring(eq + 1);
        var comma = afterEq.indexOf(",");
        var hp = comma === -1 ? afterEq : afterEq.substring(0, comma);
        var colon = hp.lastIndexOf(":");
        var bracket = hp.lastIndexOf("]");
        if (colon !== -1 && bracket < colon) {
          host = hp.substring(0, colon);
          port = hp.substring(colon + 1);
        }
      }
    }
    startChecks(tag, host, port);
  }, function() {
    startChecks(tag, null, null);
  });
}

function startChecks(tag, host, port) {
  var opts = { policy: $environment.params };

  var pA = $task.fetch({ url: IP_API, opts: opts, timeout: TIMEOUT })
    .then(function(r) { return { src: "node", ok: true, data: JSON.parse(r.body) }; })
    .catch(function() { return { src: "node", ok: false }; });

  var pB = $task.fetch({ url: IP_API, timeout: TIMEOUT })
    .then(function(r) { return { src: "direct", ok: true, data: JSON.parse(r.body) }; })
    .catch(function() { return { src: "direct", ok: false }; });

  var pC;
  if (host && port) {
    var target = host + ":" + port;
    var checkUrl = CHECK_HOST + "/check-tcp?host=" + encodeURIComponent(target) + "&max_nodes=10";
    pC = $task.fetch({ url: checkUrl, headers: { "Accept": "application/json" }, timeout: TIMEOUT })
      .then(function(r) {
        var d = JSON.parse(r.body);
        if (!d.ok || !d.request_id) return { src: "remote", ok: false, error: "提交失败" };
        var rid = d.request_id;
        var nodes = d.nodes || {};
        var names = Object.keys(nodes);
        var countryMap = {};
        names.forEach(function(n) {
          var info = nodes[n];
          if (info && info.length >= 1) countryMap[n] = info[0];
        });
        return new Promise(function(resolve) {
          setTimeout(function() {
            $task.fetch({ url: CHECK_HOST + "/check-result/" + rid, headers: { "Accept": "application/json" }, timeout: TIMEOUT })
              .then(function(r2) {
                var res = JSON.parse(r2.body);
                var reachable = false;
                var items = [];
                names.forEach(function(n) {
                  var cc = countryMap[n] || "";
                  var flag = cc ? getFlag(cc) : "\uD83C\uDF0D";
                  if (res[n] && Array.isArray(res[n]) && res[n].length > 0 && res[n][0].time !== undefined) {
                    reachable = true;
                    items.push({ flag: flag, ms: formatMs(res[n][0].time * 1000) });
                  } else {
                    items.push({ flag: flag, ms: "--.--ms" });
                  }
                });
                resolve({ src: "remote", ok: reachable, data: items });
              }, function() {
                resolve({ src: "remote", ok: false, error: "查询失败" });
              });
          }, 3500);
        });
      })
      .catch(function() { return { src: "remote", ok: false, error: "请求失败" }; });
  } else {
    pC = Promise.resolve({ src: "remote", ok: false, error: "无地址信息" });
  }

  Promise.allSettled([pA, pB, pC]).then(function(results) {
    var node = results[0].value;
    var direct = results[1].value;
    var checkHost = results[2].value;

    var nOk = node && node.ok;
    var dOk = direct && direct.ok;
    var cOk = checkHost && checkHost.ok;

    if (dOk && cOk && !nOk && host && port) {
      runGlobalping(tag, host, port, node, direct, checkHost);
    } else {
      render(tag, node, direct, checkHost, null);
    }
  });
}

function runGlobalping(tag, host, port, node, direct, checkHost) {
  var body = {
    type: "ping",
    target: host,
    measurementOptions: { port: parseInt(port), protocol: "TCP" },
    locations: [{ country: "CN", magic: "eyeball-network" }],
    limit: 12
  };

  $task.fetch({
    url: GP_API,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    timeout: TIMEOUT
  }).then(function(r) {
    var d = JSON.parse(r.body);
    if (!d.id) { render(tag, node, direct, checkHost, null); return; }

    setTimeout(function() {
      $task.fetch({
        url: GP_API + "/" + d.id,
        headers: { "Accept": "application/json" },
        timeout: TIMEOUT
      }).then(function(r2) {
        render(tag, node, direct, checkHost, JSON.parse(r2.body));
      }, function() {
        render(tag, node, direct, checkHost, null);
      });
    }, 6000);
  }).catch(function() {
    render(tag, node, direct, checkHost, null);
  });
}

function render(tag, node, direct, remote, gpData) {
  var nOk = node && node.ok;
  var dOk = direct && direct.ok;

  // 节点代理
  var nodeHtml = "";
  if (nOk && node.data) {
    var d = node.data;
    var loc = [d.country, d.regionName, d.city].filter(Boolean).join(" - ");
    nodeHtml = '<div style="padding:8px 0;border-bottom:1px solid #E2E8F0">'
      + '<div style="font-weight:600;font-size:15px">\u2705 \u8282\u70B9\u4EE3\u7406 \u6B63\u5E38</div>'
      + '<div style="color:#64748B;font-size:12px;margin-top:2px">' + esc(d.query) + ' \u00B7 ' + esc(loc) + '</div>'
      + (d.isp ? '<div style="color:#94A3B8;font-size:11px;margin-top:1px">' + esc(d.isp) + '</div>' : "")
      + '</div>';
  } else {
    nodeHtml = '<div style="padding:8px 0;border-bottom:1px solid #E2E8F0">'
      + '<div style="font-weight:600;color:#EF4444">\u274C \u8282\u70B9\u4EE3\u7406 \u4E0D\u53EF\u8FBE</div>'
      + '</div>';
  }

  // 本机直连
  var directHtml = '<div style="padding:8px 0;border-bottom:1px solid #E2E8F0">'
    + '<div style="font-weight:600;font-size:15px">'
    + (dOk ? "\u2705 \u672C\u673A\u7F51\u7EDC \u6B63\u5E38" : "\u274C \u672C\u673A\u7F51\u7EDC \u5F02\u5E38")
    + '</div>';
  if (dOk && direct.data) {
    directHtml += '<div style="color:#64748B;font-size:12px;margin-top:2px">' + esc(direct.data.query) + ' \u00B7 ' + esc(direct.data.isp || "") + '</div>';
  }
  directHtml += '</div>';

  // 远端探测
  var remoteHtml = '<div style="padding:8px 0;border-bottom:1px solid #E2E8F0">'
    + '<div style="font-weight:600;margin-bottom:4px">\uD83D\uDD0D \u8FDC\u7AEF\u63A2\u6D4B</div>';
  if (remote && remote.ok && remote.data && remote.data.length > 0) {
    for (var i = 0; i < remote.data.length; i += 2) {
      var left = remote.data[i];
      var right = i + 1 < remote.data.length ? remote.data[i + 1] : null;
      remoteHtml += '<div style="display:flex;justify-content:space-between;font-size:13px;padding:2px 0">'
        + '<span>' + left.flag + ' ' + left.ms + '</span>';
      if (right) remoteHtml += '<span>' + right.flag + ' ' + right.ms + '</span>';
      remoteHtml += '</div>';
    }
  } else if (remote && remote.error) {
    remoteHtml += '<div style="color:#EF4444;font-size:12px">\u26A0\uFE0F ' + esc(remote.error) + '</div>';
  } else {
    remoteHtml += '<div style="color:#94A3B8;font-size:12px">-- \u8FDC\u7AEF\u63A2\u6D4B\u672A\u6267\u884C</div>';
  }
  remoteHtml += '</div>';

  // 国内探测
  var gpHtml = "";
  if (gpData && gpData.results) {
    var analysis = analyzeBlockSource(gpData);
    if (analysis) {
      var ispOrder = ["\u4E2D\u56FD\u7535\u4FE1", "\u4E2D\u56FD\u8054\u901A", "\u4E2D\u56FD\u79FB\u52A8"];
      var ispAbbr = {"\u4E2D\u56FD\u7535\u4FE1": "\u7535\u4FE1", "\u4E2D\u56FD\u8054\u901A": "\u8054\u901A", "\u4E2D\u56FD\u79FB\u52A8": "\u79FB\u52A8"};
      var allProbes = [];
      for (var j = 0; j < ispOrder.length; j++) {
        var key = ispOrder[j];
        var group = analysis.ispGroups[key];
        if (!group) continue;
        for (var p = 0; p < group.probes.length; p++) {
          allProbes.push({
            label: ispAbbr[key] + "\u00B7" + group.probes[p].city,
            ms: group.probes[p].ms,
            ok: group.probes[p].ok
          });
        }
      }

      var domesticReachable = allProbes.some(function(p) { return p.ok; });
      gpHtml = '<div style="padding:8px 0;border-bottom:1px solid #E2E8F0">'
        + '<div style="font-weight:600;margin-bottom:4px">\uD83C\uDF0D \u56FD\u5185\u63A2\u6D4B</div>'
        + '<div style="font-weight:600;font-size:14px;margin-bottom:6px">'
        + (domesticReachable ? "\u2705 \u53EF\u8FBE" : "\u274C \u4E0D\u53EF\u8FBE")
        + '</div>';
      for (var i2 = 0; i2 < allProbes.length; i2 += 2) {
        var l = allProbes[i2];
        var r = i2 + 1 < allProbes.length ? allProbes[i2 + 1] : null;
        var lc = l.ok ? "#10B981" : "#EF4444";
        gpHtml += '<div style="display:flex;justify-content:space-between;font-size:12px;padding:2px 0">'
          + '<span>' + esc(l.label) + '</span>'
          + '<span style="font-family:Menlo,monospace;color:' + lc + '">' + l.ms + '</span>';
        if (r) {
          var rc = r.ok ? "#10B981" : "#EF4444";
          gpHtml += '<span>' + esc(r.label) + '</span>'
            + '<span style="font-family:Menlo,monospace;color:' + rc + '">' + r.ms + '</span>';
        }
        gpHtml += '</div>';
      }
      gpHtml += '<div style="margin-top:6px;font-size:13px;font-weight:600">' + esc(analysis.conclusion) + '</div>';
      gpHtml += '</div>';
    }
  }

  // 结论
  var conclusion = "", conclusionColor = "#64748B";
  if (!dOk) {
    conclusion = "\u26A0\uFE0F \u672C\u673A\u7F51\u7EDC\u5F02\u5E38\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC\u8FDE\u63A5";
    conclusionColor = "#EF4444";
  } else if (nOk) {
    conclusion = "\u2705 \u8282\u70B9\u6B63\u5E38\uFF0C\u53EF\u6B63\u5E38\u8FDE\u63A5";
    conclusionColor = "#10B981";
  } else if (!nOk && dOk && remote && remote.ok) {
    conclusion = "\u26A0\uFE0F \u8282\u70B9\u65E0\u6CD5\u8FDE\u63A5\uFF0C\u4F46\u5916\u7F51\u53EF\u8FBE -- \u53EF\u80FD\u88AB\u963B\u65AD";
    conclusionColor = "#F59E0B";
  } else if (!nOk && dOk) {
    conclusion = "\u274C \u8282\u70B9\u79BB\u7EBF\u6216\u88AB\u963B\u65AD";
    conclusionColor = "#EF4444";
  } else {
    conclusion = "\u2753 \u6570\u636E\u4E0D\u5B8C\u6574";
  }

  var html = '<div style="font-family:-apple-system,BlinkMacSystemFont;font-size:14px;line-height:1.5">'
    + '<div style="font-size:20px;font-weight:700;color:#0F172A;margin-bottom:2px">节点阻断检测</div>'
    + '<div style="font-size:18px;font-weight:700;color:#334155;margin-bottom:8px">' + esc(tag) + '</div>'
    + nodeHtml + directHtml + remoteHtml + gpHtml
    + '<div style="padding:8px 0">'
    + '<div style="font-weight:600;font-size:14px;margin-bottom:4px">\uD83D\uDCCB \u8BCA\u65AD\u7ED3\u8BBA</div>'
    + '<div style="font-weight:600;font-size:14px;color:' + conclusionColor + '">' + conclusion + '</div>'
    + '</div>'
    + '</div>';

  $done({
    title: "\u200B",
    htmlMessage: html
  });
}

function done(msg) {
  $done({
    title: "\u200B",
    htmlMessage: '<div style="font-family:-apple-system,BlinkMacSystemFont;font-size:14px"><span style="font-weight:600;color:#EF4444">\u26A0\uFE0F ' + esc(msg) + '</span></div>'
  });
}

function getFlag(cc) {
  if (!cc || cc.length !== 2) return "\uD83C\uDF0D";
  var cp = cc.toUpperCase().split("").map(function(c) { return 127397 + c.charCodeAt(); });
  return String.fromCodePoint.apply(null, cp);
}

function formatMs(ms) {
  if (ms <= 0) return "0.00ms";
  if (ms >= 10000) return Math.floor(ms) + "ms";
  if (ms >= 1000) return Math.floor(ms).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "ms";
  if (ms >= 100) return ms.toFixed(1) + "ms";
  if (ms >= 10) return ms.toFixed(2) + "ms";
  return ms.toFixed(3) + "ms";
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

run();
}

function __ours($done){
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

}

(async () => {
  const [risk, media, block, extra] = await Promise.all([__part(__IPfengxian), __part(__IPjiesuo), __part(__block_check), __part(__ours)]);
  const sep = '<hr style="border:none;border-top:1px solid #ddd;margin:14px 0">';
  const html = '<div style="font-family:-apple-system,BlinkMacSystemFont;font-size:14px;line-height:1.5">'
    + risk + sep + media + sep + block + sep + extra + '</div>';
  $done({ title: "节点全能检测", htmlMessage: html });
})();
