import * as LocalAuthentication from 'expo-local-authentication';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { mobileApi } from '../src/lib/mobileApi';
import { useMobileAuthStore } from '../src/store/mobileAuthStore';

export default function LoginScreen() {
  const router = useRouter();
  const { setSession, biometricEnabled, user } = useMobileAuthStore();
  const [email, setEmail] = useState('admin@oms.company');
  const [password, setPassword] = useState('Password123!');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    try {
      const res = await mobileApi.login({
        email: email.trim(),
        password,
        deviceInfo: 'expo-mobile',
      });
      if (res.data.user && res.data.accessToken) {
        await setSession(res.data.user, res.data.accessToken, res.data.refreshToken);
        router.replace('/(tabs)');
      }
    } catch (err) {
      Alert.alert('Login failed', (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleBiometric = async () => {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) {
      Alert.alert('Unavailable', 'Biometric authentication is not available on this device.');
      return;
    }
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock OMS Workspace',
    });
    if (result.success && user) {
      router.replace('/(tabs)');
    }
  };

  return (
    <View className="flex-1 justify-center bg-slate-50 px-6 dark:bg-slate-950">
      <View className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <Text className="text-2xl font-bold text-slate-900 dark:text-white">OMS Mobile</Text>
        <Text className="mt-1 text-sm text-slate-500">
          Sign in to track tasks and deadlines live
        </Text>

        <Text className="mt-5 text-xs font-semibold text-slate-600 dark:text-slate-300">Email</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          className="mt-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm dark:border-slate-700 dark:text-white"
        />

        <Text className="mt-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Password
        </Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          className="mt-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm dark:border-slate-700 dark:text-white"
        />

        <Pressable
          onPress={handleLogin}
          disabled={loading}
          className="mt-5 items-center rounded-xl bg-blue-600 py-3"
        >
          <Text className="font-semibold text-white">
            {loading ? 'Signing in...' : 'Sign In'}
          </Text>
        </Pressable>

        {biometricEnabled && user && (
          <Pressable
            onPress={handleBiometric}
            className="mt-3 items-center rounded-xl border border-slate-300 py-2.5 dark:border-slate-700"
          >
            <Text className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Unlock with Biometrics
            </Text>
          </Pressable>
        )}

        <View className="mt-5 flex-row justify-between">
          <Pressable onPress={() => setEmail('admin@oms.company')}>
            <Text className="text-xs font-semibold text-blue-600">Admin Demo</Text>
          </Pressable>
          <Pressable onPress={() => setEmail('priya.sharma@oms.company')}>
            <Text className="text-xs font-semibold text-blue-600">Employee Demo</Text>
          </Pressable>
          <Pressable onPress={() => setEmail('kabir.intern@oms.company')}>
            <Text className="text-xs font-semibold text-blue-600">Intern Demo</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
