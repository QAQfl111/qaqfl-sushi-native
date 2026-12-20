// expo-widgets 的 Live Activity 布局默认由主 App 写进 App Group 的
// UserDefaults，extension 再读出来渲染。免费侧载（AltStore 个人团队签名）
// 下 App Group 可能被改写/不通，extension 读不到布局，灵动岛就是空白长条。
// 本插件在 prebuild 时给 expo-widgets 的原生代码打补丁：
// getLiveActivityNodes 优先用嵌入 extension 的布局注册表
// （ExpoWidgetsLayoutRegistry.json，由 initialLayout 生成），
// 读不到再回退到 App Group。数据 props 走 ActivityKit ContentState，不受影响。
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const ORIGINAL =
  'let layout = WidgetsStorage.getString(forKey: "__expo_widgets_live_activity_\\(name)_layout") ?? ""';
const PATCHED =
  'let layout = WidgetsLayoutRegistry.layout(for: name) ?? WidgetsStorage.getString(forKey: "__expo_widgets_live_activity_\\(name)_layout") ?? ""';

function withLiveActivityEmbeddedLayout(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const utilsPath = path.join(
        projectRoot,
        'node_modules/expo-widgets/ios/Widgets/Utils.swift'
      );
      if (!fs.existsSync(utilsPath)) {
        console.warn('[withLiveActivityEmbeddedLayout] Utils.swift not found, skip');
        return cfg;
      }
      const source = fs.readFileSync(utilsPath, 'utf8');
      if (source.includes(PATCHED)) {
        return cfg;
      }
      if (!source.includes(ORIGINAL)) {
        console.warn(
          '[withLiveActivityEmbeddedLayout] pattern not found in Utils.swift, skip patch'
        );
        return cfg;
      }
      fs.writeFileSync(utilsPath, source.replace(ORIGINAL, PATCHED));
      console.log('[withLiveActivityEmbeddedLayout] patched expo-widgets Utils.swift');
      return cfg;
    },
  ]);
}

module.exports = withLiveActivityEmbeddedLayout;
