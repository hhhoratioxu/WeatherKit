#  iRingo: 🌤 WeatherKit

本分支基于 WeatherKit v4.0.3-pre.7，保留 WK2、WK3 FlatBuffer 和 WK3 JSON 处理路径。天气产品只处理请求与用户启用的数据集的交集。台湾地区选项单独处理请求地区和已有的地名字段。保留原始 Accept。

## 天气数据源

保留现有参数即可沿用原设置。使用 Surge 模块参数时选 `Storage=Argument`。使用 BoxJs 时按原来的存储优先级读取。常规替换仍受 `Weather.Replace` 限制，默认只在 CN 替换。台湾地点可单独选择中央气象署。

| 参数 | 默认值 | 用途 |
| --- | --- | --- |
| `Weather.Mode` | `Replace` | 按原设置替换。可改为 `AppleFirst` 或 `Apple` |
| `Weather.Taiwan` | `Local` | Surge 模块按查询坐标使用台湾地区的 Apple 天气。选 `Off` 沿用以前的规则 |
| `Weather.CurrentProvider` | `Inherit` | 当前实况 |
| `Weather.HourlyProvider` | `Inherit` | 每小时预报 |
| `Weather.DailyProvider` | `Inherit` | 每日预报 |
| `AirQuality.Regions` | 空 | 按明确的请求地区选择空气质量算法 |

三个分项都可选 `Inherit`（跟随 `Weather.Provider`）、`WeatherKit`（保留 Apple）、`ColorfulClouds`（彩云天气）或 `QWeather`（和风天气）。例如，实况选彩云、小时选和风、每日保留 Apple，分别填写 `ColorfulClouds`、`QWeather`、`WeatherKit`。更改一个项目不会切换其他来源。

- `Replace` 沿用原来的替换规则。时间无法匹配时保留 Apple 预报和来源。仅部分时段匹配时，仅合并匹配的时段。
- `AppleFirst` 按整个产品判断。保留可用的实况、小时、每日和空气质量，缺项、空预报或 Apple 明确标记不可用时才尝试补齐。零度、AQI 0、正常零降水都是有效数据。原有预警保留，不凭空生成预警。有效的 Apple AQI 优先于区域算法。
- `Apple` 直接返回原始请求和响应，关闭脚本中的数据改写和第三方补查。模块原有网络规则不变。

分钟降水仍按 `NextHour.Provider` 和来源可用地区补齐。只补缺失或明确不可用的产品，最后一分钟已经结束时拒收整段补查结果。失败时保留原响应，不切换到别的供应商。

## 分地区 AQI

`AirQuality.Regions` 留空时沿用 `AirQuality.Calculate.Algorithm`、原指数来源及目标标准。填写后，每条规则由两位地区码、英文冒号和算法组成，多条用 `|` 分开。例如 `CN:US|US:US|HK:Apple` 对中国大陆、美国采用 WAQI 美标，对香港及其余地区保留 Apple。

支持 `US`、`CN`、`EU`、`Apple` 及配置菜单中的算法原名，如 `WAQI_InstantCast_US`、`HK_AQHI`。地区必须由请求 URL 中唯一的 `country` 明确指定。缺失、重复、未列出或规则不合法时保留 Apple，不用语言或网络位置推断。规则匹配时使用本地计算，缺少污染物仍按原配置查询。

## 在上海等地查看台湾天气

Surge 用户原有设置保持不变。想优先使用[台湾中央气象署乡镇预报](https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=6300700)，请设置 `Storage=Argument`、`Weather.Mode=Replace`、`Weather.Taiwan=CWA`。实况、小时、每日来源可保留 `Inherit`，单项设成 `WeatherKit` 则该项保留 Apple。无需气象署 API 密钥。

- `CWA` 只为请求和设置同时启用、Apple 已返回且可用的产品查询。可合入乡镇实况的气温、体感、相对湿度及观测时间，逐小时预报中时间精确匹配的气温、体感及能明确对应的天气状况，每日预报中同一日期的白天最高温和夜间最低温。稀疏的时点不插值。只对实际合入的产品写入「中央氣象署 + Apple Weather」与乡镇来源链接。App 是否展示这行文字由客户端决定。
- 每次至多并行读取三份气象署网站的公开表格，每份超时时间为 3 秒。只发送县市代码和时间参数，不传 Apple 请求头和精确坐标。公开网页格式可能变化。无匹配、超时、过期、异常或未选中时保留 Apple 对应数据。空气质量、降水、预警保留 Apple。台湾地点不会回退到彩云或和风。气象署来源在 `AppleFirst` 模式下不启用。
- `Local` 是原默认值，台湾地点使用 Apple，当地数据来源由 Apple 决定。`Off` 沿用一般地区规则。`Weather.Mode=Apple` 时完全跳过改写。

`Local` 与 `CWA` 在本机根据查询坐标识别台湾地点。可安全处理的天气及可用性请求使用 `country=TW`，天气时区使用 `Asia/Taipei`。保留语言、坐标、原始 Accept 和请求数据集。地区参数冲突、签名等情况直接保留原请求及响应。离线海岸判断使用 Natural Earth，乡镇匹配使用 [taiwan-atlas](https://github.com/dkaoster/taiwan-atlas) 的简化边界与气象署的 368 个乡镇市区编号。海岸、离岛和行政区交界可能漏判或匹配到邻区。

### 台北天气页脚（Surge PRE）

**从 pre.8 起，PRE 模块额外解密 `dispatcher.is.autonavi.com`。** 地图也使用这个域名。解密适用于整个域名，脚本只改符合条件的天气地点响应。关闭文字修正不会取消解密。不希望解密该域名时请勿启用此版 PRE 模块。

在 `Storage=Argument`、`Weather.Taiwan=Local` 或 `CWA` 且 `Weather.Mode=Replace` 或 `AppleFirst` 时，脚本会在配对成功的台北天气地点记录中把完整地址字段 `Taiwan China` 改为 `Taiwan`。原来是 `Taibei, Taiwan China` 的地址会保留 `Taibei`。已有的天气请求 `locationInfo` 处理逻辑保持不变。不写入系统收藏，不清缓存。若天气 App 直接使用已保存的地名，页脚可能仍显示旧地址。[处理范围与离线验证](docs/taipei-weather-label.md)

## 通勤降雨提醒（只支持 Surge）

默认关闭。使用 Surge 模块参数时选 `Storage=Argument`，启用 `forecastNextHour` 并将 `NextHour.Commute` 改为 `All`（降雨开始、结束和强降雨）或 `Heavy`（仅强降雨）。`NextHour.CommuteHours` 留空表示全天，例 `07:00-09:00|17:00-19:00` 为每天本地早晚时段，可跨午夜，含起始时刻、不含结束时刻。时段格式错误、`Weather.Mode=Apple` 时不提醒。

`NextHour.CommuteArea` 默认使用 `Shanghai`，以上海市中心附近为圆心，半径 35 公里。查询台北等范围外的城市时不提醒。可以填 `纬度:经度:半径公里`，例如 `31.23:121.47:10` 表示半径 10 公里，半径限 1 至 100 的整数。填 `All` 会检查所有请求地点，包含已保存的其他城市。判断依据是天气查询坐标，无法确认设备实际所在位置。

只在收到分钟预报时检查当前和未来 30 分钟。没有轮询、定时任务或额外网络请求。没有新请求、系统限制通知或缺乏有效的连续分钟预报时，提醒可能不会出现。强降雨优先，同一响应至多一条。仅根据明确降雨类型和现有强度分级判断，不把雪或预报截止时间当成下雨或停雨。

使用 Surge 本地存储保留最近最多 16 条去重记录，含区域编号、预报起止时间和提醒类型，不写入原始坐标。指定范围内的站点共用去重记录，`All` 按约 0.1 度的网格分别处理。按时间重叠并允许三分钟误差去重，过期记录在后续写入时清理。2026-12-14 核对了 [Surge 请求脚本](https://manual.nssurge.com/scripting/http-request.html) 和 [Surge 脚本 API](https://manual.nssurge.com/scripting/api.html)。

## 验证

安装锁定依赖后运行 `npm run build`、`npm run build:dev`、`npm run build:args` 和 `npm test`。配置生成器会重新生成 BoxJs 文件。构建后检查实际客户端参数、脚本和版本地址，发布前将下载地址固定到对应的 Fork 版本。

2026-12-14 核对了 [Loon 插件参数](https://nsloon.app/docs/Plugin/)、[Script](https://nsloon.app/docs/Script/script_v2/) 和 [Script API](https://nsloon.app/docs/Script/script_api/)。沿用现有构建器的输入框和单选项、对象参数及原脚本声明，不改变最低版本。自动化回放不代表设备上的实时天气服务或 VPN 稳定性。
