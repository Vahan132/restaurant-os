import { Image, type ImageStyle, type StyleProp } from 'react-native';

const LOGO = require('../../assets/logo-horizontal.png') as number;
const RATIO = 2000 / 352; // artrestos-logo-horizontal-dark (logo kit v1)

/** Horizontal ArtRestOS logo for dark backgrounds. */
export function BrandLogo({ height = 28, style }: { height?: number; style?: StyleProp<ImageStyle> }) {
  return (
    <Image
      source={LOGO}
      accessibilityRole="image"
      accessibilityLabel="ArtRestOS"
      style={[{ height, width: height * RATIO }, style]}
      resizeMode="contain"
    />
  );
}
