import { HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity } from 'expo-widgets';

// 灵动岛 / 锁屏 Live Activity
// props: { storeName, current, waiting, ahead, myNumber }
// 缩小状态（compact/minimal）只显示当前叫号；
// 放大状态与锁屏显示门店名、等待桌数、当前叫号、还差几桌。
// 注意：所有文字都显式给颜色（灵动岛黑底），Text 只放单个字符串，
// 避免黑底黑字或多子节点渲染异常导致整块空白。
export const queueLayout = (props, environment) => {
  'widget';
  const p = props || {};
  const red = '#ff453a';
  const white = '#ffffff';
  const dim = '#aeaeb2';
  const current = p.current ? String(p.current) : '—';
  const waiting = p.waiting ? String(p.waiting) : '—';
  const ahead = p.ahead ? String(p.ahead) : '—';
  const storeName = p.storeName ? String(p.storeName) : '寿司郎';
  const myNumber = p.myNumber ? String(p.myNumber) : '—';

  const banner = (
    <VStack modifiers={[padding({ all: 14 })]}>
      <HStack>
        <Text modifiers={[font({ weight: 'bold', size: 15 }), foregroundStyle(white)]}>{storeName}</Text>
        <Spacer />
        <Text modifiers={[font({ size: 12 }), foregroundStyle(dim)]}>{'我的号码 ' + myNumber}</Text>
      </HStack>
      <HStack modifiers={[padding({ top: 10 })]}>
        <VStack>
          <Text modifiers={[font({ weight: 'bold', size: 24 }), foregroundStyle(red)]}>{current}</Text>
          <Text modifiers={[font({ size: 11 }), foregroundStyle(dim)]}>当前叫号</Text>
        </VStack>
        <Spacer />
        <VStack>
          <Text modifiers={[font({ weight: 'bold', size: 24 }), foregroundStyle(white)]}>{waiting}</Text>
          <Text modifiers={[font({ size: 11 }), foregroundStyle(dim)]}>已签到等待</Text>
        </VStack>
        <Spacer />
        <VStack>
          <Text modifiers={[font({ weight: 'bold', size: 24 }), foregroundStyle(white)]}>{ahead}</Text>
          <Text modifiers={[font({ size: 11 }), foregroundStyle(dim)]}>号码差约</Text>
        </VStack>
      </HStack>
    </VStack>
  );

  // 作为桌面小组件被渲染时（有 widgetFamily）直接返回 banner 布局；
  // 作为 Live Activity 时返回各区域布局对象。
  if (environment && environment.widgetFamily) {
    return banner;
  }

  return {
    banner: banner,
    compactLeading: (
      <Text modifiers={[font({ weight: 'bold', size: 14 }), foregroundStyle(red)]}>{current}</Text>
    ),
    compactTrailing: (
      <Text modifiers={[font({ size: 11 }), foregroundStyle(white)]}>号</Text>
    ),
    minimal: (
      <Text modifiers={[font({ weight: 'bold', size: 13 }), foregroundStyle(red)]}>{current}</Text>
    ),
    expandedLeading: (
      <VStack modifiers={[padding({ leading: 12, top: 8 })]}>
        <Text modifiers={[font({ weight: 'bold', size: 13 }), foregroundStyle(white)]}>{storeName}</Text>
        <Text modifiers={[font({ size: 11 }), foregroundStyle(dim)]}>{'我的号码 ' + myNumber}</Text>
      </VStack>
    ),
    expandedTrailing: (
      <VStack modifiers={[padding({ trailing: 12, top: 8 })]}>
        <Text modifiers={[font({ weight: 'bold', size: 26 }), foregroundStyle(red)]}>{current}</Text>
        <Text modifiers={[font({ size: 11 }), foregroundStyle(dim)]}>当前叫号</Text>
      </VStack>
    ),
    expandedBottom: (
      <HStack modifiers={[padding({ horizontal: 14, bottom: 10, top: 6 })]}>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(white)]}>{'已签到等待 ' + waiting + ' 桌'}</Text>
        <Spacer />
        <Text modifiers={[font({ weight: 'bold', size: 13 }), foregroundStyle(white)]}>{'号码差约 ' + ahead}</Text>
      </HStack>
    ),
  };
};

export default createLiveActivity('QueueActivity', queueLayout);
