import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity } from 'expo-widgets';

// 灵动岛 / 锁屏 Live Activity
// props: { storeName, current, waiting, ahead, myNumber }
// 缩小状态（compact/minimal）只显示当前叫号；
// 放大状态与锁屏显示门店名、等待桌数、当前叫号、还差几桌。
const QueueActivity = (props, environment) => {
  'widget';
  const red = '#ff453a';
  const dim = environment && environment.isLuminanceReduced ? '#ffffff' : '#aeaeb2';
  const current = props.current || '—';
  const waiting = props.waiting || '—';
  const ahead = props.ahead || '—';
  const storeName = props.storeName || '寿司郎';
  const myNumber = props.myNumber || '';

  return {
    banner: (
      <VStack modifiers={[padding({ all: 14 })]}>
        <HStack>
          <Image systemName="ticket.fill" color={red} />
          <Text modifiers={[font({ weight: 'bold', size: 15 })]}>{storeName}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 12 }), foregroundStyle(dim)]}>我的号码 {myNumber}</Text>
        </HStack>
        <HStack modifiers={[padding({ top: 10 })]}>
          <VStack>
            <Text modifiers={[font({ weight: 'bold', size: 24 }), foregroundStyle(red)]}>{current}</Text>
            <Text modifiers={[font({ size: 11 }), foregroundStyle(dim)]}>当前叫号</Text>
          </VStack>
          <Spacer />
          <VStack>
            <Text modifiers={[font({ weight: 'bold', size: 24 })]}>{waiting}</Text>
            <Text modifiers={[font({ size: 11 }), foregroundStyle(dim)]}>桌在等</Text>
          </VStack>
          <Spacer />
          <VStack>
            <Text modifiers={[font({ weight: 'bold', size: 24 })]}>{ahead}</Text>
            <Text modifiers={[font({ size: 11 }), foregroundStyle(dim)]}>还差几桌</Text>
          </VStack>
        </HStack>
      </VStack>
    ),
    compactLeading: (
      <Text modifiers={[font({ weight: 'bold', size: 14 }), foregroundStyle(red)]}>{current}</Text>
    ),
    compactTrailing: (
      <Text modifiers={[font({ size: 11 }), foregroundStyle(dim)]}>号</Text>
    ),
    minimal: (
      <Text modifiers={[font({ weight: 'bold', size: 13 }), foregroundStyle(red)]}>{current}</Text>
    ),
    expandedLeading: (
      <VStack modifiers={[padding({ leading: 12, top: 8 })]}>
        <Image systemName="ticket.fill" color={red} />
        <Text modifiers={[font({ weight: 'bold', size: 13 })]}>{storeName}</Text>
        <Text modifiers={[font({ size: 11 }), foregroundStyle(dim)]}>我的号码 {myNumber}</Text>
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
        <Text modifiers={[font({ size: 13 })]}>{waiting} 桌在等</Text>
        <Spacer />
        <Text modifiers={[font({ weight: 'bold', size: 13 })]}>还差 {ahead} 桌到你</Text>
      </HStack>
    ),
  };
};

export default createLiveActivity('QueueActivity', QueueActivity);
