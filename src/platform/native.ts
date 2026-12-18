import { Capacitor } from '@capacitor/core';

/** APK içinde mi çalışıyoruz (tarayıcı değil)? */
export const isNative = (): boolean => Capacitor.isNativePlatform();
