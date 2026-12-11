# WeatherKit 的 Surge 订阅

Surge for Mac 和 iOS 可使用同一条模块地址。两个入口目前提供同一份正式版模块，在 Surge 中启用一个即可。

| 版本 | 发布说明 | 固定订阅地址 |
| --- | --- | --- |
| 正式版 | [当前正式版](https://github.com/hhhoratioxu/WeatherKit/releases/latest) | [iRingo.WeatherKit.sgmodule](https://github.com/hhhoratioxu/WeatherKit/releases/latest/download/iRingo.WeatherKit.sgmodule) |
| 旧预览入口 | [当前正式版](https://github.com/hhhoratioxu/WeatherKit/releases/latest) | [iRingo.WeatherKit.pre.sgmodule](https://raw.githubusercontent.com/hhhoratioxu/WeatherKit/refs/heads/codex/weatherkit-subscriptions/Surge/script/iRingo.WeatherKit.pre.sgmodule) |

换成固定地址后，往后可在 Surge 中直接更新。手动输入过的模块参数可以沿用，重新导入后请核对保存的值。

## 发布维护

正式版通过 Fork 的最新正式 Release 分发，模块附件名称为 `iRingo.WeatherKit.sgmodule`。

正式版发布后，将同一份 Surge 模块同步到此分支的旧预览入口。核对两个入口的 `#!version`、模块字节及脚本地址。

## 发布说明

每次发版沿用[上游发布模板](../.github/RELEASE-TEMPLATE.md)的五栏顺序。同步官方原版时，采用该版本的上游发布说明并附上原发布页。Fork 有自己的更新时，按实际改动填写。空栏写 `none`。
