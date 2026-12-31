# WeatherKit · Surge PRE

[固定订阅](https://raw.githubusercontent.com/hhhoratioxu/WeatherKit/surge-pre/Surge/iRingo.WeatherKit.sgmodule) · [本次发布](https://github.com/hhhoratioxu/WeatherKit/releases/tag/v4.1.1-surge.pre.3) · [测试和内存对照](VALIDATION.md)

个人 Fork 的 `surge-pre` 分支基于 [iRingo WeatherKit v4.1.1](https://github.com/NSRingo/WeatherKit/releases/tag/v4.1.1)。Surge 独立构建的代码、测试和订阅都在 `Surge/`。共享源码、其他客户端、原版偏好面板和地区规则保持不变。

## 安装与更新

- 使用原固定订阅的用户在 Surge 中更新 WeatherKit 即可。更新后模块版本应为 `4.1.1-surge.pre.3`。
- 首次安装时先记录现有设置，停用其他 WeatherKit 模块，再添加上方固定地址。旧本地模块不会自动切换到这个地址。
- 默认 `Storage=PersistentStore`，同一项设置优先使用偏好面板或 BoxJs，缺少时依次取模块参数和内置值。选择 `Argument` 可让模块参数优先，`database` 只用内置设置。升级不会重写已存值。12 项参数的默认值及说明均保留原版配置。
- 如果希望模块中的美标优先，在模块设置中选择 `Storage=Argument` 并填写 `AirQuality.Calculate.Algorithm=WAQI_InstantCast_US`。默认算法仍为 `EU_EAQI`，是否重算取决于原有指数和产品设置。
- 需要回退时可以停用预览模块，单独启用 [pre.2](https://github.com/hhhoratioxu/WeatherKit/releases/download/v4.1.1-surge.pre.2/iRingo.WeatherKit.sgmodule) 或 [正式版 v4.1.1](https://github.com/hhhoratioxu/WeatherKit/releases/download/v4.1.1/iRingo.WeatherKit.sgmodule)。

## 本版变化

- 仅当 Apple 缺少分钟降水或明确标记暂不可用，且请求和用户设置均启用该项时，才尝试已选来源。保留 Apple 的正常无雨记录和可用空集合。拒绝已结束的时间段、缺失测量、异常概率和无效时间，失败时保留原响应。
- 同一次执行内，实况、污染物及预警可以共用彩云的同一次实况请求。和风的相同当前空气质量调用也共享请求。没有跨城市、跨执行的响应缓存。单项失败时其他有效结果仍可写入。
- 修复中国标准草案的 AQI 零值分类。未知算法或错误的来源设置会提示并保留对应的 Apple 数据。默认空令牌仍走原版内置回退。
- 预报数据按时段匹配。只为保留的分钟数据创建记录，对 WK2、WK3 的各项预报分别预留编码空间。脚本按实际入口保留所需的依赖。

## 在 Surge 中检查结果

默认日志等级为 `WARN`。排查时临时改成 `INFO`，查看发生替换的产品、实际使用的标准与设置来源。偏好面板和 BoxJs 共用存储，无法进一步区分。以下文字来自模拟输入。

```text
WeatherKit · 空气质量 · 美国标准 · 模块参数
WeatherKit · 分钟降水 · 预报已过期或时间无效，沿用 Apple
WeatherKit · 小时预报 · 编码失败，沿用 Apple
WeatherKit · 每日预报 · 已使用彩云天气
```

日志使用固定文案。脚本不会把令牌、坐标、原始地址或响应内容写到这些日志中。

## 构建与回归

使用 Node.js 24 和仓库锁定的依赖。`npm ci` 需要 GitHub Packages 读取权限。下列命令从仓库根目录运行。

```sh
mkdir -p baseline
curl -fLsS https://github.com/NSRingo/WeatherKit/releases/download/v4.1.1/iRingo.WeatherKit.sgmodule -o baseline/iRingo.WeatherKit.sgmodule
for f in request.surge.bundle.js response.surge.bundle.js
do
  curl -fLsS "https://github.com/hhhoratioxu/WeatherKit/releases/download/v4.1.1-surge.pre.2/$f" -o "baseline/$f"
done
node Surge/build.mjs baseline/iRingo.WeatherKit.sgmodule
node --test Surge/tests/*.test.mjs
node Surge/tests/check-mac.mjs
node Surge/tests/allocations.mjs baseline/response.surge.bundle.js
node Surge/tests/manifest.mjs baseline
cmp Surge/iRingo.WeatherKit.sgmodule dist/surge/iRingo.WeatherKit.sgmodule
```

构建校验原版模块和 WeatherKit 编码依赖的 SHA-256，并核对参数、说明及源码适配位置。升级相关依赖时须复核动态调用、根表和结构体方法。生成的回放清单放在 `dist/surge-replays/`，其中 `base` 对应 pre.2，`pre` 对应本版。测试使用模拟响应，不需要真实令牌。

固定订阅指向同一预发布标签下的两个脚本。发布时先核验三份附件，再推进固定地址所在的分支。
