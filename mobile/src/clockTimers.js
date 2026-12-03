export const minuteMs = 60_000;
const pad = value => String(value).padStart(2, '0');

export const pomodoroDefaults = { focus: 25, short: 5, long: 15, interval: 4 };
export const phaseLabels = { focus: 'Focus', short: 'Short break', long: 'Long break' };

export function phaseDuration(pomodoro) {
  return pomodoro.settings[pomodoro.phase] * minuteMs;
}

export function resetPomodoro(settings = pomodoroDefaults) {
  return { settings, phase: 'focus', completed: 0, remaining: settings.focus * minuteMs, deadline: null };
}

export function nextPomodoro(pomodoro, finished) {
  const focused = pomodoro.phase === 'focus';
  const completed = pomodoro.completed + Number(focused && finished);
  const longBreak = focused && finished && completed % pomodoro.settings.interval === 0;
  const phase = focused ? (longBreak ? 'long' : 'short') : 'focus';
  return { ...pomodoro, phase, completed, deadline: null, remaining: pomodoro.settings[phase] * minuteMs };
}

export function timeLeft(pomodoro, now) {
  return pomodoro.deadline === null ? pomodoro.remaining : Math.max(0, pomodoro.deadline - now);
}

export function nextAlarmTime(hours, minutes, now) {
  if (!/^\d{1,2}$/.test(hours) || !/^\d{1,2}$/.test(minutes) || Number(hours) > 23 || Number(minutes) > 59) {
    return null;
  }
  const date = new Date(now);
  date.setHours(Number(hours), Number(minutes), 0, 0);
  if (date.getTime() <= now) {
    date.setTime(now);
    date.setDate(date.getDate() + 1);
    date.setHours(Number(hours), Number(minutes), 0, 0);
  }
  return date.getTime();
}

export function stopwatchTime(ms) {
  const seconds = Math.floor(ms / 1000);
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}.${pad(Math.floor(ms % 1000 / 10))}`;
}
