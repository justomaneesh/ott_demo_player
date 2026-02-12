import React from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { colors } from '../theme/colors';
import type { VideoItem } from '../types/video';

type Props = {
  videos: VideoItem[];
  onSelect: (video: VideoItem) => void;
};

export function HomeScreen({ videos, onSelect }: Props) {
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.brand}>NETFLIX</Text>
        <Text style={styles.headerSubtitle}>OTT Demo Player</Text>
      </View>

      <FlatList
        data={videos}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }: ListRenderItemInfo<VideoItem>) => (
          <Pressable
            onPress={() => onSelect(item)}
            style={({ pressed }) => [
              styles.card,
              pressed ? styles.cardPressed : null,
            ]}>
            <View style={styles.cardThumb} />
            <View style={styles.cardText}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {item.title}
              </Text>
              {!!item.subtitle && (
                <Text style={styles.cardSubtitle} numberOfLines={1}>
                  {item.subtitle}
                </Text>
              )}
              <Text style={styles.cardMeta}>{item.type.toUpperCase()}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 12,
  },
  brand: {
    color: colors.red,
    fontWeight: '900',
    letterSpacing: 2.5,
    fontSize: 22,
  },
  headerSubtitle: {
    marginTop: 6,
    color: colors.textMuted,
    fontSize: 13,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 12,
  },
  card: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
  },
  cardPressed: {
    opacity: 0.85,
  },
  cardThumb: {
    width: 96,
    height: 54,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  cardText: {
    flex: 1,
    justifyContent: 'center',
  },
  cardTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  cardSubtitle: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 12,
  },
  cardMeta: {
    marginTop: 6,
    color: 'rgba(255,255,255,0.6)',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
});

