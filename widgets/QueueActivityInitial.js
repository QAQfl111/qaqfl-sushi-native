// 仅供 expo-widgets 的 layout registry 打包使用（app.json 里
// widgets[].ios.initialLayout 指向本文件）：把灵动岛布局函数
// 嵌入 extension 的 ExpoWidgetsLayoutRegistry.json，这样即使
// App Group 共享在免费侧载签名下不通，extension 也能拿到布局。
// App 本身不要 import 本文件。
import { createWidget } from 'expo-widgets';
import { queueLayout } from './QueueActivity';

export default createWidget('QueueActivity', queueLayout);
