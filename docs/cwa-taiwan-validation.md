# 台湾乡镇天气验证记录

2026-12-14。本地候选从 `v4.0.3-pre.6`（`eb9e95a2be726038da2c08248d65b3b8143414cd`）开始，测试时包含本次尚未提交的源文件。下方摘要对应实际测试的编译包。重新构建会加入新的生成时间。没有把用户请求、凭据、原始地点记录或响应正文放入仓库。

## 来源与边界

- [中央气象署乡镇预报](https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=6300700) 使用[网页脚本](https://www.cwa.gov.tw/V8/assets/js/Town.v5.js)加载实况、短期预报和一周预报。使用公开的县市表格，未使用需授权的开放资料 API。网页数据格式及可用性可能变化。只解析当前乡镇的资料和时间标记，不执行下载的代码。
- [实况示例](https://www.cwa.gov.tw/Data/js/GT/TableData_GT_T_63.js)、[短期预报示例](https://www.cwa.gov.tw/Data/js/3hr/ChartData_3hr_T_63.js)、[一周预报示例](https://www.cwa.gov.tw/Data/js/week/ChartData_Week_T_63.js) 均为动态页面。当天抽查台北市、高雄市、花莲县、金门县，12 次 HTTP 200，三个产品各解析到 69 条乡镇记录。没有逐乡镇核验全国天气准确性。
- 使用气象署 [Info_Town.js](https://www.cwa.gov.tw/Data/js/info/Info_Town.js) 中的 368 个乡镇市区编号，按县市及乡镇名称匹配 [taiwan-atlas 2021.9.20](https://github.com/dkaoster/taiwan-atlas) 的 `towns-10t.json`。资料原始来源见[政府资料开放平台](https://data.gov.tw/dataset/7441)。简化边界可能偏离实际行政区。重建时把两个输入放在同一目录，运行 `python3 scripts/build-cwa-towns.py 输入目录`。输入文件有 SHA-256 校验，来源更新后需重新核对匹配关系。
- 实况按当地时间接受过去 90 分钟内的数据。短期与一周表格的发布时间分别限制在 4 小时和 12 小时内。允许设备时钟落后 5 分钟。单一表格上限为 256 KiB，单个数据记录上限为 16 KiB。时间、来源、结构或数值不适用时相应位置沿用 Apple。时间窗口是本项目的策略。
- 对识别为台湾但参数冲突或有签名的请求，旧实现可能进入其他地区的替换逻辑。本次保留 Apple 响应。仅提供局部参数、只读请求或响应变量的测试可复现旧版参数读取或结果丢失。尚未确认 iPhone 使用的具体包装形式，不能据此断定现场根因。

## 验证范围

| 环境 | 检查 | 结果 |
| --- | --- | --- |
| Node.js 24.24.0 | `npm run build`、`npm run build:dev`、`npm run build:args`、`npm run build:dev-args`、`npm test` | 天气候选 288 项通过，含 JSON、WK2、WK3、设置和失败回退 |
| Mac Surge WebView | `surge-cli script evaluate` 执行完整脚本，模拟 Apple 请求，真实联网访问台北市的气象署三份公开表格 | 三次 HTTP 200。信义区样本实况 18°C、湿度 87%，合入 41 个时点和 7 个日预报。单次耗时 821、1477、2445 毫秒，未做平均延迟推断 |
| Mac Surge 与 Xcode | 同一批固定样本，旧版 66 组，候选 97 组。模拟器使用 iOS 27.3 WKWebView | 脚本摘要、正文摘要、状态、响应头、请求、通知、写入次数及完成次数一致。XCTest 3 项通过 |
| Node VM | 编译包读取一份本地 Apple WK3 台北响应和对应的气象署公开表格 | 解码无错误。实况 18.4°C 变为 19°C，41 个短期预报时点与 7 天高低温有变化。其余产品保持一致。模拟全部断网时保留 Apple 正文与 ETag |
| Surge 配置和 Loon 模拟 | `surge-cli --check` 检查展开参数的本地配置，Loon VM 回放 | Local、CWA、Off 均通过。Loon 新旧版各 66 组输出和请求保持一致，无额外通知或写入 |

Xcode 模拟器只验证 WKWebView 脚本。尚未在 iPhone 的 Surge 隧道中验收这个版本，未验证天气 App 最终显示的来源和已保存城市标题。地点服务不在本天气模块范围内。测试期间未修改已安装模块、系统地名数据库、网络配置或订阅。

## 脚本 SHA-256

```text
95c6855a5cd17c18201a809dcb3923570afebdda3c9c05cdb0b32b9bd46f93e8  request.bundle.js
122e113ff495da0256de6b5f2d78fcc18835e91c960439ef1cf5ae7102a32a72  response.bundle.js
```
