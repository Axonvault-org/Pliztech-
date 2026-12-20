import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

export const SUPPORT_CHAT_MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export type SupportChatPickedFile = {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
};

function assertSize(size: number | undefined) {
  if (size == null || size <= SUPPORT_CHAT_MAX_ATTACHMENT_BYTES) return;
  throw new Error('File must be 5MB or smaller.');
}

export async function pickSupportChatImage(): Promise<SupportChatPickedFile | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Permission needed', 'Allow photo library access to attach an image.');
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.9,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  assertSize(asset.fileSize);
  const mimeType = asset.mimeType || 'image/jpeg';
  const name = asset.fileName || `photo-${Date.now()}.jpg`;
  return { uri: asset.uri, name, mimeType, size: asset.fileSize ?? 0 };
}

export async function pickSupportChatDocument(): Promise<SupportChatPickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/*',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  assertSize(asset.size);
  const mimeType = asset.mimeType || 'application/octet-stream';
  const name = asset.name || `document-${Date.now()}`;
  return { uri: asset.uri, name, mimeType, size: asset.size ?? 0 };
}

export function promptSupportChatAttachment(
  onPick: (file: SupportChatPickedFile) => void
): void {
  const chooseImage = () => {
    void pickSupportChatImage().then((file) => {
      if (file) onPick(file);
    });
  };
  const chooseDocument = () => {
    void pickSupportChatDocument().then((file) => {
      if (file) onPick(file);
    });
  };

  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: ['Cancel', 'Photo', 'Document (PDF or Word)'],
        cancelButtonIndex: 0,
      },
      (index) => {
        if (index === 1) chooseImage();
        if (index === 2) chooseDocument();
      }
    );
    return;
  }

  Alert.alert('Attach file', 'Images or PDF/Word documents up to 5MB.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Photo', onPress: chooseImage },
    { text: 'Document', onPress: chooseDocument },
  ]);
}