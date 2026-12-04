import React, { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text } from 'react-native-svg';

import { useTheme } from './ui';
import landRows from './clockMap';

export const faceNames = ['Classic', 'Calendar', 'World map', 'Analog', 'Ribbon', 'Pixel heart'];
const colors = { Calendar: '#aebaff', 'World map': '#ffc35a', Analog: '#ffa64b', Ribbon: '#ff786b', 'Pixel heart': '#ed779a' };
const lightAccents = { Calendar: '#424f93', 'World map': '#805006', Analog: '#8b420e', Ribbon: '#a23642', 'Pixel heart': '#913652' };
const pad = n => String(n).padStart(2, '0');
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long' });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const weekdayLong = new Intl.DateTimeFormat(undefined, { weekday: 'long' });

function Label({ x, y, size, color, anchor = 'middle', font = 'Geist', weight, tracking, children }) {
  const { colors: palette } = useTheme();
  return <Text x={x} y={y} fontSize={size} fill={color ?? palette.text} textAnchor={anchor} fontFamily={font}
    letterSpacing={tracking} fontWeight={weight}>{children}</Text>;
}

function Calendar({ date, time, accent, light }) {
  const year = date.getFullYear(), month = date.getMonth();
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const daysFormat = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' });
  return <>
    <Rect x={29} y={10} width={275} height={240} rx={41} fill={light ? '#dedfe9' : '#10111b'} />
    {Array.from({ length: 60 }, (_, i) => {
      const a = i * Math.PI / 30, x = Math.sin(a), y = -Math.cos(a);
      const scale = (x ** 8 + y ** 8) ** (-1 / 8);
      const major = i % 5 === 0;
      return <Line key={i} x1={167 + (major ? 115 : 119)*x*scale} y1={130 + (major ? 99 : 103)*y*scale}
        x2={167 + 125*x*scale} y2={130 + 109*y*scale} strokeWidth={major ? 2.8 : 2} strokeLinecap="round"
        stroke={i <= date.getMinutes() ? accent : '#393b4f'} />;
    })}
    <Label x={167} y={151} size={96} font="BarlowCondensedSemibold" color={accent}>{time}</Label>
    <Label x={352} y={42} size={29} font="SpaceGroteskMedium" anchor="start" color={light ? '#923954' : '#ff92a4'}>{monthFormat.format(date)}</Label>
    <Label x={624} y={42} size={14} font="GeistMono" anchor="end" color={light ? '#514f58' : '#a7a5af'}>{year}</Label>
    <Line x1={352} x2={625} y1={54} y2={54} stroke={light ? '#aaa6ae' : '#38363c'} />
    {Array.from({ length: 7 }, (_,i) => <Label key={i} x={365+i*41} y={77} size={12}
      font="GeistMono" color={light ? '#53505c' : '#aca8b5'}>{daysFormat.format(new Date(2024,0,1+i))}</Label>)}
    {Array.from({ length: count }, (_, i) => {
      const slot = i + first, x = 365 + slot % 7 * 41, y = 106 + Math.floor(slot/7)*27;
      const today = i+1 === date.getDate();
      return <G key={i}>{today && <Circle cx={x} cy={y-6} r={12.5} fill={light ? '#923954' : '#ff92a4'} />}
        <Label x={x} y={y} size={17} font="SpaceGroteskMedium" color={today ? (light ? '#ffffff' : '#291823') : slot % 7 >= 5 ? (light ? '#605868' : '#a09bad') : (light ? '#28252e' : '#e7e5f1')}>{i+1}</Label></G>;
    })}
  </>;
}

const radians = Math.PI / 180;
const mapX = lon => 361 + lon * 1.52;
const mapY = lat => 136 - lat * 1.46;
const landDots = landRows.flatMap((row, y) => {
  const lat = 81 - y * 3;
  return [...row].flatMap((bit, x) => {
    if (bit !== '1') return [];
    const lon = -177 + x * 3;
    return [{ lon, sinLat: Math.sin(lat*radians), cosLat: Math.cos(lat*radians),
      path: 'M'+mapX(lon).toFixed(1)+' '+mapY(lat).toFixed(1)+'h0.01' }];
  });
});

const DaylightMap = memo(function DaylightMap({ tenMinutes, light }) {
  const date = new Date(tenMinutes * 600000);
  const day = (date - Date.UTC(date.getUTCFullYear(),0,1)) / 86400000;
  const declination = 23.44 * radians * Math.sin((day - 79) * 2 * Math.PI / 365.24);
  const noonLongitude = 180 - (date.getUTCHours() + date.getUTCMinutes()/60) * 15;
  const bands = [[], [], []];
  for (const dot of landDots) {
    const sun = dot.sinLat * Math.sin(declination) + dot.cosLat * Math.cos(declination) *
      Math.cos((dot.lon - noonLongitude) * radians);
    bands[sun > 0.1 ? 2 : sun > -0.12 ? 1 : 0].push(dot.path);
  }
  return bands.map((band,i) => <Path key={i} d={band.join(' ')} stroke={(light ? ['#a3a8b4','#717a8b','#404959'] : ['#424957','#8992a3','#d5dce7'])[i]}
    strokeWidth={3.1} strokeLinecap="round" />);
});

const cities = [[-74,40.7],[-0.1,51.5],[72.9,19.1],[139.7,35.7]];
function World({ date, time, accent, light }) {
  const offset = -date.getTimezoneOffset();
  const zone = 'UTC' + (offset >= 0 ? '+' : '−') + pad(Math.floor(Math.abs(offset)/60)) + ':' + pad(Math.abs(offset)%60);
  return <>
    <DaylightMap light={light} tenMinutes={Math.floor(date.getTime()/600000)} />
    {cities.map(([lon,lat]) => <G key={lon}>
      <Circle cx={mapX(lon)} cy={mapY(lat)} r={6} fill={light ? '#efece7' : '#191b21'} stroke={accent} strokeWidth={1}/>
      <Circle cx={mapX(lon)} cy={mapY(lat)} r={2.7} fill={accent}/>
    </G>)}
    <Label x={27} y={163} size={13} font="GeistMono" anchor="start" color={accent}>{zone}</Label>
    <Label x={23} y={221} size={64} anchor="start" font="SpaceGroteskMedium">{time}</Label>
  </>;
}
const makeDial = light => Array.from({ length: 60 }, (_, i) => {
  const a=i*Math.PI/30, x=Math.sin(a), y=-Math.cos(a);
  const radius=Math.min(306/Math.abs(x),115/Math.abs(y)), major=i%5===0;
  const inner=radius*(major ? .77 : .92);
  return <Line key={i} x1={330+x*inner} y1={130+y*inner} x2={330+x*radius} y2={130+y*radius}
    stroke={major ? (light ? '#3b3c41' : '#ceced1') : (light ? '#87878d' : '#55555e')} strokeLinecap="round" strokeWidth={major ? 2.5 : 1.3}/>;
});
const dials = [makeDial(false), makeDial(true)];
function Analog({ date, accent, light }) {
  const mins=date.getMinutes();
  function hand(angle, length, width) {
    return <G transform={'rotate('+angle+' 330 130)'}>
      <Line x1={330} y1={134} x2={330} y2={130-length} stroke={light ? '#292a2d' : '#f1efe9'} strokeWidth={width} strokeLinecap="round" />
      <Line x1={330} y1={117} x2={330} y2={135-length} stroke="#a09f9a" strokeWidth={1.3} strokeLinecap="round" />
    </G>;
  }
  return <>{dials[Number(light)]}
    {[[330,66,12],[545,147,3],[330,225,6],[115,147,9]].map(([x,y,n]) =>
      <Label key={n} x={x} y={y} size={51} font="InterDisplayLight">{n}</Label>)}
    <Rect x={410} y={116} width={76} height={27} rx={5} fill={light ? '#d9d8d5' : '#161619'} />
    <Label x={436} y={135} size={13} font="SpaceGroteskMedium" color={accent}>{weekday.format(date).toUpperCase()}</Label>
    <Label x={470} y={135} size={14} font="GeistMono">{pad(date.getDate())}</Label>
    {hand(date.getHours()*30+mins/2,65,10)}
    {hand(mins*6,99,6)}
    <Circle cx={330} cy={130} r={5} fill={accent}/>
  </>;
}

// Rounded single-stroke numerals keep neighboring ribbons visually connected.
const strokes = [
  'M10 67 Q10 8 43 8 Q76 8 76 67 T43 126 Q10 126 10 67Z',
  'M12 28 L48 8 L48 125', 'M8 35 Q12 7 44 8 Q83 8 71 47 Q66 63 12 117 Q9 122 17 122 L76 125',
  'M9 27 Q27 1 57 12 Q86 29 56 60 Q90 77 70 109 Q47 141 10 113',
  'M59 125 L59 9 L6 84 L80 84', 'M74 10 L17 10 L12 61 Q58 38 73 75 Q86 131 35 125 Q18 125 8 113',
  'M66 9 Q10 26 10 91 Q13 129 48 125 Q81 122 74 87 Q69 55 35 62 Q20 66 12 81',
  'M7 10 L78 10 Q44 56 29 124', 'M42 65 C-8 44 6 8 43 8 C83 8 86 46 42 65 C-9 85 6 126 43 126 C83 126 91 89 42 65Z',
  'M16 123 Q73 101 73 39 Q71 4 37 8 Q6 12 10 44 Q15 78 45 70 Q63 66 72 52',
];
function Ribbon({ time, accent, light }) {
  // The stem of a one needs less side bearing than the bowl of a zero.
  let advance = 0;
  const glyphs = [...time].map((digit, index) => {
    const x = advance;
    advance += digit === ':' ? 27 : digit === '1' ? 51 : 77;
    return { digit, index, x };
  });
  const scale = Math.min(1.67, 595 / advance);
  return <>
    <Defs>
      <LinearGradient id="ribbonSilk" x1="0%" y1="0%" x2="100%" y2="88%">
        <Stop offset="0%" stopColor={light ? '#9d4954' : '#fff0dc'} />
        <Stop offset="27%" stopColor={accent} /><Stop offset="70%" stopColor={accent} />
        <Stop offset="100%" stopColor="#a24969" />
      </LinearGradient>
    </Defs>
    <G transform={'translate('+(660-advance*scale)/2+' '+(119-67*scale)+') scale('+scale+')'}>
      {glyphs.map(({ digit, index, x }) => <G key={index} transform={'translate('+x+' 0)'}>
        {digit === ':' ? <>{[47,92].map(y => <Circle key={y} cx={12} cy={y} r={7.5} fill={light ? '#773c43' : '#fbd9cc'}/>)}</> :
          <Path d={strokes[Number(digit)]} fill="none" stroke="url(#ribbonSilk)" strokeWidth={22}
            strokeLinecap="round" strokeLinejoin="round" />}
      </G>)}
    </G>
  </>;
}

// Four tones, stair-stepped diagonals, and a one-cell specular highlight.
const heart = [
  '0011100011100','0123210123210','1234431233321','1234332333321','1233333333321',
  '0123333333210','0012333332100','0001233321000','0000123210000','0000012100000','0000001000000',
];
function PixelHeart({ date,time,accent,light }) {
  const inks = ['transparent','#7d3e58',accent,'#ff9ab6','#fff1dc'];
  const dateStamp = date.getFullYear()+'.'+pad(date.getMonth()+1)+'.'+pad(date.getDate());
  return <>
    <Path d="M42 48v-15h15 M236 33h15v15 M42 212v15h15 M236 227h15v-15"
      fill="none" stroke="#705263" strokeWidth={3}/>
    {heart.flatMap((row,y) => [...row].map((v,x) => v!=='0' &&
      <Rect key={x+','+y} x={56+x*14} y={55+y*14} width={14.1} height={14.1} fill={inks[v]}/>))}
    <Rect x={288} y={43} width={12} height={19} fill={accent}/>
    <Label x={311} y={60} size={18} font="GeistMono" anchor="start" color={light ? '#654252' : '#e9c9d1'}>{dateStamp}</Label>
    <Label x={282} y={160} size={85} font="GeistPixelSquare" anchor="start" color={light ? '#352632' : '#fff0e3'}>{time}</Label>
    <Path d="M288 178h322" stroke="#735261" strokeWidth={2} strokeDasharray="4 4"/>
    <Label x={287} y={210} size={19} tracking={1} font="GeistPixelSquare" anchor="start" color={accent}>
      {weekdayLong.format(date).toUpperCase()}
    </Label>
  </>;
}
const components = { Calendar, 'World map': World, Analog, Ribbon, 'Pixel heart': PixelHeart };
const artworkStyle = StyleSheet.create({
  centered: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});

const Artwork = memo(function Artwork({ name, minute, military, accent, light }) {
  const date = new Date(minute * 60000);
  const hour = military ? pad(date.getHours()) : String(date.getHours() % 12 || 12);
  const Face = components[name];
  return <Svg width="100%" height="100%" viewBox="0 0 660 260">
    <Face light={light} date={date} time={hour + ':' + pad(date.getMinutes())} accent={accent} />
  </Svg>;
});

function SweepHand({ accent }) {
  const [scale, setScale] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const [startAngle] = useState(() => Date.now() % 60000 * 0.006);
  useEffect(() => {
    const sweep = Animated.loop(Animated.timing(progress, {
      toValue: 1, duration: 60000, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    sweep.start();
    return () => sweep.stop();
  }, [progress]);
  const rotation = progress.interpolate({
    inputRange: [0, 1], outputRange: [startAngle + 'deg', (startAngle + 360) + 'deg'],
  });
  return <View style={artworkStyle.centered} onLayout={({ nativeEvent: { layout } }) =>
    setScale(Math.min(layout.width / 660, layout.height / 260))}>
    <Animated.View style={{ width: 2 * scale, height: 228 * scale, transform: [{ rotate: rotation }] }}>
      <View style={{ height: 131 * scale, backgroundColor: accent, borderRadius: scale }} />
    </Animated.View>
  </View>;
}

const detailPositions = {
  Calendar: [167,185], 'World map': [27,246], Ribbon: [330,249], 'Pixel heart': [288,238],
};

export default memo(function ClockFace({ name, now, prefs, period, accent: selectedAccent, active }) {
  const light = useTheme().mode === 'light';
  const accent = selectedAccent ?? (light ? lightAccents : colors)[name];
  const position = detailPositions[name];
  const detail = [prefs.seconds && pad(new Date(now).getSeconds()) + ' SEC', period].filter(Boolean).join('   ');
  return <View style={[StyleSheet.absoluteFill, { opacity: light ? 0.7 + 0.3 * prefs.light : prefs.light }]}>
    <Artwork light={light} name={name} minute={Math.floor(now / 60000)} military={prefs.military} accent={accent} />
    {position && !!detail && <View style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 660 260">
        <Label x={position[0]} y={position[1]} size={12} tracking={1.6} font="GeistMono"
          anchor={name === 'World map' || name === 'Pixel heart' ? 'start' : 'middle'} color={accent}>{detail}</Label>
      </Svg>
    </View>}
    {name === 'Analog' && prefs.seconds && active && <SweepHand accent={accent} />}
  </View>;
});
