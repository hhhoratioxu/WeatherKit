# WeatherKit 的 Surge 订阅

Surge for Mac 和 iOS 共用以下訂閱入口。在 Surge 中選擇正式版或預覽版即可。

| 版本 | 发布说明 | 固定订阅地址 |
| --- | --- | --- |
| 正式版 | [当前正式版](https://github.com/hhhoratioxu/WeatherKit/releases/latest) | [iRingo.WeatherKit.sgmodule](https://github.com/hhhoratioxu/WeatherKit/releases/latest/download/iRingo.WeatherKit.sgmodule) |
| 預覽版 | [目前預覽版](https://github.com/hhhoratioxu/WeatherKit/releases/tag/v4.0.3-pre.8) | [iRingo.WeatherKit.pre.sgmodule](https://raw.githubusercontent.com/hhhoratioxu/WeatherKit/refs/heads/codex/weatherkit-subscriptions/Surge/script/iRingo.WeatherKit.pre.sgmodule) |

换成固定地址后，往后可在 Surge 中直接更新。手动输入过的模块参数可以沿用，重新导入后请核对保存的值。

**PRE 解密範圍**　從 v4.0.3-pre.8 起，模組會額外解密地圖共用的 `dispatcher.is.autonavi.com`。若不希望解密此網域，請勿啟用此版 PRE。關閉文字修正不會移除解密網域。

台北天氣頁尾只將英文地址中的 `Taiwan China` 縮短為 `Taiwan`，保留原城市拼寫。修正需使用 `Storage=Argument`、`Weather.Taiwan=Local` 或 `CWA`，並選擇 `Weather.Mode=Replace` 或 `AppleFirst`。已儲存的地址可能仍顯示舊文字。

## 发布维护

正式版通过 Fork 的最新正式 Release 分发，模块附件名称为 `iRingo.WeatherKit.sgmodule`。

預覽版發布後，使用 `scripts/update-surge-prerelease.sh` 將驗證過的 Surge 模組同步到此分支。核對兩個入口各自的 `#!version`、模組位元組及腳本地址。

## 发布说明

每次发版沿用[上游发布模板](../.github/RELEASE-TEMPLATE.md)的五栏顺序。同步官方原版时，采用该版本的上游发布说明并附上原发布页。Fork 有自己的更新时，按实际改动填写。空栏写 `none`。
