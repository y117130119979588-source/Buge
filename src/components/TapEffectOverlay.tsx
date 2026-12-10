import React, { useCallback, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext.tsx';
import type { ThemeId } from '../theme/palette.ts';

interface ParticleSpec {
  id: string;
  angle: number;
  distance: number;
  glyph: string;
  color: string;
  size: number;
  spin: number;
}

interface BurstItem {
  id: string;
  x: number;
  y: number;
  ringColor: string;
  particles: ParticleSpec[];
  anim: Animated.Value;
}

const THEME_EFFECT_STYLES: Record<
  ThemeId,
  { ring: string; glyphs: string[]; colors: string[] }
> = {
  aurora: {
    ring: '#6366F1',
    glyphs: ['✦', '✧', '·', '⋆'],
    colors: ['#4F46E5', '#818CF8', '#38BDF8', '#A855F7'],
  },
  sakura: {
    ring: '#F472B6',
    glyphs: ['🌸', '✿', '❀', '✦'],
    colors: ['#EC4899', '#F472B6', '#FB7185', '#FBCFE8'],
  },
  matcha: {
    ring: '#22C55E',
    glyphs: ['🍃', '✦', '✽', '·'],
    colors: ['#15803D', '#22C55E', '#34D399', '#86EFAC'],
  },
  midnight: {
    ring: '#38BDF8',
    glyphs: ['✧', '✦', '⋆', '✺'],
    colors: ['#818CF8', '#38BDF8', '#2DD4BF', '#C084FC'],
  },
};

export function TapEffectOverlay({ children }: { children: React.ReactNode }) {
  const { themeId, tapEffectEnabled } = useTheme();
  const [bursts, setBursts] = useState<BurstItem[]>([]);
  const containerOffsetRef = useRef({ x: 0, y: 0 });
  const lastSpawnAtRef = useRef(0);

  const spawnBurst = useCallback(
    (x: number, y: number) => {
      if (!tapEffectEnabled) return;
      const now = Date.now();
      // Gentle throttle so rapid scrolling/taps stay silky 60fps
      if (now - lastSpawnAtRef.current < 90) return;
      lastSpawnAtRef.current = now;

      const palette = THEME_EFFECT_STYLES[themeId] ?? THEME_EFFECT_STYLES.aurora;
      const count = 6;
      const particles: ParticleSpec[] = Array.from({ length: count }, (_, idx) => {
        const baseAngle = (Math.PI * 2 * idx) / count;
        const jitter = (Math.random() - 0.5) * 0.45;
        return {
          id: `p_${idx}`,
          angle: baseAngle + jitter,
          distance: 26 + Math.random() * 22,
          glyph: palette.glyphs[idx % palette.glyphs.length],
          color: palette.colors[idx % palette.colors.length],
          size: 10 + Math.floor(Math.random() * 6),
          spin: (Math.random() > 0.5 ? 1 : -1) * (45 + Math.random() * 90),
        };
      });

      const anim = new Animated.Value(0);
      const id = `burst_${now}_${Math.random().toString(36).slice(2, 6)}`;
      const item: BurstItem = {
        id,
        x,
        y,
        ringColor: palette.ring,
        particles,
        anim,
      };

      setBursts((prev) => [...prev.slice(-4), item]);

      Animated.timing(anim, {
        toValue: 1,
        duration: 560,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        setBursts((prev) => prev.filter((b) => b.id !== id));
      });
    },
    [tapEffectEnabled, themeId]
  );

  const handleTouchStart = useCallback(
    (e: GestureResponderEvent) => {
      if (!tapEffectEnabled) return;
      const { pageX, pageY } = e.nativeEvent;
      spawnBurst(
        pageX - containerOffsetRef.current.x,
        pageY - containerOffsetRef.current.y
      );
    },
    [spawnBurst, tapEffectEnabled]
  );

  return (
    <View
      style={styles.root}
      onTouchStart={handleTouchStart}
      onLayout={(e) => {
        containerOffsetRef.current = {
          x: e.nativeEvent.layout.x,
          y: e.nativeEvent.layout.y,
        };
      }}
    >
      {children}

      {tapEffectEnabled && bursts.length > 0 ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {bursts.map((burst) => {
            const ringScale = burst.anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0.25, 2.3],
            });
            const ringOpacity = burst.anim.interpolate({
              inputRange: [0, 0.2, 1],
              outputRange: [0.55, 0.35, 0],
            });

            return (
              <View
                key={burst.id}
                style={[
                  styles.burstAnchor,
                  { left: burst.x, top: burst.y },
                ]}
              >
                <Animated.View
                  style={[
                    styles.rippleRing,
                    {
                      borderColor: burst.ringColor,
                      opacity: ringOpacity,
                      transform: [{ scale: ringScale }],
                    },
                  ]}
                />

                {burst.particles.map((p) => {
                  const tx = burst.anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, Math.cos(p.angle) * p.distance],
                  });
                  const ty = burst.anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, Math.sin(p.angle) * p.distance - 8],
                  });
                  const scale = burst.anim.interpolate({
                    inputRange: [0, 0.25, 1],
                    outputRange: [0.4, 1.15, 0.25],
                  });
                  const opacity = burst.anim.interpolate({
                    inputRange: [0, 0.2, 0.85, 1],
                    outputRange: [0.95, 1, 0.6, 0],
                  });
                  const rotate = burst.anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0deg', `${Math.round(p.spin)}deg`],
                  });

                  return (
                    <Animated.View
                      key={p.id}
                      style={[
                        styles.particleWrap,
                        {
                          opacity,
                          transform: [
                            { translateX: tx },
                            { translateY: ty },
                            { scale },
                            { rotate },
                          ],
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: p.size,
                          color: p.color,
                          fontWeight: '800',
                        }}
                      >
                        {p.glyph}
                      </Text>
                    </Animated.View>
                  );
                })}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  burstAnchor: {
    position: 'absolute',
    width: 0,
    height: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rippleRing: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
  },
  particleWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
