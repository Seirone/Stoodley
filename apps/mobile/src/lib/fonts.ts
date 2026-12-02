import { Baloo2_800ExtraBold } from '@expo-google-fonts/baloo-2';
import {
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Feather } from '@expo/vector-icons';

/** Everything the root layout loads before hiding the splash screen. Keys match theme.fonts. */
export const fontAssets = {
  Baloo2_800ExtraBold,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  ...Feather.font,
};
