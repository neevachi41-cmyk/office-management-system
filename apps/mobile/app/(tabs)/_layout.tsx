import { Tabs } from 'expo-router';
import { Role } from '@oms/shared';
import { useMobileAuthStore } from '../../src/store/mobileAuthStore';

export default function TabsLayout() {
  const user = useMobileAuthStore((s) => s.user);
  const showTeam = user?.role === Role.ADMIN || user?.role === Role.EMPLOYEE;

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        tabBarActiveTintColor: '#2563eb',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Dashboard' }} />
      <Tabs.Screen name="tasks" options={{ title: 'Tasks' }} />
      <Tabs.Screen
        name="team"
        options={{
          title: 'Team',
          href: showTeam ? '/(tabs)/team' : null,
        }}
      />
      <Tabs.Screen name="notifications" options={{ title: 'Alerts' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
