#  iRingo: 🌤 WeatherKit

本分支基于 WeatherKit v4.0.3-pre.2，保留 WK2、WK3 FlatBuffer 和 WK3 JSON 处理路径。设置只对天气请求中已请求且用户启用的数据集生效。脚本不改变请求的 Accept。

## 天气数据源

保留现有参数即可沿用原设置。使用 Surge 模块参数时选 `Storage=Argument`。使用 BoxJs 时按原来的存储优先级读取。实况、小时和每日预报仍受 `Weather.Replace` 限制，默认只在 CN 替换。

| 参数 | 默认值 | 用途 |
| --- | --- | --- |
| `Weather.Mode` | `Replace` | 按原设置替换。可改为 `AppleFirst` 或 `Apple` |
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

## 通勤降雨提醒（独立实验版，只支持 Surge）

默认关闭。使用 Surge 模块参数时选 `Storage=Argument`，启用 `forecastNextHour` 并将 `NextHour.Commute` 改为 `All`（降雨开始、结束和强降雨）或 `Heavy`（仅强降雨）。`NextHour.CommuteHours` 留空表示全天，例 `07:00-09:00|17:00-19:00` 为每天本地早晚时段，可跨午夜，含起始时刻、不含结束时刻。时段格式错误、`Weather.Mode=Apple` 时不提醒。

只在收到分钟预报时检查当前和未来 30 分钟。包括已保存城市的天气请求，不能判定哪个城市是你所在的位置。没有轮询、定时任务或额外网络请求。没有新请求、系统限制通知或缺乏有效的连续分钟预报时，提醒可能不会出现。强降雨优先，同一响应至多一条。仅根据明确降雨类型和现有强度分级判断，不把雪或预报截止时间当成下雨或停雨。

使用 Surge 本地存储保留最近最多 16 条去重记录，含约 0.1 度网格的编号、预报起止时间和提醒类型，不写入原始坐标。按时间重叠并允许三分钟误差去重，过期记录在后续写入时清理。2026-12-14 核对了 [Surge 脚本 API](https://manual.nssurge.com/scripting/api.html)。

## 验证

安装锁定依赖后运行 `npm run build`、`npm run build:dev`、`npm run build:args` 和 `npm test`。配置生成器会重新生成 BoxJs 文件。构建后检查实际客户端参数、脚本和版本地址，发布前将下载地址固定到对应的 Fork 版本。

2026-12-14 核对了 [Loon 插件参数](https://nsloon.app/docs/Plugin/)、[Script](https://nsloon.app/docs/Script/script_v2/) 和 [Script API](https://nsloon.app/docs/Script/script_api/)。沿用现有构建器的输入框和单选项、对象参数及原脚本声明，不改变最低版本。自动化回放不代表设备上的实时天气服务或 VPN 稳定性。
