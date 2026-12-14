# 台北地点显示实验

本目录只供本地测试，独立于 WeatherKit 的构建和订阅。不会主动访问网络，也未在模块中增加 HTTPS 解密域名。两个脚本规则使用相同的本地 `TaiwanPlaces.js`，只处理精确匹配的 dispatcher 路径。不要为这项实验扩展解密范围。

## 已验证的部分

2026-12-14 从一条 3211 字节的 Mac 台北城市地点记录验证了字段结构。离线回放时使用模拟天气请求与该记录配对，英文标题变为 Taipei，地区和时区字段变为 TW 和 Asia/Taipei。坐标、标识字段与未选中的数据保留。只在临时副本中读取对应地点记录，未向系统数据库回写结果。仓库测试使用合成记录。

- `node --test tests/taiwanPlaces.test.mjs` 检查中英文标题、包装层长度、未知字段、非天气调用、异常内容、城市条件和请求配对。
- Mac Surge WebView 中用模拟的天气和地图请求配对，天气样本符合预期，地图样本未改动。模块展开后的本地配置通过 `surge-cli --check`。
- 参考 Surge [请求脚本](https://manual.nssurge.com/scripting/http-request.html)和[响应脚本](https://manual.nssurge.com/scripting/http-response.html)文档。配对仅保留至多 8 个临时请求 ID 与时间戳，超过 30 秒的配对失效，后续读写时清理。不保存原始正文、坐标、搜索词或凭据。

## 还没验证的部分

尚未取得带有真实天气调用标识的 iPhone 地点请求及其线路响应。系统可能直接使用已保存的城市、其他域名、其他封装或加密内容。只有请求体内能识别天气应用标识，且响应中有符合实测结构的台北城市记录、坐标和地区标志，才尝试替换特定字段。已保存的城市不会被主动刷新。

如果后续获准做真机测试，只需确认天气请求能否配对、响应能否识别，以及搜索结果和城市标题是否更新。没有证据前保持实验文件独立，避免影响共享地点服务。

## 天气详情页底部的地址

2026-12-14，在 macOS 27.3 上用 [MKLocalSearch](https://developer.apple.com/documentation/mapkit/mklocalsearch) 查询公开城市名「台北市」，使用 `resultTypes = [.address]`。新请求直接返回的地点名称为 `Taibei`。对同一个结果读取 [MKAddressRepresentations](https://developer.apple.com/documentation/mapkit/mkaddressrepresentations)，得到以下两组文本。

| 本机地点查询结果 | 返回值 |
| --- | --- |
| `cityWithContext(.short)` 和 `fullAddress(includingRegion: false, singleLine: true)` | Taibei, Taiwan |
| `cityWithContext(.full)` 和 `fullAddress(includingRegion: true, singleLine: true)` | Taibei, Taiwan China |

换用「臺北市」仍得到相同的完整地址。本机观察到的台北 WeatherKit v3 响应没有 `locationInfo`。检查了全部 15 个已知根产品，未找到这段英文。在独立地点记录的三处格式化地址字段里找到了它。这个结果支持地名来自系统地点数据的判断，仍不能据此认定 iPhone 页脚具体调用了哪个接口。

离线用模拟的天气应用请求与所观察的城市记录配对，`Taiwan China` 从 3 处变成 0 处。新增合成回归样本覆盖下列地址路径。Node.js 和 Mac Surge WebView 逐字节核对了三处替换、模拟的来源字段、未知字段和地图请求原样保留。

- `4.8.5.1.3.11`
- `4.8.31.1.101.2.11`
- `4.8.31.1.101.100.9`

天气订阅只处理 `weatherkit.apple.com`。地点实验没有自动添加共享地图域名，现有天气订阅不会运行此脚本。系统地点服务可能使用已保存的记录或与本样本不同的协议封装。
