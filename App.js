import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as Location from 'expo-location';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import QueueActivity from './widgets/QueueActivity';

// 非官方工具：数据来自第三方公开查询站「寿司郎取号小助手」
// (sushiro.chinatsu1124.com)，约每 3 分钟更新，仅限中国大陆网络访问，
// 所以由手机直连；直连失败时走 sushi.qaqfl.xyz 的缓存代理兜底。
// 不使用寿司郎官方小程序的任何凭证。
const DIRECT = 'https://sushiro.chinatsu1124.com';
const PROXY = 'https://sushi.qaqfl.xyz';
const RED = '#c8102e';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function palette(dark) {
  return dark
    ? { bg: '#000', card: '#1c1c1e', text: '#fff', muted: 'rgba(235,235,245,.66)', border: 'rgba(84,84,88,.5)', fill: 'rgba(120,120,128,.28)' }
    : { bg: '#f2f2f7', card: '#fff', text: '#1c1c1e', muted: 'rgba(60,60,67,.72)', border: 'rgba(60,60,67,.16)', fill: 'rgba(120,120,128,.14)' };
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    },
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) { /* 非 JSON */ }
  if (!res.ok) {
    const detail = data && ((data.error && data.error.message) || data.message || data.msg);
    throw new Error('请求失败（' + res.status + (detail ? '：' + detail : '') + '）');
  }
  if (!data) throw new Error('数据源返回了无法识别的内容');
  return data;
}

async function api(path) {
  try {
    return await fetchJson(DIRECT + path);
  } catch (directError) {
    try {
      return await fetchJson(PROXY + path);
    } catch (proxyError) {
      throw new Error(directError.message + '；代理也失败（' + proxyError.message + '）');
    }
  }
}

function findValue(obj, keys) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  }
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const found = findValue(v, keys);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function normalizeStore(s, region) {
  const lat = Number(s.latitude ?? s.lat ?? s.store_latitude);
  const lng = Number(s.longitude ?? s.lng ?? s.lon ?? s.store_longitude);
  return {
    id: s.id ?? s.store_id ?? s.storeId,
    name: s.name ?? s.store_name ?? s.storeName ?? '未命名门店',
    region: s.region ?? region ?? '',
    address: s.address ?? s.store_address ?? '',
    latitude: Number.isFinite(lat) && lat !== 0 ? lat : undefined,
    longitude: Number.isFinite(lng) && lng !== 0 ? lng : undefined,
  };
}

function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
function fmtDistance(km) {
  if (km === undefined || km === null || !Number.isFinite(km)) return '';
  return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`;
}
// 数据源不带门店坐标时，用 iOS 系统地理编码把门店地址转成坐标（结果缓存）。
async function storeCoords(store, cache) {
  if (store.latitude && store.longitude) return { latitude: store.latitude, longitude: store.longitude };
  const key = String(store.id);
  if (cache[key]) return cache[key];
  const queries = [
    store.address ? `${store.region} ${store.address}` : '',
    `${store.region} 寿司郎 ${store.name}`,
  ].filter(Boolean);
  for (const q of queries) {
    try {
      const r = await Location.geocodeAsync(q);
      if (r && r[0]) {
        const coords = { latitude: r[0].latitude, longitude: r[0].longitude };
        cache[key] = coords;
        return coords;
      }
    } catch (e) { /* 试下一个查询 */ }
  }
  return null;
}

function level(wait) {
  if (wait === undefined || wait === null || Number.isNaN(Number(wait))) return ['点开查看', '#8e8e93'];
  const n = Number(wait);
  if (n <= 10) return ['基本不用等', '#248a3d'];
  if (n <= 40) return ['需要等一会儿', '#b25e09'];
  return ['排队较长', RED];
}

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function fetchDetail(store) {
  const date = today();
  const id = encodeURIComponent(store.id);
  const variants = [
    `/api/data?store_id=${id}&start_date=${date}&end_date=${date}`,
    `/api/data?store_id=${id}&date=${date}`,
    `/api/data?store_id=${id}`,
  ];
  let data = null;
  let lastError = null;
  for (const path of variants) {
    try {
      const candidate = await fetchJson(DIRECT + path);
      const hasQueue = findValue(candidate, ['current_queue_count', 'queue_count', 'waiting_groups', 'wait_count', 'current_number', 'current_call']) !== undefined;
      if (hasQueue) { data = candidate; break; }
      data = data || candidate;
    } catch (e) { lastError = e; }
  }
  if (!data) {
    try { data = await fetchJson(PROXY + variants[0]); }
    catch (e) { throw lastError || e; }
  }
  return {
    store,
    wait: findValue(data, ['current_queue_count', 'queue_count', 'waiting_groups', 'wait_count', 'wait']),
    minutes: findValue(data, ['current_wait_time', 'wait_time', 'estimated_wait_time', 'estimated_minutes']),
    current: findValue(data, ['current_number', 'current_call', 'called_number', 'current_queue_number', 'now_calling']),
    speed: findValue(data, ['avg_calls_per_minute', 'calls_per_minute', 'call_speed']),
    time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
  };
}

async function loadJson(key, fallback) {
  try {
    const v = await AsyncStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) { return fallback; }
}
function saveJson(key, value) {
  AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
}

export default function App() {
  const dark = useColorScheme() === 'dark';
  const c = palette(dark);
  const [tab, setTab] = useState('queue');
  const [regions, setRegions] = useState([]);
  const [region, setRegion] = useState('长沙');
  const [stores, setStores] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('正在连接排队数据…');
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [favorites, setFavorites] = useState([]);
  const [known, setKnown] = useState({});
  const [reminders, setReminders] = useState({});
  const [thresholdInput, setThresholdInput] = useState('10');
  const [myNumber, setMyNumber] = useState('');
  const [currentNumber, setCurrentNumber] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [regionPicker, setRegionPicker] = useState(false);
  const [userLoc, setUserLoc] = useState(null);
  const [distances, setDistances] = useState({});
  const [nearestId, setNearestId] = useState(null);
  const [locating, setLocating] = useState(false);
  const [activityOn, setActivityOn] = useState(false);
  const activityRef = useRef(null);
  const queueSessionRef = useRef(null); // { store, myNumber }
  const lastDetailAt = useRef(0);
  const stateRef = useRef({});
  stateRef.current = { selected, reminders, favorites };

  const isFav = useCallback(
    (id) => favorites.some((s) => String(s.id) === String(id)),
    [favorites]
  );

  const activityProps = useCallback((store, myNum, current, wait) => {
    const mineN = Number(myNum); const curN = Number(current);
    return {
      storeName: store.name,
      current: current !== undefined && current !== null ? String(current) : '—',
      waiting: wait !== undefined && wait !== null ? String(wait) : '—',
      ahead: mineN && curN ? String(Math.max(0, mineN - curN)) : '—',
      myNumber: String(myNum),
    };
  }, []);

  const endActivity = useCallback(async (finalProps) => {
    try {
      const instances = activityRef.current ? [activityRef.current] : QueueActivity.getInstances();
      for (const inst of instances) {
        await inst.end(finalProps ? 'default' : 'immediate', finalProps);
      }
    } catch (e) { /* 已结束等情况忽略 */ }
    activityRef.current = null;
    queueSessionRef.current = null;
    setActivityOn(false);
    AsyncStorage.removeItem('sushi-queue-session').catch(() => {});
  }, []);

  const startActivity = useCallback(async () => {
    const store = stateRef.current.selected;
    if (!store) { Alert.alert('先选门店', '先在排队页点开你取号的门店，再来填号码。'); return; }
    if (!Number(myNumber)) { Alert.alert('填一下号码', '输入你取到的号码，就能上灵动岛。'); return; }
    const session = { store, myNumber };
    queueSessionRef.current = session;
    saveJson('sushi-queue-session', session);
    const props = activityProps(store, myNumber, currentNumber || (detail && detail.current), detail && detail.wait);
    try {
      const existing = QueueActivity.getInstances();
      if (existing.length) {
        activityRef.current = existing[0];
        await existing[0].update(props);
      } else {
        activityRef.current = QueueActivity.start(props);
      }
      setActivityOn(true);
      loadDetail(store);
    } catch (e) {
      Alert.alert('灵动岛启动失败', '请确认系统设置里允许「Sushi」的实时活动（设置 → Sushi → 实时活动）。' + e.message);
    }
  }, [myNumber, currentNumber, detail, activityProps]);

  const checkReminder = useCallback(async (store, wait) => {
    if (wait === undefined || wait === null || Number.isNaN(Number(wait))) return;
    const key = String(store.id);
    const all = stateRef.current.reminders;
    const reminder = all[key];
    if (!reminder || !reminder.enabled) return;
    const n = Number(wait);
    if (n > reminder.threshold) {
      if (reminder.notified) {
        const next = { ...all, [key]: { ...reminder, notified: false } };
        setReminders(next); saveJson('sushi-reminders', next);
      }
      return;
    }
    if (reminder.notified) return;
    const next = { ...all, [key]: { ...reminder, notified: true } };
    setReminders(next); saveJson('sushi-reminders', next);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '寿司郎排队提醒',
        body: `${store.name} 现在只剩 ${n} 桌等待（你设的提醒是 ${reminder.threshold} 桌），可以出发了。`,
        sound: true,
      },
      trigger: null,
    }).catch(() => {});
  }, []);

  const loadDetail = useCallback(async (store) => {
    setSelected(store);
    setDetailLoading(true);
    setDetailError('');
    lastDetailAt.current = Date.now();
    const r = stateRef.current.reminders[String(store.id)];
    setThresholdInput(String(r ? r.threshold : 10));
    try {
      const d = await fetchDetail(store);
      setDetail(d);
      if (d.wait !== undefined) {
        setKnown((prev) => {
          const next = { ...prev, [String(store.id)]: { wait: Number(d.wait), time: d.time } };
          saveJson('sushi-known', next);
          return next;
        });
      }
      if (d.current !== undefined) setCurrentNumber(String(d.current));
      checkReminder(store, d.wait);
      const session = queueSessionRef.current;
      if (session && String(session.store.id) === String(store.id)) {
        const props = activityProps(store, session.myNumber, d.current, d.wait);
        const mineN = Number(session.myNumber); const curN = Number(d.current);
        try {
          const inst = activityRef.current || QueueActivity.getInstances()[0];
          if (inst) { activityRef.current = inst; await inst.update(props); }
        } catch (e) { /* 更新失败不影响主流程 */ }
        if (mineN && curN && mineN <= curN) {
          await Notifications.scheduleNotificationAsync({
            content: { title: '轮到你了！', body: `${store.name} 当前叫号 ${curN}，你的号码 ${mineN}，快去门店。`, sound: true },
            trigger: null,
          }).catch(() => {});
          endActivity({ ...props, ahead: '0' });
        }
      }
    } catch (e) {
      setDetailError(e.message);
    } finally {
      setDetailLoading(false);
    }
  }, [checkReminder, activityProps, endActivity]);

  const applyDistances = useCallback(async (list, coords, autoSelect) => {
    if (!coords || !list.length) return list;
    const cache = await loadJson('sushi-geocode-v1', {});
    // 门店坐标放云端（sushi.qaqfl.xyz/api/stores-geo.json），补坐标不用重新打包；
    // 拉不到用本地缓存，再不行用 iOS 系统地理编码门店地址兜底。
    let cloudGeo = await loadJson('sushi-stores-geo', []);
    try {
      const geoData = await fetchJson(PROXY + '/api/stores-geo.json');
      if (geoData && Array.isArray(geoData.stores)) {
        cloudGeo = geoData.stores;
        saveJson('sushi-stores-geo', cloudGeo);
      }
    } catch (e) { /* 用缓存 */ }
    const cloudCoords = (store) => {
      const hit = cloudGeo.find((g) =>
        (!g.region || g.region === store.region) &&
        (g.keywords || [g.name]).some((k) => k && (store.name.includes(k) || (store.address || '').includes(k))));
      return hit ? { latitude: hit.latitude, longitude: hit.longitude } : null;
    };
    const dist = {};
    for (const store of list) {
      const sc = cloudCoords(store) || (await storeCoords(store, cache));
      if (sc) dist[String(store.id)] = distanceKm(coords, sc);
    }
    saveJson('sushi-geocode-v1', cache);
    const sorted = [...list].sort((a, b) => (dist[String(a.id)] ?? 1e9) - (dist[String(b.id)] ?? 1e9));
    setDistances(dist);
    setStores(sorted);
    const nearest = sorted.find((st) => dist[String(st.id)] !== undefined);
    if (nearest) {
      setNearestId(String(nearest.id));
      if (autoSelect) {
        setStatus(`已定位到你附近，离你最近的是 ${nearest.name}（${fmtDistance(dist[String(nearest.id)])}）。`);
        loadDetail(nearest);
      }
    }
    return sorted;
  }, [loadDetail]);

  const loadStores = useCallback(async (reg, coords, autoSelectNearest) => {
    if (!reg) return;
    AsyncStorage.setItem('sushi-region', reg).catch(() => {});
    setStatus(`正在加载 ${reg} 的门店…`);
    const data = await api('/api/stores?region=' + encodeURIComponent(reg));
    const raw = data.stores || data.data || [];
    const list = raw.map((s) => normalizeStore(s, reg)).filter((s) => s.id !== undefined);
    setStores(list);
    setStatus(`${reg} 共 ${list.length} 家门店，点一家看实时排队。`);
    if (coords) {
      await applyDistances(list, coords, !!autoSelectNearest);
    } else if (list.length === 1) loadDetail(list[0]);
  }, [loadDetail, applyDistances]);

  // 打开 App 自动定位：请求权限 -> 拿坐标 -> 反查城市匹配地区。
  // 拒绝/失败返回 null，上层回退到上次选择/长沙，不卡死。
  const locate = useCallback(async (regionList) => {
    try {
      setLocating(true);
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') return null;
      let pos = await Location.getLastKnownPositionAsync().catch(() => null);
      if (!pos) {
        pos = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('定位超时')), 10000)),
        ]);
      }
      const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setUserLoc(coords);
      let matched = null;
      try {
        const places = await Location.reverseGeocodeAsync(coords);
        const city = ((places[0] && (places[0].city || places[0].subregion || places[0].region)) || '').replace(/市$/, '');
        if (city) matched = regionList.find((r) => city.includes(r) || r.includes(city)) || null;
      } catch (e) { /* 反查失败只用坐标算距离 */ }
      return { coords, region: matched };
    } catch (e) {
      return null;
    } finally {
      setLocating(false);
    }
  }, []);

  const loadRegions = useCallback(async () => {
    const saved = (await AsyncStorage.getItem('sushi-region').catch(() => null)) || '长沙';
    const data = await api('/api/regions');
    const list = data.regions || data.data || [];
    setRegions(list);
    setStatus('正在定位你附近的寿司郎…');
    const located = await locate(list);
    const reg = (located && located.region) || (list.includes(saved) ? saved : (list.includes('长沙') ? '长沙' : list[0]));
    setRegion(reg);
    if (reg) await loadStores(reg, located && located.coords, !!(located && located.coords));
  }, [loadStores, locate]);

  useEffect(() => {
    (async () => {
      setFavorites(await loadJson('sushi-favorites', []));
      setKnown(await loadJson('sushi-known', {}));
      setReminders(await loadJson('sushi-reminders', {}));
      const session = await loadJson('sushi-queue-session', null);
      if (session && session.store && session.myNumber) {
        queueSessionRef.current = session;
        setMyNumber(String(session.myNumber));
        try { if (QueueActivity.getInstances().length) setActivityOn(true); } catch (e) {}
      }
      loadRegions().catch((e) => setStatus('数据加载失败：' + e.message + '。检查网络后下拉刷新。'));
    })();
  }, [loadRegions]);

  // 每 3 分钟自动刷新当前门店 + 收藏门店（与数据源更新频率一致）；
  // 切回前台时数据超过 1 分钟也立即刷新。提醒检查随刷新一起做，
  // App 被系统杀掉时不会检查（数据源仅限大陆网络，无法服务端监控）。
  useEffect(() => {
    const tick = async () => {
      const { selected: sel, favorites: favs } = stateRef.current;
      if (sel) loadDetail(sel);
      for (const store of favs) {
        try {
          const d = await fetchDetail(store);
          if (d.wait !== undefined) {
            setKnown((prev) => {
              const next = { ...prev, [String(store.id)]: { wait: Number(d.wait), time: d.time } };
              saveJson('sushi-known', next);
              return next;
            });
            checkReminder(store, d.wait);
          }
        } catch (e) { /* 单家失败不影响其他 */ }
      }
    };
    const timer = setInterval(tick, 180000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && stateRef.current.selected && Date.now() - lastDetailAt.current > 60000) tick();
    });
    return () => { clearInterval(timer); sub.remove(); };
  }, [loadDetail, checkReminder]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (regions.length) await loadStores(region);
      else await loadRegions();
      if (stateRef.current.selected) await loadDetail(stateRef.current.selected);
    } catch (e) {
      setStatus('数据加载失败：' + e.message);
    } finally {
      setRefreshing(false);
    }
  }, [region, regions.length, loadStores, loadRegions, loadDetail]);

  const toggleFav = (store) => {
    const next = isFav(store.id)
      ? favorites.filter((s) => String(s.id) !== String(store.id))
      : [...favorites, store];
    setFavorites(next);
    saveJson('sushi-favorites', next);
  };

  const toggleReminder = async (store) => {
    const key = String(store.id);
    const current = reminders[key] || { threshold: 10, enabled: false, notified: false };
    if (current.enabled) {
      const next = { ...reminders, [key]: { ...current, enabled: false, notified: false } };
      setReminders(next); saveJson('sushi-reminders', next);
      return;
    }
    const threshold = Math.max(0, Math.min(999, Number(thresholdInput) || 0));
    const perm = await Notifications.requestPermissionsAsync().catch(() => null);
    const next = { ...reminders, [key]: { threshold, enabled: true, notified: false } };
    setReminders(next); saveJson('sushi-reminders', next);
    if (!perm || perm.status !== 'granted') {
      Alert.alert('通知权限未允许', '到点时没法弹出通知，请在系统设置里允许「Sushi」的通知。');
    }
    if (detail && String(detail.store.id) === key) checkReminder(store, detail.wait);
  };

  const testNotification = async () => {
    await Notifications.requestPermissionsAsync().catch(() => null);
    await Notifications.scheduleNotificationAsync({
      content: { title: '郎排队测试通知', body: '能看到这条，说明提醒通知可以正常弹出。', sound: true },
      trigger: null,
    }).catch((e) => Alert.alert('通知失败', e.message));
  };

  const styles = makeStyles(c);

  const renderStore = (store) => {
    const k = known[String(store.id)];
    const wait = k ? k.wait : undefined;
    const [label, color] = level(wait);
    return (
      <Pressable key={String(store.id)} style={styles.store} onPress={() => { setTab('queue'); loadDetail(store); }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.storeName}>{store.name}{isFav(store.id) ? ' ★' : ''}{String(store.id) === nearestId ? '  · 离你最近' : ''}</Text>
          <Text style={styles.meta}>{store.region}{distances[String(store.id)] !== undefined ? ' · ' + fmtDistance(distances[String(store.id)]) : ''}{store.address ? ' · ' + store.address : ''}</Text>
          <Text style={[styles.meta, { color, fontWeight: '600' }]}>{label}{k ? ` · ${k.time} 查询` : ''}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[styles.badgeNum, { color }]}>{wait ?? '—'}</Text>
          <Text style={styles.meta}>桌等待</Text>
        </View>
      </Pressable>
    );
  };

  const renderDetail = () => {
    if (!selected) return null;
    const store = selected;
    const reminder = reminders[String(store.id)] || { threshold: 10, enabled: false };
    if (detailLoading && !detail) {
      return (
        <View style={[styles.card, { alignItems: 'center', paddingVertical: 28 }]}>
          <ActivityIndicator color={RED} />
          <Text style={[styles.meta, { marginTop: 10 }]}>正在查询 {store.name} 的排队情况…</Text>
        </View>
      );
    }
    if (detailError && !detail) {
      return (
        <View style={styles.card}>
          <Text style={{ color: RED, lineHeight: 21 }}>查询失败：{detailError}。稍后再点一次，或去官方小程序看。</Text>
        </View>
      );
    }
    if (!detail) return null;
    const d = detail;
    const [label, color] = level(d.wait);
    return (
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={[styles.storeName, { flex: 1 }]}>{store.name}</Text>
          <Pressable style={styles.ghost} onPress={() => toggleFav(store)}>
            <Text style={styles.ghostText}>{isFav(store.id) ? '取消收藏' : '收藏'}</Text>
          </Pressable>
        </View>
        <Text style={styles.meta}>{store.region}{store.address ? ' · ' + store.address : ''}</Text>
        <Text style={[styles.big, { color }]}>{d.wait ?? '—'}</Text>
        <Text style={[styles.meta, { textAlign: 'center' }]}>已签到等待桌数 · {label}</Text>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statNum}>{d.current ?? '—'}</Text>
            <Text style={styles.meta}>当前叫号</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statNum}>{d.minutes !== undefined ? Math.round(Number(d.minutes)) + ' 分钟' : '—'}</Text>
            <Text style={styles.meta}>预计等待</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statNum}>{d.speed !== undefined ? Number(d.speed).toFixed(1) : '—'}</Text>
            <Text style={styles.meta}>每分钟叫号</Text>
          </View>
        </View>
        <Text style={[styles.meta, { textAlign: 'center', marginTop: 12 }]}>
          {d.time} 查询 · 约每 3 分钟自动更新 · 以门店叫号为准
        </Text>
        <View style={styles.reminderBox}>
          <Text style={{ fontWeight: '650', color: c.text }}>排队提醒</Text>
          <View style={[styles.row, { marginTop: 10 }]}>
            <Text style={styles.meta}>降到</Text>
            <TextInput
              style={[styles.input, { flex: 1, textAlign: 'center' }]}
              value={thresholdInput}
              onChangeText={setThresholdInput}
              keyboardType="number-pad"
              editable={!reminder.enabled}
            />
            <Text style={styles.meta}>桌时提醒我</Text>
          </View>
          <View style={[styles.row, { marginTop: 10 }]}>
            <Pressable style={[styles.primary, { flex: 1 }]} onPress={() => toggleReminder(store)}>
              <Text style={styles.primaryText}>{reminder.enabled ? '关闭提醒' : '开启提醒'}</Text>
            </Pressable>
            <Pressable style={styles.ghost} onPress={testNotification}>
              <Text style={styles.ghostText}>测试通知</Text>
            </Pressable>
          </View>
          <Text style={[styles.meta, { marginTop: 8, lineHeight: 19 }]}>
            {reminder.enabled
              ? `提醒已开启：降到 ${reminder.threshold} 桌时通知你。保持 App 在后台运行（别从后台划掉），每 3 分钟自动检查一次。`
              : '开启后会请求通知权限。App 在后台时也能检查，被系统杀掉后则不会。'}
          </Text>
        </View>
      </View>
    );
  };

  const filtered = stores.filter((s) => !search.trim() || s.name.includes(search.trim()) || s.address.includes(search.trim()));
  const mine = Number(myNumber);
  const cur = Number(currentNumber);

  const renderTabs = () => (
    <>
      {[['queue', '◎', '排队'], ['favorites', '★', '收藏'], ['mine', '#', '我的号码']].map(([key, icon, label]) => (
        <Pressable
          key={key}
          style={[styles.tabBtn, tab === key && styles.tabBtnActive]}
          onPress={() => setTab(key)}
        >
          <Text style={[styles.tabIcon, tab === key && styles.tabTextActive]}>{icon}</Text>
          <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
        </Pressable>
      ))}
    </>
  );

  return (
    <View style={styles.root}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={styles.main}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
      >
        <Text style={styles.eyebrow}>非官方工具 · 数据仅供参考</Text>
        <Text style={styles.h1}>Sushi</Text>
        <Text style={styles.sub}>看寿司郎门店当前叫号、等待桌数和预计等待。取号和叫号以官方小程序与门店为准。</Text>

        {tab === 'queue' && (
          <>
            <View style={styles.card}>
              <View style={styles.row}>
                <Pressable style={[styles.input, { flex: 1, justifyContent: 'center' }]} onPress={() => setRegionPicker(true)}>
                  <Text style={{ color: c.text, fontSize: 16 }}>{region || '选择地区'} ▾</Text>
                </Pressable>
                <Pressable
                  style={styles.ghost}
                  onPress={async () => {
                    const located = await locate(regions);
                    if (!located) { setStatus('定位失败或未允许定位，已保持当前地区。'); return; }
                    const reg = located.region || region;
                    setRegion(reg);
                    loadStores(reg, located.coords, true).catch((e) => setStatus('数据加载失败：' + e.message));
                  }}
                >
                  <Text style={styles.ghostText}>{locating ? '定位中…' : '⌖ 最近'}</Text>
                </Pressable>
                <Pressable style={styles.ghost} onPress={onRefresh}>
                  <Text style={styles.ghostText}>刷新</Text>
                </Pressable>
              </View>
              <TextInput
                style={[styles.input, { marginTop: 10 }]}
                placeholder="搜索门店"
                placeholderTextColor={c.muted}
                value={search}
                onChangeText={setSearch}
              />
              <Text style={[styles.meta, { marginTop: 10, lineHeight: 19 }]}>{status}</Text>
            </View>
            {filtered.length ? filtered.map(renderStore) : (
              <View style={[styles.card, { alignItems: 'center' }]}>
                <Text style={styles.meta}>没有符合的门店</Text>
              </View>
            )}
            {renderDetail()}
          </>
        )}

        {tab === 'favorites' && (
          <>
            <View style={styles.card}>
              <Text style={{ fontWeight: '650', color: c.text }}>收藏门店</Text>
              <Text style={[styles.meta, { marginTop: 4, lineHeight: 19 }]}>收藏保存在这台设备上，每 3 分钟自动更新排队情况。</Text>
            </View>
            {favorites.length ? favorites.map(renderStore) : (
              <View style={[styles.card, { alignItems: 'center' }]}>
                <Text style={styles.meta}>还没有收藏。在排队页点开门店，再点“收藏”。</Text>
              </View>
            )}
          </>
        )}

        {tab === 'mine' && (
          <View style={styles.card}>
            <Text style={{ fontWeight: '650', color: c.text }}>我的号码</Text>
            <Text style={[styles.meta, { marginVertical: 8, lineHeight: 19 }]}>
              先在排队页点开你的门店（当前叫号会自动填好），再输入你的号码，就能算前面还有多少桌。
            </Text>
            <View style={styles.row}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="我的号码"
                placeholderTextColor={c.muted}
                keyboardType="number-pad"
                value={myNumber}
                onChangeText={setMyNumber}
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="当前叫号"
                placeholderTextColor={c.muted}
                keyboardType="number-pad"
                value={currentNumber}
                onChangeText={setCurrentNumber}
              />
            </View>
            <Pressable
              key={activityOn ? 'activity-end' : 'activity-start'}
              style={[styles.primary, { marginTop: 14 }]}
              onPress={() => (activityOn ? endActivity() : startActivity())}
            >
              <Text key={activityOn ? 'end' : 'start'} style={styles.primaryText}>
                {activityOn ? '结束灵动岛排队' : '开始排队 · 上灵动岛'}
              </Text>
            </Pressable>
            <Text style={[styles.meta, { marginTop: 8, lineHeight: 19 }]}>
              {activityOn
                ? '灵动岛和锁屏正在显示当前叫号，缩小状态只看叫号，长按放大看门店、已签到等待桌数和号码差。每 3 分钟自动更新，到号会通知你。'
                : '填好号码点开始，灵动岛只显示当前叫号，长按放大显示门店、已签到等待桌数和号码差。保持 App 后台运行才会更新。'}
            </Text>
            {!!mine && !!cur && (
              mine <= cur ? (
                <Text style={{ color: '#b25e09', marginTop: 12, lineHeight: 21 }}>你的号码已经叫到或过号了，尽快去门店确认。</Text>
              ) : (
                <Text style={{ color: c.text, marginTop: 12, lineHeight: 21 }}>
                  {detail && detail.wait !== undefined && detail.wait !== null
                    ? `已签到等待 ${detail.wait} 桌 · 号码相差约 ${mine - cur}（前面约 ${mine - cur} 个号，含未签到的）。`
                    : `号码相差约 ${mine - cur}（前面约 ${mine - cur} 个号，含未签到的；先点开门店可看已签到等待桌数）。`}
                  {mine - cur <= 5 ? '快到了，建议回门店附近等。' : ''}
                </Text>
              )
            )}
          </View>
        )}

        <Text style={[styles.meta, { marginTop: 18, lineHeight: 19 }]}>
          数据来源：寿司郎取号小助手（sushiro.chinatsu1124.com）的公开查询（第三方，非寿司郎官方），约每 3 分钟更新。数据源仅限中国大陆网络，挂代理时可能查不到。
        </Text>
      </ScrollView>

      <View style={styles.tabsWrap} pointerEvents="box-none">
        {isLiquidGlassAvailable() ? (
          <GlassView style={styles.tabs} glassEffectStyle="regular" isInteractive>
            {renderTabs()}
          </GlassView>
        ) : (
          <BlurView style={styles.tabs} intensity={55} tint={dark ? 'dark' : 'light'}>
            {renderTabs()}
          </BlurView>
        )}
      </View>

      <Modal visible={regionPicker} animationType="slide" transparent onRequestClose={() => setRegionPicker(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setRegionPicker(false)}>
          <View style={[styles.modalSheet, { backgroundColor: c.card }]}>
            <Text style={[styles.storeName, { marginBottom: 8 }]}>选择地区</Text>
            <FlatList
              data={regions}
              keyExtractor={(r) => r}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.regionRow}
                  onPress={() => {
                    setRegionPicker(false);
                    setRegion(item);
                    setSelected(null);
                    setDetail(null);
                    setNearestId(null); loadStores(item, userLoc, false).catch((e) => setStatus('数据加载失败：' + e.message));
                  }}
                >
                  <Text style={{ color: item === region ? RED : c.text, fontSize: 16, fontWeight: item === region ? '700' : '400' }}>
                    {item}{item === region ? ' ✓' : ''}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function makeStyles(c) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    main: { paddingTop: 64, paddingHorizontal: 16, paddingBottom: 96 },
    eyebrow: { color: c.muted, fontSize: 13 },
    h1: { color: c.text, fontSize: 34, fontWeight: '700', letterSpacing: -0.5, marginTop: 2, marginBottom: 4 },
    sub: { color: c.muted, fontSize: 14, lineHeight: 21 },
    card: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 20, padding: 16, marginTop: 14 },
    row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
    rowBetween: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'space-between' },
    input: {
      fontSize: 16, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12,
      borderWidth: 1, borderColor: c.border, backgroundColor: c.card, color: c.text,
    },
    primary: { backgroundColor: RED, borderRadius: 999, paddingVertical: 11, paddingHorizontal: 18, alignItems: 'center' },
    primaryText: { color: '#fff', fontWeight: '650', fontSize: 15 },
    ghost: { backgroundColor: c.fill, borderRadius: 999, paddingVertical: 9, paddingHorizontal: 14 },
    ghostText: { color: c.text, fontWeight: '600', fontSize: 14 },
    store: {
      flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: c.card,
      borderWidth: 1, borderColor: c.border, borderRadius: 18, padding: 14, marginTop: 10,
    },
    storeName: { color: c.text, fontWeight: '650', fontSize: 16 },
    meta: { color: c.muted, fontSize: 13, marginTop: 3 },
    badgeNum: { fontSize: 26, fontWeight: '750', lineHeight: 28 },
    big: { fontSize: 64, fontWeight: '800', letterSpacing: -1.5, textAlign: 'center', marginTop: 16 },
    stats: { flexDirection: 'row', gap: 10, marginTop: 14 },
    stat: { flex: 1, backgroundColor: c.fill, borderRadius: 14, padding: 12, alignItems: 'center' },
    statNum: { color: c.text, fontSize: 20, fontWeight: '700', marginBottom: 2 },
    reminderBox: { borderTopWidth: 1, borderTopColor: c.border, marginTop: 14, paddingTop: 14 },
    tabsWrap: { position: 'absolute', left: 0, right: 0, bottom: 18, alignItems: 'center' },
    tabs: {
      flexDirection: 'row', gap: 2, width: 288, padding: 4, borderRadius: 999, overflow: 'hidden',
      borderWidth: 1, borderColor: 'rgba(255,255,255,.55)',
      shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 8 },
    },
    tabBtn: { flex: 1, borderRadius: 999, paddingVertical: 5, alignItems: 'center', justifyContent: 'center' },
    tabBtnActive: { backgroundColor: 'rgba(200,16,46,.92)' },
    tabIcon: { color: c.muted, fontWeight: '700', fontSize: 15, lineHeight: 17 },
    tabText: { color: c.muted, fontWeight: '650', fontSize: 10, lineHeight: 12 },
    tabTextActive: { color: '#fff' },
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.4)', justifyContent: 'flex-end' },
    modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '70%' },
    regionRow: { paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  });
}
