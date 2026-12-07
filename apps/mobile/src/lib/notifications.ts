import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { DevicePlatform } from '@oms/shared';
import { mobileApiClient } from './mobileApi';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerForPushNotificationsAsync(): Promise<string | null> {
  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      return null;
    }

    const tokenData = await Notifications.getExpoPushTokenAsync();
    const token = tokenData.data;

    await mobileApiClient.registerDeviceToken({
      token,
      platform: Platform.OS === 'ios' ? DevicePlatform.IOS : DevicePlatform.ANDROID,
    });
    return token;
  } catch {
    return null;
  }
}
