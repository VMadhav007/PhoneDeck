import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Text } from 'react-native-svg';

import { useTheme } from './ui';
import landRows from './clockMap';
import AnalogClockFace from './AnalogClockFace';

export const faceNames = ['Classic', 'World map', 'Analog', 'Flip', 'Seconds Ring'];
const pad = n => String(n).padStart(2, '0');

function Label({ x, y, size, color, anchor = 'middle', font = 'Geist', weight, tracking, children }) {
  const { colors: palette } = useTheme();
  return <Text x={x} y={y} fontSize={size} fill={color ?? palette.text} textAnchor={anchor} fontFamily={font}
    letterSpacing={tracking} fontWeight={weight}>{children}</Text>;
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
const Artwork = memo(function Artwork({ minute, military, accent, light, viewBox }) {
  const date = new Date(minute * 60000);
  const hour = military ? pad(date.getHours()) : String(date.getHours() % 12 || 12);
  return <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
    <World light={light} date={date} time={hour + ':' + pad(date.getMinutes())} accent={accent} />
  </Svg>;
});

export default memo(function ClockFace({ name, now, prefs, period, accent: selectedAccent, active, fullscreen }) {
  const light = useTheme().mode === 'light';
  if (name === 'Analog') {
    return <AnalogClockFace now={now} accent={selectedAccent ?? '#ff1616'} fullscreen={fullscreen}
      brightness={prefs.light} showSeconds={prefs.seconds} active={active} />;
  }
  const accent = selectedAccent ?? (light ? '#805006' : '#ffc35a');
  const detail = [prefs.seconds && pad(new Date(now).getSeconds()) + ' SEC', period].filter(Boolean).join('   ');
  const viewBox = fullscreen ? '16 8 628 244' : '0 0 660 260';
  return <View style={[StyleSheet.absoluteFill, { opacity: light ? 0.7 + 0.3 * prefs.light : prefs.light }]}>
    <Artwork light={light} minute={Math.floor(now / 60000)} military={prefs.military}
      accent={accent} viewBox={viewBox} />
    {!!detail && <View style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
        <Label x={27} y={246} size={12} tracking={1.6} font="GeistMono"
          anchor="start" color={accent}>{detail}</Label>
      </Svg>
    </View>}
  </View>;
});
