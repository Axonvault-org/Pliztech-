import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Component, createElement, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TurboModuleRegistry,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/Text';
import { docxToParagraphs } from '@/lib/chat/docx-text';

export type ChatAttachmentPreview = {
  kind: 'image' | 'document';
  fileName: string;
  mimeType: string;
  url: string;
};

type ChatAttachmentViewerProps = {
  attachment: ChatAttachmentPreview | null;
  onClose: () => void;
};

type PdfWebViewProps = {
  source: { html: string };
  style?: ViewStyle;
  originWhitelist?: string[];
  javaScriptEnabled?: boolean;
  domStorageEnabled?: boolean;
  allowFileAccess?: boolean;
  setSupportMultipleWindows?: boolean;
};

let pdfWebView: ((props: PdfWebViewProps) => ReactNode) | null | undefined;

/** The current dev client may not include the native PDF view. Skip it instead of crashing chat. */
function getPdfWebView(): ((props: PdfWebViewProps) => ReactNode) | null {
  if (pdfWebView !== undefined) return pdfWebView;
  if (Platform.OS === 'web' || TurboModuleRegistry.get('RNCWebViewModule') == null) {
    pdfWebView = null;
    return null;
  }
  try {
    const WebView = require('react-native-webview').WebView as (props: PdfWebViewProps) => ReactNode;
    pdfWebView = WebView;
  } catch {
    pdfWebView = null;
  }
  return pdfWebView;
}

function isImageAttachment(attachment: ChatAttachmentPreview): boolean {
  return attachment.kind === 'image' || attachment.mimeType.startsWith('image/');
}

function isPdfAttachment(attachment: ChatAttachmentPreview): boolean {
  return (
    attachment.mimeType === 'application/pdf' || attachment.fileName.toLowerCase().endsWith('.pdf')
  );
}

function isDocxAttachment(attachment: ChatAttachmentPreview): boolean {
  return (
    attachment.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    attachment.fileName.toLowerCase().endsWith('.docx')
  );
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return globalThis.btoa(binary);
}

function pdfViewerHtml(base64: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=4" />
<style>
  html, body { margin: 0; background: #f8f9fb; }
  canvas { display: block; width: 100%; height: auto; margin: 0 auto 12px; background: #fff; }
  #status { color: #334155; font: 15px -apple-system, BlinkMacSystemFont, sans-serif; padding: 28px 20px; text-align: center; }
</style>
</head>
<body>
<div id="status">Opening document…</div>
<div id="pages"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
<script>
  const b64 = ${JSON.stringify(base64)};
  function b64ToBytes(value) {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  const status = document.getElementById('status');
  if (!window.pdfjsLib) {
    status.textContent = 'Could not open this document.';
  } else {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    pdfjsLib.getDocument({ data: b64ToBytes(b64) }).promise.then(async (pdf) => {
      status.remove();
      const root = document.getElementById('pages');
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1.6 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        root.appendChild(canvas);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      }
    }).catch(() => {
      status.textContent = 'Could not open this document.';
    });
  }
</script>
</body>
</html>`;
}

async function loadBytes(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load this file.');
  return response.arrayBuffer();
}

class PreviewBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function previewUnavailable(message: string) {
  return (
    <View style={styles.centerState}>
      <Ionicons name="document-text-outline" size={32} color="#64748B" />
      <Text style={styles.centerText}>{message}</Text>
    </View>
  );
}

function ViewerHeader({
  title,
  onClose,
  light,
}: {
  title: string;
  onClose: () => void;
  light?: boolean;
}) {
  return (
    <View style={styles.header}>
      <Text style={[styles.title, light && styles.titleLight]} numberOfLines={1}>
        {title}
      </Text>
      <Pressable
        style={styles.closeButton}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close attachment"
        hitSlop={8}
      >
        <Ionicons name="close" size={24} color={light ? '#FFFFFF' : '#0F172A'} />
      </Pressable>
    </View>
  );
}

function DocumentPages({ attachment }: { attachment: ChatAttachmentPreview }) {
  const isPdf = isPdfAttachment(attachment);
  const isDocx = isDocxAttachment(attachment);
  const [paragraphs, setParagraphs] = useState<string[] | null>(null);
  const [pdfHtml, setPdfHtml] = useState<string | null>(null);
  const [webPdfUrl, setWebPdfUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const needsFetch = isDocx || isPdf;
  const [loading, setLoading] = useState(needsFetch);

  useEffect(() => {
    if (!needsFetch) return;
    let cancelled = false;
    let objectUrl: string | null = null;

    const load = async () => {
      try {
        const bytes = await loadBytes(attachment.url);
        if (cancelled) return;
        if (isDocx) {
          setParagraphs(await docxToParagraphs(bytes));
          return;
        }
        if (Platform.OS === 'web') {
          objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
          setWebPdfUrl(objectUrl);
          return;
        }
        setPdfHtml(pdfViewerHtml(arrayBufferToBase64(bytes)));
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Could not open this document.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.url, isDocx, needsFetch]);

  if (!isPdf && !isDocx) {
    return (
      <View style={styles.centerState}>
        <Ionicons name="document-text-outline" size={32} color="#64748B" />
        <Text style={styles.centerText}>Preview is available for photos, PDFs, and DOCX files.</Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator size="large" color="#2B8AEB" />
        <Text style={styles.centerText}>Opening document…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centerState}>
        <Ionicons name="alert-circle-outline" size={32} color="#B91C1C" />
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  if (isDocx && paragraphs) {
    return (
      <ScrollView contentContainerStyle={styles.docxPage} showsVerticalScrollIndicator>
        {paragraphs.map((paragraph, index) => (
          <Text key={`${index}-${paragraph.slice(0, 24)}`} style={styles.docxParagraph}>
            {paragraph}
          </Text>
        ))}
      </ScrollView>
    );
  }

  if (Platform.OS === 'web' && webPdfUrl) {
    return createElement('iframe', {
      src: webPdfUrl,
      title: attachment.fileName,
      style: { flex: 1, width: '100%', height: '100%', border: '0', backgroundColor: '#FFFFFF' },
    });
  }

  if (pdfHtml) {
    const PdfView = getPdfWebView();
    if (!PdfView) return previewUnavailable('Rebuild the app to preview PDFs here.');
    return (
      <PreviewBoundary fallback={previewUnavailable('Rebuild the app to preview PDFs here.')}>
        <PdfView
          source={{ html: pdfHtml }}
          style={styles.webView}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          allowFileAccess
          setSupportMultipleWindows={false}
        />
      </PreviewBoundary>
    );
  }

  return null;
}

export function ChatAttachmentViewer({ attachment, onClose }: ChatAttachmentViewerProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const image = attachment && isImageAttachment(attachment);

  return (
    <Modal
      visible={attachment != null}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View
        style={[
          styles.screen,
          image ? styles.imageScreen : styles.documentScreen,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        {attachment ? (
          <ViewerHeader title={attachment.fileName} onClose={onClose} light={Boolean(image)} />
        ) : null}
        {attachment && image ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.imageScroll}
            maximumZoomScale={4}
            minimumZoomScale={1}
            centerContent
            showsVerticalScrollIndicator={false}
          >
            <Image
              source={{ uri: attachment.url }}
              style={{ width, height: Math.max(240, height - insets.top - insets.bottom - 64) }}
              contentFit="contain"
              accessibilityLabel={attachment.fileName}
            />
          </ScrollView>
        ) : null}
        {attachment && !image ? <DocumentPages attachment={attachment} /> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  imageScreen: {
    backgroundColor: '#0B1220',
  },
  documentScreen: {
    backgroundColor: '#FFFFFF',
  },
  flex: {
    flex: 1,
  },
  header: {
    minHeight: 52,
    paddingHorizontal: 8,
    paddingLeft: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
  },
  titleLight: {
    color: '#FFFFFF',
  },
  closeButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageScroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webView: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 28,
  },
  centerText: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    color: '#64748B',
  },
  errorText: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    color: '#B91C1C',
  },
  docxPage: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 32,
    gap: 14,
  },
  docxParagraph: {
    fontSize: 16,
    lineHeight: 24,
    color: '#0F172A',
  },
});
