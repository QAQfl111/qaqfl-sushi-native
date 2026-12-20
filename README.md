# 郎排队（原生版）

非官方寿司郎排队查询 App，Expo (React Native) 开发，不上 App Store，
通过 GitHub Actions 云端 Mac 编译未签名 IPA，再用免费 Apple ID + SideStore 侧载到自己手机。

## 功能

- 地区选择（默认长沙）+ 门店搜索
- 门店详情：等待桌数、当前叫号、预计等待、每分钟叫号
- 收藏门店（保存在设备上）
- 我的号码：算前面还有多少桌
- 每 3 分钟自动刷新（与数据源更新频率一致）
- 排队阈值提醒：降到设定桌数时发本地通知（App 需在后台运行）
- 深色模式跟随系统

## 数据源

数据来自第三方公开查询站「寿司郎取号小助手」(sushiro.chinatsu1124.com) 的公开接口，
约每 3 分钟更新，App 内已标注非官方。该数据源仅限中国大陆网络访问，
App 由手机直连，失败时走 https://sushi.qaqfl.xyz 的缓存代理兜底。
不使用寿司郎官方小程序的任何凭证。

## 编译与安装

1. 推送到 main 分支（或手动触发 workflow），GitHub Actions 在 macOS runner 上
   用 `CODE_SIGNING_ALLOWED=NO` 编译并打包未签名 IPA，产物在 Actions 运行页的
   Artifacts 里（LangPaiDui-unsigned-ipa）。
2. 下载 IPA 后导入手机上的 SideStore，用免费 Apple ID 签名安装。
3. 免费签名 7 天有效，SideStore 会在手机上自动续签（保持联网、别删 SideStore）。
