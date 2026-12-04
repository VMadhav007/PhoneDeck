import React, { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text } from 'react-native-svg';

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

const narrowWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' });
const weekdayHeadings = Array.from({ length: 7 }, (_, i) => narrowWeekday.format(new Date(2024, 0, 1 + i)));
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

function Calendar({ date, time, accent, light }) {
  const year = date.getFullYear(), month = date.getMonth();
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const paper = light ? '#f5ecd9' : '#eae1cd';
  const rule = light ? '#a7a2b9' : '#55546c';
  return <>
    <Path d="M322 14H638q8 0 8 8v102a7 7 0 0 0 0 14v100q0 8-8 8H322a7 7 0 0 0-7-7V21a7 7 0 0 0 7-7Z"
      fill={paper} stroke={light ? '#ada697' : '#48434a'} strokeWidth={1.5} />
    <Path d="M27 14H308a7 7 0 0 0 7 7v218a7 7 0 0 0-7 7H27q-8 0-8-8V138a7 7 0 0 0 0-14V22q0-8 8-8Z"
      fill={light ? '#d8d7e8' : '#302f45'} />
    <Path d="M315 22v216" stroke="#807780" strokeWidth={1.5} strokeDasharray="2 5" />
    <Path d="M45 41h17v16H45z M45 46h17 M49 38v6 M58 38v6" fill="none" stroke={accent} strokeWidth={2} />
    <Label x={72} y={55} size={17} font="SpaceGroteskMedium" anchor="start" color={accent}>{weekdayLong.format(date)}</Label>
    <Path d="M45 70H288 M45 188H288" stroke={rule} />
    <Label x={166} y={166} size={103} font="BarlowCondensedSemibold" color={accent}>{time}</Label>
    <Label x={45} y={219} size={15} font="GeistMono" anchor="start" color={accent}>{pad(date.getDate()) + ' / ' + pad(month + 1)}</Label>
    <Label x={337} y={54} size={28} font="SpaceGroteskMedium" anchor="start" color="#302e35">{monthFormat.format(date)}</Label>
    <Label x={621} y={54} size={15} font="GeistMono" anchor="end" color="#605b55">{year}</Label>
    <Path d="M337 66H622" stroke="#b9b09f" />
    {weekdayHeadings.map((day, i) => <Label key={i} x={354 + i*42} y={87} size={14}
      font="GeistMono" color="#645e56">{day}</Label>)}
    {Array.from({ length: count }, (_, i) => {
      const slot = i + first, x = 354 + slot % 7 * 42, y = 110 + Math.floor(slot/7)*24;
      const today = i + 1 === date.getDate();
      return <G key={i}>
        {today && <Rect x={x-15} y={y-16} width={30} height={22} rx={4} fill="#373445" />}
        <Label x={x} y={y} size={16} font="SpaceGroteskMedium"
          color={today ? '#fff8e7' : slot % 7 >= 5 ? '#79614f' : '#302e35'}>{i+1}</Label>
      </G>;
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
// Layered strokes follow the bends of each numeral like stripes in woven ribbon.
function Ribbon({ date, time, accent, light }) {
  const ground = light ? '#f5e5d9' : '#251c22';
  const edge = light ? '#77424b' : '#6a3c47';
  const stripe = light ? '#ffdbac' : '#ffe5bd';
  let advance = 0;
  const glyphs = [...time].map(digit => {
    const x = advance;
    advance += digit === ':' ? 37 : digit === '1' ? 69 : 95;
    return { digit, x };
  });
  const widthScale = Math.min(1.37, 558 / advance);
  const heightScale = 1.12;
  const minuteX = 44 + date.getMinutes() * 572 / 60;
  return <>
    <Rect x={15} y={12} width={630} height={236} rx={16} fill={ground} />
    <Label x={44} y={39} size={14} font="GeistMono" anchor="start" color={light ? '#684b48' : '#e0bbab'}>
      {weekday.format(date).toUpperCase() + '  /  ' + shortDate.format(date).toUpperCase()}
    </Label>
    <G transform={`translate(${(660 - advance * widthScale) / 2} ${128 - 67 * heightScale}) scale(${widthScale} ${heightScale})`}>
      {glyphs.map(({ digit, x }, index) => <G key={index} transform={'translate('+x+' 0)'}>
        {digit === ':' ? [46,88].map(y => <G key={y}>
          <Circle cx={14} cy={y} r={6} fill={accent} /><Circle cx={14} cy={y} r={2} fill={ground} />
        </G>) : <G fill="none" strokeLinecap="round" strokeLinejoin="round">
          <Path d={strokes[Number(digit)]} stroke={edge} strokeWidth={22} transform="translate(1 2)" />
          <Path d={strokes[Number(digit)]} stroke={accent} strokeWidth={19} />
          <Path d={strokes[Number(digit)]} stroke={stripe} strokeWidth={9} />
          <Path d={strokes[Number(digit)]} stroke={accent} strokeWidth={4} />
        </G>}
      </G>)}
    </G>
    {Array.from({ length: 61 }, (_, i) => {
      const x = 44 + i * 572 / 60;
      return <Line key={i} x1={x} x2={x} y1={231} y2={i % 5 === 0 ? 219 : 226}
        stroke={i <= date.getMinutes() ? accent : (light ? '#a99389' : '#795d61')} strokeWidth={i % 5 === 0 ? 2 : 1.4} />;
    })}
    <Path d={'M'+(minuteX-4)+' 212h8l-4 5Z'} fill={accent} />
  </>;
}

// Four tones, stair-stepped diagonals, and a one-cell specular highlight.
const heart = [
  '0011100011100','0123210123210','1234431233321','1234332333321','1233333333321',
  '0123333333210','0012333332100','0001233321000','0000123210000','0000012100000','0000001000000',
];
// Each tone is one path, with all edges on the same pixel grid.
const heartLayers = [1, 2, 3, 4].map(tone => heart.flatMap((row, y) =>
  [...row].map((cell, x) => Number(cell) === tone ? 'M'+x+' '+y+'h1v1h-1Z' : '')
).join(''));
const star = 'M-2-6h4v4h4v4H2v4h-4V2h-4v-4h4Z';
function PixelHeart({ date, time, accent, light }) {
  const panel = light ? '#e5eae2' : '#18272a';
  const screen = light ? '#c9daca' : '#243b3d';
  const line = light ? '#8ba498' : '#476366';
  const ink = light ? '#233634' : '#e8f3dc';
  const inks = [light ? '#593648' : '#512d3b', light ? '#bb6477' : '#ac5466', accent, '#fff0cf'];
  return <>
    <Path d="M26 18h608v6h8v212h-8v6H26v-6h-8V24h8Z" fill={panel} stroke={line} strokeWidth={2} />
    <Path d="M41 35h193v6h6v178h-6v6H41v-6h-6V41h6Z" fill={screen} />
    <Path d="M41 90h190 M41 130h190 M41 170h190" stroke={line} strokeOpacity={0.32} strokeDasharray="2 6" />
    <Path d="M104 192h68v3h-68z M117 199h40v3h-40z" fill={line} />
    {[[63,77],[218,94],[77,160]].map(([x,y]) => <Path key={x} d={star} transform={'translate('+x+' '+y+')'} fill={light ? '#658076' : '#a5c2ad'} />)}
    <G transform="translate(74 63) scale(10)">
      {heartLayers.map((d, i) => <Path key={i} d={d} fill={inks[i]} />)}
    </G>
    <Path d="M256 37v185" stroke={line} strokeWidth={2} strokeDasharray="2 5" />
    <Label x={276} y={67} size={17} font="GeistPixelSquare" tracking={1} anchor="start" color={accent}>
      {weekdayLong.format(date).toUpperCase()}
    </Label>
    <Label x={273} y={155} size={99} font="GeistPixelSquare" anchor="start" color={ink}>{time}</Label>
    <Path d="M276 176h337" stroke={line} strokeWidth={2} />
    <Label x={276} y={208} size={16} font="GeistMono" anchor="start" color={ink}>
      {date.getFullYear()+'.'+pad(date.getMonth()+1)+'.'+pad(date.getDate())}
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
  Calendar: [288,219], 'World map': [27,246], Ribbon: [616,39], 'Pixel heart': [613,208],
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
          anchor={name === 'World map' ? 'start' : 'end'} color={accent}>{detail}</Label>
      </Svg>
    </View>}
    {name === 'Analog' && prefs.seconds && active && <SweepHand accent={accent} />}
  </View>;
});
