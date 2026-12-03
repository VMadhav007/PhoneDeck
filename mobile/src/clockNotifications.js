import * as Notifications from 'expo-notifications';

const channelId = 'phonedeck-clock';
export const alarmNotification = 'phonedeck-clock-alarm';
export const pomodoroNotification = 'phonedeck-clock-pomodoro';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function allowClockNotices() {
  try {
    const channel = await Notifications.setNotificationChannelAsync(channelId, {
      name: 'Clock alarms and timers',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 250, 150, 250],
    });
    if (channel?.importance === Notifications.AndroidImportance.NONE) return false;
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
    return permission.granted;
  } catch {
    return false;
  }
}

export async function scheduleClockNotice(identifier, title, body, date) {
  if (date <= Date.now()) return false;
  try {
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: { title, body, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId,
        delivery: identifier === alarmNotification ? 'alarmClock' : 'bestEffort' },
    });
    return true;
  } catch {
    return false;
  }
}

export async function clearClockNotice(identifier) {
  await Notifications.cancelScheduledNotificationAsync(identifier);
  await Notifications.dismissNotificationAsync(identifier).catch(() => {});
}
