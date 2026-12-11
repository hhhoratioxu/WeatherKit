# WeatherKit 的 Surge 订阅

Surge for Mac 和 iOS 可使用同一条模块地址。在 Surge 中启用其中一个版本即可。

| 版本 | 发布说明 | 固定订阅地址 |
| --- | --- | --- |
| 正式版 | [当前正式版](https://github.com/hhhoratioxu/WeatherKit/releases/latest) | [iRingo.WeatherKit.sgmodule](https://github.com/hhhoratioxu/WeatherKit/releases/latest/download/iRingo.WeatherKit.sgmodule) |
| 预览版 | [上游 v4.0.0-beta5](https://github.com/NSRingo/WeatherKit/releases/tag/v4.0.0-beta5) | [iRingo.WeatherKit.pre.sgmodule](https://raw.githubusercontent.com/hhhoratioxu/WeatherKit/refs/heads/codex/weatherkit-subscriptions/Surge/script/iRingo.WeatherKit.pre.sgmodule) |

换成固定地址后，往后可在 Surge 中直接更新。手动输入过的模块参数可以沿用，重新导入后请核对保存的值。

## 发布维护

正式版同步上游对应 Release 的官方附件，保留 `iRingo.WeatherKit.sgmodule` 附件名称。

预览版将上游的 Surge 模块同步到此分支的固定入口。同步后核对 `#!version`、模块字节及脚本地址，并更新订阅表里的预览版发布说明链接。

## 发布说明

每次发版沿用[上游发布模板](../.github/RELEASE-TEMPLATE.md)的五栏顺序。同步官方原版时，采用该版本的上游发布说明并附上原发布页。Fork 有自己的更新时，按实际改动填写。空栏写 `none`。
