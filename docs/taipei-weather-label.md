# 台北天气页脚修正

Surge PRE 中的 [TaiwanPlaces.js](../src/TaiwanPlaces.js)只把台北地点记录里完整匹配的英文地址字段 `Taiwan China` 改为 `Taiwan`。例如，原来的 `Weather for Taibei, Taiwan China` 预期显示为 `Weather for Taibei, Taiwan`。城市拼写、中文地名、地区码、时区、坐标和天气来源都保留原值。已经显示为 `Taipei` 的城市也保留原拼写。

从 v4.0.3-pre.8 起，固定 PRE 模块包含这两个脚本入口。无需另装实验模块。Surge 会解密整个 `dispatcher.is.autonavi.com` 域名，地图等应用的流量也可能受影响。脚本不主动访问网络或清理系统缓存。

仅把 `Storage`、`Weather.Mode` 和 `Weather.Taiwan` 传给地点脚本。仅在配置来源为 Argument、天气模式为 Replace 或 AppleFirst、台湾选项为 Local 或 CWA 时执行。文字修正停用后域名仍在模块的解密列表中。

## 处理范围

- 只配对 `dispatcher.is.autonavi.com/dispatcher` 上带有天气应用标识的 POST 请求。未配对、签名、非 200、超限或无法识别的响应原样返回。参见 Surge [请求脚本](https://manual.nssurge.com/scripting/http-request.html)和[响应脚本](https://manual.nssurge.com/scripting/http-response.html)。最多保留 8 组临时请求 ID 和时间戳，30 秒后失效。不保存地名正文、搜索词、坐标或凭据。
- 根据 [ARPC 响应头格式参考](https://github.com/doug-leith/ios-protobuf-decoding/blob/main/ios_decoder/arpc.py) 核对版本和负载长度。仅支持长度完全匹配的未压缩 v1 消息，实际改写后重新计算外层字节数和各层 protobuf 长度。无法确认封装时不猜测正文起点。
- 搜索结果中的地点位于 `10.2`。在单条地点内只处理 `4.8.5.1.3.11`、`4.8.31.1.101.2.11` 和 `4.8.31.1.101.100.9`。需要识别到台北城市名称，已有坐标、地区或城市标识相互冲突时跳过该地点。不会全局替换相同文字。

## 验证记录

2026-12-14 在 Mac 上，原生 [MKAddressRepresentations](https://developer.apple.com/documentation/mapkit/mkaddressrepresentations) 的简短地址显示为 `Taibei, Taiwan`，完整地址显示为 `Taibei, Taiwan China`。临时联网测试时，旧脚本配对到 5 个含目标地名的天气响应，未能改写，页脚仍显示原文。结构检查发现搜索消息的外层字段和地址路径。该次测试已恢复配置，未保留响应正文。

更新后的脚本完成以下离线检查。

- `node --test tests/taiwanPlaces.test.mjs` 覆盖地址精确匹配、城市拼写、不同长度和封装、未知字段、请求配对、地图调用以及异常回退。
- 一条本机真实的台北地点记录由 3211 字节变为 3193 字节。递归比较显示只有三处目标地址字段变化。记录中 18 处 `Taibei`、4 处 `CN` 和 1 处 `Asia/Shanghai` 的数量保持一致。给记录加上模拟的 ARPC 包装后，解包结果相同。未将真实记录加入仓库。
- Mac Surge WebView 用合成的消息回放 9 个场景，地图调用和来源字段保持不变。新版尚未联网验证 Mac 或 iPhone 天气页脚，不能据此认定实际 App 已更新。
