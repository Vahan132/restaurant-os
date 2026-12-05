import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { queryClient } from '@/lib/queryClient';
import { ToastHost } from '@/lib/toast';
import { AppGate } from '@/components/gates/AppGate';
import { colors } from '@/theme';
import { loadContentOverrides } from '@/i18n/content-store';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  useEffect(() => {
    const id = setTimeout(() => SplashScreen.hideAsync().catch(() => undefined), 300);
    return () => clearTimeout(id);
  }, []);

  // CONTENT-2: texts edited in Platform Admin → Content (saved for offline use).
  useEffect(() => {
    void loadContentOverrides();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="light" />
          <AppGate>
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: colors.surface },
                headerTintColor: colors.text,
                headerTitleStyle: { fontWeight: '700' },
                contentStyle: { backgroundColor: colors.bg },
                headerBackButtonDisplayMode: 'minimal',
              }}
            >
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="(pos)" options={{ headerShown: false }} />
              <Stack.Screen name="kitchen" options={{ headerShown: false }} />
            </Stack>
          </AppGate>
          <ToastHost />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
