import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ProfilePictureViewerModal } from '@/components/profile/ProfilePictureViewerModal';
import { Text } from '@/components/Text';

export type RequesterAvatarProps = {
  size?: number;
  initial: string;
  avatarColor: string;
  avatarUrl?: string | null;
  /** When true, show neutral "?" avatar (anonymous requester). */
  maskAvatar?: boolean;
  /** Tap the circle to open full-screen photo preview (default on when a photo is shown). */
  previewPhoto?: boolean;
  previewLabel?: string;
};

/** React Native Image does not reliably render remote SVG (e.g. DiceBear svg). */
export function isRasterAvatarUrl(url: string | null | undefined): boolean {
  if (!url?.trim()) return false;
  const lower = url.trim().toLowerCase();
  if (lower.includes('.svg')) return false;
  if (lower.includes('/svg?')) return false;
  return lower.startsWith('http://') || lower.startsWith('https://');
}

/** Turn a profile photo or avatar URL into one React Native can display. */
export function avatarDisplayUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  let next = url.trim();
  if (next.includes('/svg?')) {
    next = `${next.replace('/svg?', '/png?')}&size=128`;
  } else if (next.toLowerCase().endsWith('.svg')) {
    next = next.replace(/\.svg$/i, '.png');
  }
  return isRasterAvatarUrl(next) ? next : null;
}

export function RequesterAvatar({
  size = 40,
  initial,
  avatarColor,
  avatarUrl,
  maskAvatar = false,
  previewPhoto = true,
  previewLabel,
}: RequesterAvatarProps) {
  const radius = size / 2;
  const [imageFailed, setImageFailed] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [avatarUrl]);

  const displayUrl = avatarDisplayUrl(avatarUrl);
  const canShowImage = !maskAvatar && Boolean(displayUrl) && !imageFailed;
  const canPreview = previewPhoto && canShowImage;

  const avatarBody = (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: maskAvatar ? '#9CA3AF' : avatarColor,
        },
      ]}
    >
      {canShowImage ? (
        <Image
          source={{ uri: displayUrl! }}
          style={{ width: size, height: size, borderRadius: radius }}
          contentFit="cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <Text
          style={[
            styles.avatarText,
            {
              fontSize: Math.round(size * (initial.length > 1 ? 0.32 : 0.4)),
            },
          ]}
        >
          {maskAvatar ? '?' : initial}
        </Text>
      )}
    </View>
  );

  return (
    <>
      {canPreview ? (
        <Pressable
          onPress={() => setPreviewOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={
            previewLabel ? `View ${previewLabel}'s profile photo` : 'View profile photo'
          }
          style={({ pressed }) => [pressed && styles.avatarPressed]}
        >
          {avatarBody}
        </Pressable>
      ) : (
        avatarBody
      )}

      <ProfilePictureViewerModal
        visible={previewOpen}
        imageUrl={canPreview ? displayUrl : null}
        title={previewLabel}
        onClose={() => setPreviewOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarPressed: {
    opacity: 0.88,
  },
  avatarText: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
