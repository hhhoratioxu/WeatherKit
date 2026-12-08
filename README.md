#  iRingo: 🌤 WeatherKit

本 Fork 的 `main` 以 NSRingo 的原版 `v4.0.0-beta4`（`aab9c78`）为基准。沿用 WK3 原生 FlatBuffer 和被动 JSON 处理，并减少响应脚本不需要的 JSON 序列化。[上游 beta4](https://github.com/NSRingo/WeatherKit/releases/tag/v4.0.0-beta4)

Surge 可使用 `v4.0.0-beta4-fork.2`，修复了 WK3 JSON 在二进制模式下无法读取正文的问题。这版保留已有的内存优化。[Surge 测试版及验收记录](https://github.com/hhhoratioxu/WeatherKit/releases/tag/v4.0.0-beta4-fork.2)

`v4.0.0-beta4-fork.1` 包含 Loon、Surge、Quantumult X、Stash 和 Egern 的导入文件与量测数据。[此前测试版](https://github.com/hhhoratioxu/WeatherKit/releases/tag/v4.0.0-beta4-fork.1)

| 客户端 | 原订阅地址 |
| --- | --- |
| Loon | [iRingo.WeatherKit.lpx](https://raw.githubusercontent.com/hhhoratioxu/WeatherKit/main/Loon/script/iRingo.WeatherKit.lpx) |
| Surge | [iRingo.WeatherKit.sgmodule](https://raw.githubusercontent.com/hhhoratioxu/WeatherKit/main/Surge/script/iRingo.WeatherKit.sgmodule) |

以上两个 `main` 入口随 Fork 更新。需要固定旧版时可使用 [v3.3.8 发布附件](https://github.com/hhhoratioxu/WeatherKit/releases/tag/v3.3.8)。
