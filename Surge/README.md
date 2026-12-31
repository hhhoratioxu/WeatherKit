# WeatherKit · Surge PRE

[固定订阅](https://raw.githubusercontent.com/hhhoratioxu/WeatherKit/surge-pre/Surge/iRingo.WeatherKit.sgmodule) · [本次发布](https://github.com/hhhoratioxu/WeatherKit/releases/tag/v4.1.1-surge.pre.2) · [回放与内存测量](VALIDATION.md)

本预览版基于 [iRingo WeatherKit v4.1.1](https://github.com/NSRingo/WeatherKit/releases/tag/v4.1.1)。独立分支 `surge-pre` 只在 `Surge/` 增加代码、测试和订阅。原版的共享代码、数据源、地区规则、预警匹配、偏好面板和其他客户端构建保持不变。

## 使用

1. 在 Surge 的模块管理中添加上方固定地址。旧版的本地模块不会自动改用这个地址。先记录自己的设置，再停用旧 WeatherKit，避免两份模块同时处理同一响应。
2. 默认 `Storage=PersistentStore`，优先读取偏好面板或 BoxJs 已保存的设置。缺少的项目再读取模块参数及内置默认值。需要模块参数优先时选 `Argument`，只用内置设置时选 `database`。十二项默认值和参数说明均与原版 v4.1.1 一致，空气质量算法默认仍为 `EU_EAQI`。
3. 例如在支持更换指数的响应中使用美标，填入 `AirQuality.Calculate.Algorithm=WAQI_InstantCast_US`。保留原版对地区、数据集和可替换指数的限制。默认日志等级为 `WARN`，临时选择 `INFO` 可看单项结果。
4. 以后在 Surge 内更新本模块即可。需要退出预览时停用它，再单独启用[原版正式模块](https://github.com/hhhoratioxu/WeatherKit/releases/download/v4.1.1/iRingo.WeatherKit.sgmodule)。

从 pre.1 升级时，直接更新原固定订阅。若更新后仍显示已保存的 `Argument`，希望跟随原版时可手动选回 `PersistentStore`。本次更新不会主动重写已保存的设置。

## 维护

沿用仓库锁定的依赖和 Node.js 24。执行 `npm ci` 需要已配置 GitHub Packages 的读取权限。以下命令从仓库根目录运行，`baseline` 存放原版发布的三个文件。

```sh
mkdir -p baseline
for f in request.bundle.js response.bundle.js iRingo.WeatherKit.sgmodule
do
  curl -fLsS "https://github.com/NSRingo/WeatherKit/releases/download/v4.1.1/$f" -o "baseline/$f"
done
node Surge/build.mjs baseline/iRingo.WeatherKit.sgmodule
node --test Surge/tests/*.test.mjs
node Surge/tests/check-mac.mjs
node Surge/tests/allocations.mjs baseline/response.bundle.js
node Surge/tests/manifest.mjs baseline
cmp Surge/iRingo.WeatherKit.sgmodule dist/surge/iRingo.WeatherKit.sgmodule
```

构建只写入 `dist/surge`。构建时校验原版模块的 SHA-256、参数和说明。脚本复用原版数据源、产品处理函数和设置合并顺序。Rollup 仅对 Surge 构建提取这些函数、读取 WebView 解析后的参数、提前分配 FlatBuffer 根表空间并移除会拼接敏感内容的日志调用。新日志只输出预先定义的文字。重设基线时需复核模块 SHA-256、导出函数及依赖中的构建匹配位置。

固定订阅文件引用同一标签下的 `request.surge.bundle.js` 和 `response.surge.bundle.js`。每次发布先测试新产物，上传三份文件并校验，再更新固定地址，避免订阅提前指向不存在的脚本。
