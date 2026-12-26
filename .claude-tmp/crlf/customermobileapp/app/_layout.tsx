import '../global.css';
import { hydrateStoredLocale } from '@/i18n'; // side-effect: initialize i18next before any screen renders
import { loadContentOverrides } from '@/i18n/content-overrides';

import { useEffect } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Stack, usePathname, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient } from '@/api/query-client';
import { useAuthStore } from '@/store/auth';
import { hydrateSession } from '@/auth/session';
import { colors } from '@/theme/theme';
import { API_BASE_URL } from '@/config';
import { addBreadcrumb, initMonitor, reportError } from '@/lib/monitor';

// MONITOR-1: crashes, failed API calls and the user's last steps → Platform Admin → Monitoring.
initMonitor({
  source: 'customer-app',
  appVersion: Constants.expoConfig?.version,
  getApiBase: () => API_BASE_URL,
});

/** MONITOR-1: expo-router shows this (instead of a dead app) when a screen crashes. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    reportError(error, { type: 'render-crash', level: 'ERROR' });
  }, [error]);
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 24,
      }}
    >
      <Text style={{ fontSize: 18, fontWeight: '700' }}>
        Ինչ-որ բան սխալ գնաց
      </Text>
      <Text style={{ opacity: 0.7, textAlign: 'center' }}>
        Что-то пошло не так · Something went wrong. The problem was reported automatically.
      </Text>
      <Pressable
        onPress={() => void retry()}
        style={{
          marginTop: 8,
          paddingHorizontal: 20,
          paddingVertical: 10,
          borderRadius: 10,
          borderWidth: 1,
        }}
      >
        <Text style={{ fontWeight: '600' }}>Try again</Text>
      </Pressable>
    </View>
  );
}

/**
 * Root layout: wraps the whole router tree in the SafeArea, React Query, and (via the
 * import side-effect above) i18n providers. On launch it hydrates the session (stored
 * refresh → silent restore, or clean anon) behind a brief splash. Light status bar.
 */
export default function RootLayout() {
  // MONITOR-1: screen changes as breadcrumbs for crash reports.
  const pathname = usePathname();
  useEffect(() => {
    addBreadcrumb('navigate', pathname);
  }, [pathname]);

  const status = useAuthStore((s) => s.status);

  useEffect(() => {
    void hydrateSession();
    // LOCALE-2D: apply the persisted guest language over the device-derived seed.
    void hydrateStoredLocale();
    // CONTENT-2: texts edited in Platform Admin → Content (bundled text if offline).
    void loadContentOverrides();
  }, []);

  if (status === 'loading') {
    return (
      <View className="flex-1 items-center justify-center bg-bg">
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="restaurant/[branchId]" />
          {/* Native branch menu (ORDER-3): list + read-only item detail. */}
          <Stack.Screen name="menu/[branchId]/index" />
          <Stack.Screen name="menu/[branchId]/[itemId]" />
          {/* ORDER-4 app ordering: table-QR scanner, cart review, order receipt. */}
          <Stack.Screen name="scan" />
          <Stack.Screen name="cart" />
          <Stack.Screen name="order/[orderId]" />
          {/* Filters = bottom sheet via modal route; login stub = dimmed bottom sheet. */}
          <Stack.Screen name="filters" options={{ presentation: 'modal' }} />
          <Stack.Screen
            name="login"
            options={{ presentation: 'transparentModal', animation: 'fade' }}
          />
          {/* Booking sheet = dimmed bottom sheet over the detail screen. */}
          <Stack.Screen
            name="booking"
            options={{ presentation: 'transparentModal', animation: 'fade' }}
          />
        </Stack>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
