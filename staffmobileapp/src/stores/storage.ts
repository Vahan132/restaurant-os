import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createJSONStorage, type StateStorage } from 'zustand/middleware';

/** Plain persisted state (branch, endpoint, station, language). */
export const asyncJSONStorage = createJSONStorage(() => AsyncStorage);

/**
 * Keychain / Keystore backed storage for secrets (session tokens). SecureStore
 * keys allow only [A-Za-z0-9._-]; zustand keys here are chosen to comply.
 * Falls back to AsyncStorage on web (dev only).
 */
const secureStateStorage: StateStorage = {
  getItem: (name) =>
    Platform.OS === 'web' ? AsyncStorage.getItem(name) : SecureStore.getItemAsync(name),
  setItem: (name, value) =>
    Platform.OS === 'web'
      ? AsyncStorage.setItem(name, value)
      : SecureStore.setItemAsync(name, value),
  removeItem: (name) =>
    Platform.OS === 'web' ? AsyncStorage.removeItem(name) : SecureStore.deleteItemAsync(name),
};

export const secureJSONStorage = createJSONStorage(() => secureStateStorage);

export const secure = secureStateStorage;
