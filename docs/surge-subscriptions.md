# WeatherKit 的 Surge 订阅

Surge for Mac 和 iOS 可使用同一条模块地址。在 Surge 中启用其中一个版本即可。

| 版本 | 固定订阅地址 |
| --- | --- |
| 正式版 | [iRingo.WeatherKit.sgmodule](https://github.com/hhhoratioxu/WeatherKit/releases/latest/download/iRingo.WeatherKit.sgmodule) |
| 预览版 | [iRingo.WeatherKit.pre.sgmodule](https://raw.githubusercontent.com/hhhoratioxu/WeatherKit/refs/heads/codex/weatherkit-subscriptions/Surge/script/iRingo.WeatherKit.pre.sgmodule) |

换成固定地址后，往后可在 Surge 中直接更新。手动输入过的模块参数可以沿用，重新导入后请核对保存的值。

## 发布维护

正式版把模块作为最新正式 Release 的 `iRingo.WeatherKit.sgmodule` 附件上传，并保留该附件名称。

预览版通过此分支发布。先公开 GitHub 的预览版，然后在 `codex/weatherkit-subscriptions` 最新提交上运行下列命令，将示例中的 tag 换成刚发布的版本。脚本需要 GitHub CLI、jq、curl、shasum 和 rg。它会核对模块和两个运行脚本的 SHA-256、模块版本及脚本 URL。

```sh
git pull --ff-only origin codex/weatherkit-subscriptions
./scripts/update-surge-prerelease.sh v4.0.1-pre.3
git add Surge/script/iRingo.WeatherKit.pre.sgmodule
git commit -m "Update Surge prerelease subscription"
git push --no-follow-tags origin HEAD:refs/heads/codex/weatherkit-subscriptions
```

更新入口后，从固定地址下载模块，确认 `#!version` 与刚发布的版本一致。模块内部的运行脚本固定到对应 Release。
