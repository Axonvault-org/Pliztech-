import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
    TextInput,
    View,
} from 'react-native';

import { DonationTermsConsent } from '@/components/compliance/DonationTermsConsent';
import {
  ModerationStatusBadge,
  moderationOwnerMessage,
  moderationStatusFromBeg,
} from '@/components/compliance/ModerationStatusBadge';
import { DonationThankYouModal } from '@/components/donation/DonationThankYouModal';
import { BegEvidenceViewerModal } from '@/components/evidence/BegEvidenceViewerModal';
import { CTAButton } from '@/components/CTAButton';
import { Text } from '@/components/Text';

import { ProgressBar } from '@/components/ProgressBar';
import { AmountChip } from '@/components/request/AmountChip';
import { RequestDetailHeader } from '@/components/request/RequestDetailHeader';
import { FulfillRequestSheet } from '@/components/activity/FulfillRequestSheet';
import { CancelRequestDialog, CancelWithDonationsDialog } from '@/components/request/CancelRequestDialog';
import { OwnerRequestDetail } from '@/components/request/OwnerRequestDetail';
import { RequestOwnerActions } from '@/components/request/RequestOwnerActions';
import { canUserShareRequest, shareRequestLink } from '@/lib/beg/request-share';
import { SharedRequestPage } from '@/components/request/SharedRequestPage';
import ClockIcon from '@/assets/icons/donor-request/clock.svg';
import CommentsIcon from '@/assets/icons/donor-request/comments.svg';
import EyeIcon from '@/assets/icons/donor-request/eye.svg';
import DonorShareIcon from '@/assets/icons/donor-request/share.svg';
import PhotoIcon from '@/assets/icons/owner-request/photo.svg';
import ViewIcon from '@/assets/icons/owner-request/view.svg';
import { RequestCommentsThread } from '@/components/request/RequestCommentsThread';
import { RequestDonorList } from '@/components/request/RequestDonorList';
import { ProfileAvatarRing } from '@/components/profile/ProfileAvatarRing';
import { RequesterAvatar } from '@/components/request/RequesterAvatar';
import { MemberProfileModal } from '@/components/profile/MemberProfileModal';
import { ReportContentSheet, type ReportTarget } from '@/components/safety/ReportContentSheet';
import { IdentityVerifiedBadge } from '@/components/safety/IdentityVerifiedBadge';
import { Screen } from '@/components/Screen';
import { REQUEST_CATEGORIES } from '@/constants/categories';
import { requestReactionChoices } from '@/lib/beg/request-reactions';
import {
  begFeedItemToRequestDetail,
  cancelOwnBeg,
  deleteOwnBeg,
  fulfillOwnBeg,
  recordSharedRequestView,
  type FulfillReason,
} from '@/lib/api/beg';
import { getShareVisitorId, shareReferrerHost } from '@/lib/share/visitor';
import {
  cancelDonationByReference,
  initializeDonation,
  verifyDonationByReference,
  waitForDonationVerification,
  type CancelDonationApiResult,
} from '@/lib/api/donations';
import {
  deleteBegEvidence,
  evidenceFileFromImageAsset,
  getBegEvidence,
  uploadBegEvidence,
  updateEvidenceSensitivity,
  type BegEvidenceItem,
} from '@/lib/api/evidence';
import { reportBeg } from '@/lib/api/reports';
import { toggleReaction } from '@/lib/api/reactions';
import { formatPlizApiErrorForUser, PlizApiError } from '@/lib/api/types';
import { getPaymentDonationCallbackUrl, getPaymentWebCallbackUrl } from '@/lib/donation/payment-callback-url';
import {
  clearPendingDonationThankYou,
  savePendingDonationThankYou,
} from '@/lib/donation/pending-thank-you';
import {
  clearPendingPaymentCheckout,
  savePendingPaymentCheckout,
} from '@/lib/donation/pending-payment-checkout';
import {
  markPaymentCheckoutActive,
  markPaymentCheckoutInactive,
} from '@/lib/donation/payment-return-session';
import { useCurrentUser } from '@/contexts/CurrentUserContext';
import * as ImagePicker from 'expo-image-picker';
import { openPaymentCheckout } from '@/lib/utils/open-payment-checkout';
import { withUnauthorizedRecovery } from '@/lib/auth/session-expired';
import {
  useBegDetailQuery,
  useBegDonationsQuery,
  useBegReactionsQuery,
} from '@/hooks/queries/useBegDetailQueries';
import { useRequestSafetyActions } from '@/hooks/useRequestSafetyActions';
import { buildRequestCardSafetyMenu } from '@/components/request/request-card-safety';
import { getAccessToken } from '@/lib/auth/access-token';
import { queryKeys } from '@/lib/query/query-keys';
import { digitsOnly, formatAmountInput } from '@/lib/money/input-format';
import {
  isBegActiveForWithdrawNow,
  isBegWithdrawable,
} from '@/lib/beg/withdrawable';
import {
  getUserWithdrawals,
  latestWithdrawalForBeg,
  type WithdrawalApiItem,
} from '@/lib/api/withdrawals';
import {
  getPlatformFee,
  getRequestReceives,
  getVatOnPlatformFee,
  PLATFORM_FEE_PERCENT,
  VAT_ON_PLATFORM_FEE_PERCENT,
} from '@/lib/types/requests';

import {
  defaultDonationSelection,
  DONATION_AMOUNT_OPTIONS,
  MAX_DONATION_AMOUNT,
  MIN_DONATION_AMOUNT,
} from '@/lib/donation/amount-options';

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString()}`;
}

/** Wide readable column on tablet / web; full width on phones. */
const REQUEST_DETAIL_MAX_WIDTH = 960;

function RequesterIdentity({
  name,
  categoryIcon,
  categoryLabel,
  timeAgo,
  isOwnerKycVerified,
}: {
  name: string;
  categoryIcon: keyof typeof Ionicons.glyphMap;
  categoryLabel: string;
  timeAgo: string;
  isOwnerKycVerified: boolean;
}) {
  return (
    <View style={styles.requesterInfo}>
      <View style={styles.nameRow}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        {isOwnerKycVerified ? <IdentityVerifiedBadge /> : null}
      </View>
      <View style={styles.metaRow}>
        <Ionicons name={categoryIcon} size={16} color="#64748B" />
        <Text style={styles.meta} numberOfLines={1}>
          {categoryLabel} · {timeAgo}
        </Text>
      </View>
    </View>
  );
}

function RequestDetailScreen() {
  const queryClient = useQueryClient();
  const { user, signOut } = useCurrentUser();
  const {
    hiddenBegIds,
    blockedUserIds,
    toggleHidden,
    toggleBlocked,
    runFlag,
    defaultOnBlocked,
  } = useRequestSafetyActions();
  const anonymousModeEnabled = user?.profile?.isAnonymous ?? false;
  const params = useLocalSearchParams<{
    id: string;
    donate?: string;
    restoreAmount?: string;
    restoreShowName?: string;
  }>();
  const id = typeof params.id === 'string' ? params.id : params.id?.[0];
  const donateIntent = params.donate === '1' || params.donate === 'true';

  const scrollRef = useRef<ScrollView>(null);
  const pageContentRef = useRef<View>(null);
  const donationAnchorRef = useRef<View>(null);
  const commentsAnchorRef = useRef<View>(null);
  const pendingDonateScroll = useRef(false);
  const [donorCommentCount, setDonorCommentCount] = useState(0);

  const begDetailQuery = useBegDetailQuery(id);
  const refetchBegDetail = begDetailQuery.refetch;
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      void refetchBegDetail();
    }, [id, refetchBegDetail])
  );
  const request = useMemo(
    () =>
      begDetailQuery.data ? begFeedItemToRequestDetail(begDetailQuery.data) : null,
    [begDetailQuery.data]
  );
  const loading = begDetailQuery.isLoading && !begDetailQuery.data;
  const requestUnavailable =
    begDetailQuery.error instanceof PlizApiError && begDetailQuery.error.status === 410;
  const error =
    begDetailQuery.isError && !begDetailQuery.data
      ? requestUnavailable
        ? 'This request is no longer available.'
        : formatPlizApiErrorForUser(begDetailQuery.error)
      : null;

  const isOwnerViewer = Boolean(
    request?.ownerUserId && user?.id && user.id === request.ownerUserId
  );
  const begDonationsQuery = useBegDonationsQuery(id, { enabled: isOwnerViewer });
  const begDonations = begDonationsQuery.data?.donations ?? [];
  const donorTotal = begDonationsQuery.data?.pagination.total ?? 0;
  const donorsLoading = begDonationsQuery.isLoading;
  const reactionsQuery = useBegReactionsQuery(id, signOut);
  const reactions = reactionsQuery.data ?? null;
  const [reactionBusy, setReactionBusy] = useState<string | null>(null);
  const [profileModalUserId, setProfileModalUserId] = useState<string | null>(null);
  const [ownerWithdrawal, setOwnerWithdrawal] = useState<WithdrawalApiItem | null>(null);
  const [evidence, setEvidence] = useState<BegEvidenceItem[]>([]);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceUploading, setEvidenceUploading] = useState(false);
  const [evidenceViewerOpen, setEvidenceViewerOpen] = useState(false);
  const [selectedEvidenceIndex, setSelectedEvidenceIndex] = useState(0);
  const [reportVisible, setReportVisible] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const loadRequest = useCallback(async () => {
    if (!id) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.begDetail(id) }),
      queryClient.invalidateQueries({ queryKey: ['donations', 'beg', id] }),
    ]);
  }, [id, queryClient]);

  const scrollToComments = useCallback(() => {
    const pageNode = pageContentRef.current;
    const anchorNode = commentsAnchorRef.current;
    if (!pageNode || !anchorNode) return;
    anchorNode.measureLayout(
      pageNode,
      (_x, y) => {
        scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
      },
      () => {}
    );
  }, []);

  const scrollToDonationSection = useCallback(() => {
    const pageNode = pageContentRef.current;
    const anchorNode = donationAnchorRef.current;
    if (!pageNode || !anchorNode) return;
    anchorNode.measureLayout(
      pageNode,
      (_x, y) => {
        scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
      },
      () => {}
    );
  }, []);

  useEffect(() => {
    if (
      donateIntent &&
      !loading &&
      request &&
      user?.id !== request.ownerUserId &&
      request.canDonate !== false
    ) {
      pendingDonateScroll.current = true;
    }
  }, [donateIntent, loading, request, user?.id]);

  useEffect(() => {
    if (!isOwnerViewer) {
      setOwnerWithdrawal(null);
    }
  }, [isOwnerViewer]);

  const loadOwnerWithdrawal = useCallback(async () => {
    if (!id || !request?.ownerUserId || !user?.id || user.id !== request.ownerUserId) {
      setOwnerWithdrawal(null);
      return;
    }
    try {
      const token = await getAccessToken();
      if (!token) {
        setOwnerWithdrawal(null);
        return;
      }
      const wd = await getUserWithdrawals(token, { page: 1, limit: 50 });
      setOwnerWithdrawal(latestWithdrawalForBeg(wd.withdrawals, id) ?? null);
    } catch {
      setOwnerWithdrawal(null);
    }
  }, [id, request?.ownerUserId, user?.id]);

  useEffect(() => {
    void loadOwnerWithdrawal();
  }, [loadOwnerWithdrawal, request?.raised, request?.isWithdrawn]);

  const loadEvidence = useCallback(async () => {
    if (!id || !request?.ownerUserId) {
      setEvidence([]);
      return;
    }
    setEvidenceLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        setEvidence([]);
        return;
      }
      setEvidence(await getBegEvidence(token, id));
    } catch {
      setEvidence([]);
    } finally {
      setEvidenceLoading(false);
    }
  }, [id, request?.ownerUserId]);

  useEffect(() => {
    void loadEvidence();
  }, [loadEvidence]);

  const onAddEvidence = useCallback(async () => {
    if (!id || evidenceUploading) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Allow photo access to attach evidence.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.85,
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    if (result.canceled || !result.assets[0]) return;
    const file = evidenceFileFromImageAsset(result.assets[0]);
    setEvidenceUploading(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Please sign in again.');
      await uploadBegEvidence(token, id, file);
      await loadEvidence();
    } catch (e) {
      Alert.alert('Could not upload evidence', formatPlizApiErrorForUser(e));
    } finally {
      setEvidenceUploading(false);
    }
  }, [id, evidenceUploading, loadEvidence]);

  const openReportBeg = useCallback(() => {
    if (!id || !request) return;
    setReportTarget({ type: 'beg', id, label: request.text });
    setReportVisible(true);
  }, [id, request]);

  const detailSafetyMenu = useMemo(() => {
    if (!id || !request?.ownerUserId) return undefined;
    const isViewerOwner = Boolean(user?.id && user.id === request.ownerUserId);
    if (isViewerOwner) return undefined;
    return buildRequestCardSafetyMenu({
      begId: id,
      ownerUserId: request.ownerUserId,
      hiddenBegIds,
      blockedUserIds,
      toggleHidden,
      toggleBlocked,
      runFlag,
      onFlag: openReportBeg,
      onHidden: defaultOnBlocked,
      onBlocked: defaultOnBlocked,
    });
  }, [
    id,
    request,
    user?.id,
    hiddenBegIds,
    blockedUserIds,
    toggleHidden,
    toggleBlocked,
    runFlag,
    openReportBeg,
    defaultOnBlocked,
  ]);

  const onToggleEvidenceSensitivity = useCallback(
    (item: BegEvidenceItem, next: boolean) => {
      if (!id) return;
      void (async () => {
        try {
          const token = await getAccessToken();
          if (!token) throw new Error('Please sign in again.');
          await updateEvidenceSensitivity(token, id, item.id, next);
          await loadEvidence();
        } catch (e) {
          Alert.alert('Could not update sensitivity', formatPlizApiErrorForUser(e));
        }
      })();
    },
    [id, loadEvidence]
  );

  const onDeleteEvidence = useCallback(
    (item: BegEvidenceItem) => {
      if (!id) return;
      Alert.alert('Delete evidence?', 'This removes the file from your request.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            void (async () => {
              try {
                const token = await getAccessToken();
                if (!token) throw new Error('Please sign in again.');
                await deleteBegEvidence(token, id, item.id);
                await loadEvidence();
              } catch (e) {
                Alert.alert('Could not delete evidence', formatPlizApiErrorForUser(e));
              }
            })(),
        },
      ]);
    },
    [id, loadEvidence]
  );

  /** Set when request loads or user changes amount — avoids errors on first paint. */
  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [customAmountFocused, setCustomAmountFocused] = useState(false);
  const [amountTouched, setAmountTouched] = useState(false);
  const [showName, setShowName] = useState(true);
  const [donationSubmitting, setDonationSubmitting] = useState(false);
  const [donationProgressMessage, setDonationProgressMessage] = useState('');
  const [paymentRetryBlocked, setPaymentRetryBlocked] = useState(false);
  const [donationThankYou, setDonationThankYou] = useState<{
    amount: number;
    recipientName: string;
    showRecipientName: boolean;
    donationId?: string;
  } | null>(null);
  const [fulfillOpen, setFulfillOpen] = useState(false);
  const [fulfillStep, setFulfillStep] = useState<'reason' | 'success'>('reason');
  const [fulfillBusy, setFulfillBusy] = useState(false);
  const [fulfilledAmount, setFulfilledAmount] = useState(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [donationsCancelOpen, setDonationsCancelOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const customAmountRef = useRef<TextInput>(null);

  useEffect(() => {
    if (anonymousModeEnabled) {
      setShowName(false);
    }
  }, [anonymousModeEnabled]);

  const amountNeeded = request ? Math.max(0, request.goal - request.raised) : 0;

  const requestId = request?.id;

  useEffect(() => {
    if (!requestId) return;
    const restoredAmount = Number(
      typeof params.restoreAmount === 'string' ? params.restoreAmount : ''
    );
    if (Number.isFinite(restoredAmount) && restoredAmount >= MIN_DONATION_AMOUNT) {
      const preset = DONATION_AMOUNT_OPTIONS.find((option) => option.value === restoredAmount);
      setSelectedAmount(preset?.value ?? null);
      setCustomAmount(preset ? '' : String(restoredAmount));
      setShowName(anonymousModeEnabled ? false : params.restoreShowName !== 'false');
      setAmountTouched(false);
      return;
    }
    const { selected, custom } = defaultDonationSelection(amountNeeded);
    setSelectedAmount(selected);
    setCustomAmount(custom);
    setAmountTouched(false);
  }, [
    requestId,
    amountNeeded,
    anonymousModeEnabled,
    params.restoreAmount,
    params.restoreShowName,
  ]);

  const parsedCustomAmount = useMemo(() => {
    const parsed = parseInt(digitsOnly(customAmount), 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }, [customAmount]);
  const customAmountDisplay = customAmountFocused
    ? customAmount
    : formatAmountInput(customAmount);
  const selectedDonationAmount = selectedAmount ?? parsedCustomAmount;
  const donationAmountError = useMemo(() => {
    if (selectedDonationAmount <= 0) return null;
    if (selectedDonationAmount < MIN_DONATION_AMOUNT) {
      return `Minimum donation is ${formatNaira(MIN_DONATION_AMOUNT)}.`;
    }
    if (selectedDonationAmount > MAX_DONATION_AMOUNT) {
      return `Maximum donation is ${formatNaira(MAX_DONATION_AMOUNT)}.`;
    }
    if (amountNeeded > 0 && selectedDonationAmount > amountNeeded) {
      return `This request only needs ${formatNaira(amountNeeded)} more.`;
    }
    return null;
  }, [amountNeeded, selectedDonationAmount]);

  const visibleDonationError = amountTouched ? donationAmountError : null;

  const onContinueDonation = useCallback(async () => {
    if (donationSubmitting) return;
    if (paymentRetryBlocked) {
      Alert.alert(
        'Payment still processing',
        'Wait for the current payment to reach a final status before starting another attempt.'
      );
      return;
    }
    setAmountTouched(true);
    if (!id?.trim()) {
      Alert.alert('Request', 'Missing request id. Go back and open the request again.');
      return;
    }

    const rawAmount = selectedDonationAmount;

    if (!Number.isFinite(rawAmount) || rawAmount < 100) {
      Alert.alert('Amount', 'Select a preset amount or enter at least ₦100.');
      return;
    }
    if (donationAmountError) {
      return;
    }

    setDonationSubmitting(true);
    setDonationProgressMessage('Opening secure payment...');
    const effectiveShowName = anonymousModeEnabled ? false : showName;
    try {
      const callbackUrl =
        Platform.OS === 'web'
          ? getPaymentWebCallbackUrl()
          : getPaymentDonationCallbackUrl();
      const result = await withUnauthorizedRecovery(signOut, (token) =>
        initializeDonation(token, {
          begId: id,
          amount: rawAmount,
          paymentMethod: 'card',
          isAnonymous: !effectiveShowName,
          callbackUrl,
        })
      );

      if (result.kind === 'checkout') {
        if (request) {
          try {
            await savePendingDonationThankYou({
              amount: rawAmount,
              recipientName: request.name,
              begId: id,
              donationId: result.donationId,
              paymentReference: result.paymentReference,
              showRecipientName: effectiveShowName,
            });
          } catch {
            /* still open checkout — storage must not block payment */
          }
        }

        await savePendingPaymentCheckout({
          reference: result.paymentReference,
          paymentUrl: result.paymentUrl,
          redirectUrl: callbackUrl,
          begId: id,
          amount: rawAmount,
          showRecipientName: effectiveShowName,
        });

        if (Platform.OS === 'web') {
          await openPaymentCheckout(result.paymentUrl, {
            redirectUrl: callbackUrl,
            paymentReference: result.paymentReference,
          });
          return;
        }

        // Keep this screen mounted so browser dismissal restores the exact form state.
        markPaymentCheckoutActive(result.paymentReference);
        const checkoutResult = await openPaymentCheckout(result.paymentUrl, {
          redirectUrl: callbackUrl,
          paymentReference: result.paymentReference,
          skipNavigation: true,
        });
        markPaymentCheckoutInactive(result.paymentReference);

        if (checkoutResult.outcome === 'completed' && checkoutResult.verifiedResult?.success) {
          await Promise.all([
            clearPendingPaymentCheckout(),
            clearPendingDonationThankYou(),
          ]);
          setDonationThankYou({
            amount: rawAmount,
            recipientName: request?.name ?? 'the recipient',
            showRecipientName: effectiveShowName,
            donationId: result.donationId,
          });
          void loadRequest();
          return;
        }

        if (checkoutResult.outcome === 'cancelled') {
          setDonationProgressMessage('Checking payment status…');
          let cancellation: CancelDonationApiResult;
          try {
            cancellation = await withUnauthorizedRecovery(signOut, (token) =>
              cancelDonationByReference(token, result.paymentReference)
            );
          } catch (error) {
            setPaymentRetryBlocked(true);
            Alert.alert(
              'Could not cancel payment',
              `${formatPlizApiErrorForUser(error)}\n\nThe checkout is closed, but its payment status is unchanged. Do not retry until you can confirm the status.`
            );
            return;
          }

          if (cancellation.status === 'cancelled' || cancellation.status === 'canceled') {
            setPaymentRetryBlocked(false);
            await Promise.all([
              clearPendingPaymentCheckout(),
              clearPendingDonationThankYou(),
            ]);
            Alert.alert(
              'Payment cancelled',
              cancellation.canRetry
                ? `${cancellation.message}\n\nYou can try again now or choose another method in checkout.`
                : cancellation.message
            );
            return;
          }

          if (['successful', 'succeeded', 'completed'].includes(cancellation.status)) {
            const verified =
              (await waitForDonationVerification(result.paymentReference, {
                maxAttempts: 8,
                intervalMs: 1500,
              })) ?? (await verifyDonationByReference(result.paymentReference));
            if (verified.success) {
              setPaymentRetryBlocked(false);
              await Promise.all([
                clearPendingPaymentCheckout(),
                clearPendingDonationThankYou(),
              ]);
              setDonationThankYou({
                amount: rawAmount,
                recipientName: request?.name ?? 'the recipient',
                showRecipientName: effectiveShowName,
                donationId: result.donationId,
              });
              void loadRequest();
              return;
            }
          }

          setPaymentRetryBlocked(!cancellation.canRetry);
          Alert.alert(
            'Cancellation unavailable',
            `${cancellation.message}\n\nProvider status: ${cancellation.status}. ${
              cancellation.canRetry
                ? 'You can retry with another payment method.'
                : 'Do not retry until this payment reaches a final status.'
            }`
          );
        }
        return;
      } else {
        if (request) {
          setDonationThankYou({
            amount: rawAmount,
            recipientName: request.name,
            showRecipientName: effectiveShowName,
            donationId: result.donationId,
          });
        } else {
          Alert.alert(
            'Payment started',
            'Your donation is processing. You will see updates when it completes.',
            [{ text: 'OK', onPress: () => void loadRequest() }]
          );
        }
        void loadRequest();
      }
    } catch (e) {
      Alert.alert('Could not start donation', formatPlizApiErrorForUser(e));
    } finally {
      setDonationSubmitting(false);
      setDonationProgressMessage('');
    }
  }, [
    id,
    donationSubmitting,
    paymentRetryBlocked,
    selectedDonationAmount,
    donationAmountError,
    showName,
    anonymousModeEnabled,
    request,
    loadRequest,
    signOut,
  ]);

  const categoryIcon = useMemo(() => {
    if (!request) return 'briefcase-outline' as keyof typeof Ionicons.glyphMap;
    const cat = REQUEST_CATEGORIES.find((c) => c.id === request.categoryId);
    return (cat?.icon ?? 'briefcase-outline') as keyof typeof Ionicons.glyphMap;
  }, [request]);

  if (!id) {
    return (
      <Screen backgroundColor="#F8F9FB">
        <View style={styles.pageContent}>
          <RequestDetailHeader />
          <View style={styles.centered}>
            <Text style={styles.errorText}>Request not found</Text>
          </View>
        </View>
      </Screen>
    );
  }

  if (loading && !request) {
    return (
      <Screen backgroundColor="#F8F9FB">
        <View style={styles.pageContent}>
          <RequestDetailHeader />
          <View style={styles.centered}>
            <ActivityIndicator size="large" color="#2E8BEA" />
            <Text style={styles.loadingHint}>Loading request…</Text>
          </View>
        </View>
      </Screen>
    );
  }

  if (error && !request) {
    return (
      <Screen backgroundColor="#F8F9FB">
        <View style={styles.pageContent}>
          <RequestDetailHeader />
          <View style={styles.centered}>
            <Text style={styles.errorText}>{error}</Text>
            {requestUnavailable ? null : (
              <Pressable
                style={styles.retryButton}
                onPress={() => void loadRequest()}
                accessibilityRole="button"
                accessibilityLabel="Retry loading request"
              >
                <Text style={styles.retryLabel}>Try again</Text>
              </Pressable>
            )}
          </View>
        </View>
      </Screen>
    );
  }

  if (!request) {
    return (
      <Screen backgroundColor="#F8F9FB">
        <View style={styles.pageContent}>
          <RequestDetailHeader />
          <View style={styles.centered}>
            <Text style={styles.errorText}>Request not found</Text>
          </View>
        </View>
      </Screen>
    );
  }

  const {
    name,
    initial,
    avatarColor,
    avatarUrl,
    categoryLabel,
    fullDescription,
    timeAgo,
    timeRemaining,
    raised,
    goal,
    percent,
    ownerUserId,
    isAnonymous,
    approved,
    ownerKycVerified,
    canDonate: canDonateFromApi,
    viewerDonation,
    begStatus,
    isWithdrawn,
    allowReshare,
  } = request;

  const isOwner =
    Boolean(user?.id && ownerUserId && user.id === ownerUserId);
  const canViewEvidence = Boolean(ownerUserId);

  const isAwaitingApproval = isOwner && approved === false;
  const isOwnerKycVerified = Boolean(ownerKycVerified);
  const ownerModerationStatus = isOwner
    ? moderationStatusFromBeg({ approved, begStatus, isOwner: true })
    : null;
  const ownerModerationMessage =
    ownerModerationStatus != null ? moderationOwnerMessage(ownerModerationStatus) : null;
  const ownerWithdrawalPending =
    ownerWithdrawal != null &&
    (ownerWithdrawal.status === 'pending' || ownerWithdrawal.status === 'processing');
  const ownerWithdrawalCompleted = ownerWithdrawal?.status === 'completed';
  const ownerCanWithdraw =
    isOwner &&
    !isAwaitingApproval &&
    isBegWithdrawable({
      status: begStatus ?? 'active',
      expiresAt: request.expiresAt ?? '',
      amountRaised: raised,
      amountRequested: goal,
      isWithdrawn,
      approved: approved === true,
    }) &&
    !ownerWithdrawalPending &&
    !ownerWithdrawalCompleted &&
    !isWithdrawn;
  const ownerShowWithdrawCta =
    isOwner &&
    !isAwaitingApproval &&
    !ownerWithdrawalPending &&
    !ownerWithdrawalCompleted &&
    !isWithdrawn &&
    !['cancelled', 'rejected', 'flagged', 'withdrawn'].includes(begStatus ?? '');
  const ownerWithdrawEnabled = ownerCanWithdraw;
  const withdrawNowActive =
    ownerWithdrawEnabled &&
    isBegActiveForWithdrawNow({
      status: begStatus ?? 'active',
      expiresAt: request.expiresAt ?? '',
      amountRaised: raised,
      amountRequested: goal,
    });

  const closeFulfillSheet = () => {
    setFulfillOpen(false);
    setFulfillStep('reason');
    setFulfillBusy(false);
  };

  const confirmOwnerFulfill = async (reason: FulfillReason, note: string) => {
    if (!id || fulfillBusy) return;
    setFulfillBusy(true);
    try {
      const result = await withUnauthorizedRecovery(signOut, (token) =>
        fulfillOwnBeg(token, id, reason, note)
      );
      setFulfilledAmount(result.amountRaised);
      setFulfillStep('success');
      void queryClient.invalidateQueries({ queryKey: queryKeys.begDetail(id) });
      void queryClient.invalidateQueries({ queryKey: ['begs'] });
      void loadRequest();
    } catch (error) {
      Alert.alert('Could not mark as fulfilled', formatPlizApiErrorForUser(error));
    } finally {
      setFulfillBusy(false);
    }
  };

  const finishOwnerFulfill = () => {
    closeFulfillSheet();
    router.push({ pathname: '/(tabs)/(main)/activity', params: { tab: 'requests' } });
  };

  const withdrawAfterOwnerFulfill = () => {
    const amount = fulfilledAmount;
    const begId = id;
    closeFulfillSheet();
    if (!begId || amount <= 0) return;
    router.push({
      pathname: '/(tabs)/withdraw-funds',
      params: {
        step: '2',
        begId,
        amount: String(amount),
      },
    });
  };

  const onOwnerWithdrawPress = () => {
    router.push({
      pathname: '/(tabs)/withdraw-funds',
      params: {
        step: '2',
        begId: request.id,
        amount: String(raised),
      },
    });
  };
  const canViewRequesterProfile =
    Boolean(ownerUserId) && !isAnonymous && !isOwner;

  const onViewRequesterProfile = () => {
    if (!ownerUserId || isAnonymous) return;
    if (isOwner) {
      router.push('/(tabs)/(main)/profile' as Href);
      return;
    }
    setProfileModalUserId(ownerUserId);
  };
  const visitorCanDonate =
    canDonateFromApi ??
    (approved !== false &&
      timeRemaining !== 'Expired' &&
      timeRemaining !== 'Pending approval');

  const platformFee = getPlatformFee(goal);
  const vatOnPlatformFee = getVatOnPlatformFee(goal);
  const requesterReceives = getRequestReceives(goal);

  const apiReactionCounts = new Map(
    (reactions?.reactions ?? []).map((reaction) => [reaction.emoji, reaction.count])
  );

  const shareRequest = () => {
    if (!id) return;
    void shareRequestLink(request.title?.trim() || fullDescription || 'Request', id);
  };

  const runOwnerBegAction = (
    kind: 'cancel' | 'delete',
    action: (token: string, begId: string) => Promise<string>
  ) => {
    void (async () => {
      try {
        const message = await withUnauthorizedRecovery(signOut, (token) => action(token, id));
        Alert.alert(kind === 'delete' ? 'Request deleted' : 'Request cancelled', message, [
          {
            text: 'OK',
            onPress: () => {
              void queryClient.invalidateQueries({ queryKey: ['begs'] });
              if (kind === 'delete') router.back();
              else void queryClient.invalidateQueries({ queryKey: queryKeys.begDetail(id) });
            },
          },
        ]);
      } catch (error) {
        Alert.alert(
          kind === 'delete' ? 'Could not delete' : 'Could not cancel',
          formatPlizApiErrorForUser(error)
        );
      }
    })();
  };

  const onOwnerMenu = () => {
    Alert.alert('Request options', undefined, [
      ...(approved === false && begStatus === 'active'
        ? [
            {
              text: 'Edit request',
              onPress: () =>
                router.push({
                  pathname: '/(tabs)/(main)/create',
                  params: { editId: id },
                }),
            },
          ]
        : []),
      {
        text: 'Delete request',
        style: 'destructive',
        onPress: () =>
          Alert.alert(
            'Delete this request?',
            'It will disappear for everyone. Donations already made are held for review and are not paid out to you.',
            [
              { text: 'Keep request', style: 'cancel' },
              {
                text: 'Delete request',
                style: 'destructive',
                onPress: () => runOwnerBegAction('delete', deleteOwnBeg),
              },
            ]
          ),
      },
      { text: 'Close', style: 'cancel' },
    ]);
  };

  const onOwnerCancel = () => {
    if (raised > 0) {
      setDonationsCancelOpen(true);
      return;
    }
    setCancelOpen(true);
  };

  const confirmOwnerCancel = async () => {
    if (!id || cancelBusy) return;
    setCancelBusy(true);
    try {
      await withUnauthorizedRecovery(signOut, (token) => cancelOwnBeg(token, id));
      setCancelOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['begs'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.begDetail(id) });
      void loadRequest();
    } catch (error) {
      Alert.alert('Could not cancel', formatPlizApiErrorForUser(error));
    } finally {
      setCancelBusy(false);
    }
  };
  const viewerCanShare = canUserShareRequest({
    isOwner,
    approved: approved === true,
    status: begStatus,
    allowReshare: allowReshare !== false,
  });

  const onToggleReaction = async (emoji: string) => {
    if (!id || reactionBusy) return;
    setReactionBusy(emoji);
    try {
      const data = await withUnauthorizedRecovery(signOut, (token) =>
        toggleReaction(token, 'beg', id, emoji)
      );
      queryClient.setQueryData(queryKeys.begReactions(id), data);
    } catch (e) {
      Alert.alert('Could not react', formatPlizApiErrorForUser(e));
    } finally {
      setReactionBusy(null);
    }
  };

  /** Clock badge shows posted time, or the closed state of the request. */
  const fundingPostedBadge =
    begStatus === 'funded'
      ? 'Completed'
      : isWithdrawn
        ? 'Withdrawn early'
        : timeRemaining === 'Expired'
          ? 'Expired'
          : timeAgo;
  const fundingBadgeMuted =
    begStatus === 'funded' || isWithdrawn || timeRemaining === 'Expired';

  return (
    <Screen backgroundColor="#F8F9FB">
      <MemberProfileModal
        visible={profileModalUserId != null}
        userId={profileModalUserId}
        onClose={() => setProfileModalUserId(null)}
      />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        <View ref={pageContentRef} style={styles.pageContent}>
          <RequestDetailHeader
            safetyMenu={detailSafetyMenu}
            onOwnerMenu={isOwner ? onOwnerMenu : undefined}
          />

          {isOwner ? (
            <OwnerRequestDetail
              request={request}
              categoryIcon={categoryIcon}
              currentUserId={user?.id}
              reactions={reactions}
              reactionBusy={reactionBusy}
              onToggleReaction={(emoji) => void onToggleReaction(emoji)}
              onShare={shareRequest}
              canShare={viewerCanShare}
              canEdit={approved === false && begStatus === 'active'}
              canCancel={begStatus === 'active'}
              canToggleReshare={
                begStatus !== 'cancelled' && begStatus !== 'rejected' && begStatus !== 'deleted'
              }
              onEdit={() =>
                router.push({
                  pathname: '/(tabs)/(main)/create',
                  params: { editId: id },
                })
              }
              onCancel={onOwnerCancel}
              onReshareChanged={(enabled) => {
                queryClient.setQueryData(queryKeys.begDetail(id), (current) =>
                  current ? { ...current, allowReshare: enabled } : current
                );
                void queryClient.invalidateQueries({ queryKey: ['begs'] });
              }}
              onFulfill={() => {
                setFulfilledAmount(raised);
                setFulfillStep('reason');
                setFulfillOpen(true);
              }}
              moderationMessage={ownerModerationMessage}
              moderationTone={
                ownerModerationStatus === 'pending' ||
                ownerModerationStatus === 'rejected' ||
                ownerModerationStatus === 'flagged'
                  ? ownerModerationStatus
                  : null
              }
              evidence={evidence}
              evidenceLoading={evidenceLoading}
              evidenceUploading={evidenceUploading}
              onAddEvidence={() => void onAddEvidence()}
              onViewEvidence={(index) => {
                setSelectedEvidenceIndex(index);
                setEvidenceViewerOpen(true);
              }}
              onDeleteEvidence={onDeleteEvidence}
              onToggleEvidenceSensitivity={onToggleEvidenceSensitivity}
              donations={begDonations}
              donorTotal={donorTotal}
              donorsLoading={donorsLoading}
            />
          ) : (
          <>
          <View style={styles.requesterRow}>
              <ProfileAvatarRing imageSize={38} gapColor="#F8F9FB">
                <RequesterAvatar
                  size={38}
                  initial={initial}
                  avatarColor={avatarColor}
                  avatarUrl={avatarUrl}
                  maskAvatar={isAnonymous}
                  previewLabel={name}
                />
              </ProfileAvatarRing>
              {canViewRequesterProfile || (isOwner && !isAnonymous) ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.requesterTapArea,
                    pressed && styles.requesterRowPressed,
                  ]}
                  onPress={onViewRequesterProfile}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${name}'s profile`}
                >
                  <RequesterIdentity
                    name={name}
                    categoryIcon={categoryIcon}
                    categoryLabel={categoryLabel}
                    timeAgo={timeAgo}
                    isOwnerKycVerified={isOwnerKycVerified}
                  />
                </Pressable>
              ) : (
                <RequesterIdentity
                  name={name}
                  categoryIcon={categoryIcon}
                  categoryLabel={categoryLabel}
                  timeAgo={timeAgo}
                  isOwnerKycVerified={isOwnerKycVerified}
                />
              )}
          </View>

          {request.title ? <Text style={styles.requestTitle}>{request.title}</Text> : null}
          {fullDescription ? <Text style={styles.description}>{fullDescription}</Text> : null}

          {ownerModerationStatus && ownerModerationMessage ? (
            <View
              style={[
                styles.pendingApprovalBanner,
                ownerModerationStatus === 'rejected' && styles.moderationBannerRejected,
                ownerModerationStatus === 'flagged' && styles.moderationBannerFlagged,
              ]}
            >
              <Ionicons
                name={
                  ownerModerationStatus === 'pending'
                    ? 'hourglass-outline'
                    : ownerModerationStatus === 'flagged'
                      ? 'alert-circle-outline'
                      : 'close-circle-outline'
                }
                size={22}
                color={
                  ownerModerationStatus === 'rejected'
                    ? '#DC2626'
                    : ownerModerationStatus === 'flagged'
                      ? '#EA580C'
                      : '#B45309'
                }
              />
              <View style={styles.pendingApprovalTextWrap}>
                <View style={styles.moderationTitleRow}>
                  <Text style={styles.pendingApprovalTitle}>
                    {ownerModerationStatus === 'pending'
                      ? 'Pending approval'
                      : ownerModerationStatus === 'rejected'
                        ? 'Request rejected'
                        : 'Under review'}
                  </Text>
                  <ModerationStatusBadge status={ownerModerationStatus} compact />
                </View>
                <Text style={styles.pendingApprovalSubtitle}>{ownerModerationMessage}</Text>
              </View>
            </View>
          ) : null}

          {isOwner ? (
            <RequestOwnerActions
              begId={id}
              canEdit={approved === false && begStatus === 'active'}
              canCancel={begStatus === 'active' && raised === 0}
              allowReshare={allowReshare !== false}
              canToggleReshare={
                begStatus !== 'cancelled' && begStatus !== 'rejected' && begStatus !== 'deleted'
              }
              onChanged={() => {
                void queryClient.invalidateQueries({ queryKey: ['begs'] });
              }}
              onDeleted={() => {
                void queryClient.invalidateQueries({ queryKey: ['begs'] });
                router.back();
              }}
              onReshareChanged={(enabled) => {
                queryClient.setQueryData(queryKeys.begDetail(id), (current) =>
                  current ? { ...current, allowReshare: enabled } : current
                );
                void queryClient.invalidateQueries({ queryKey: ['begs'] });
              }}
            />
          ) : null}

          <View style={styles.reactionsRow}>
            {requestReactionChoices(reactions?.userReaction).map(({ emoji, label }) => {
              const selected = reactions?.userReaction === emoji;
              return (
                <Pressable
                  key={emoji}
                  style={[
                    styles.reactionPill,
                    selected && styles.reactionPillSelected,
                    reactionBusy === emoji && styles.reactionPillBusy,
                  ]}
                  onPress={() => void onToggleReaction(emoji)}
                  disabled={Boolean(reactionBusy)}
                  accessibilityRole="button"
                  accessibilityLabel={selected ? `Remove ${label} reaction` : `${label} reaction`}
                  accessibilityState={{ selected }}
                >
                  <Text style={styles.reactionEmoji}>{emoji}</Text>
                  <Text style={[styles.reactionCount, selected && styles.reactionCountSelected]}>
                    {apiReactionCounts.get(emoji) ?? 0}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.actionPills}>
            <Pressable
              style={styles.sharePill}
              onPress={scrollToComments}
              accessibilityRole="button"
              accessibilityLabel={`${donorCommentCount} comments`}
            >
              <CommentsIcon />
              <Text style={styles.sharePillText}>{donorCommentCount} Comments</Text>
            </Pressable>
            {viewerCanShare ? (
              <Pressable
                style={styles.sharePill}
                onPress={shareRequest}
                accessibilityRole="button"
                accessibilityLabel="Share this request"
              >
                <DonorShareIcon />
                <Text style={styles.sharePillText}>Share</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.fundingCard}>
            <View style={styles.fundingCardTop}>
              <View style={styles.fundingLeft}>
                <Text style={styles.fundingAmount}>
                  {formatNaira(raised)} / {formatNaira(goal)}
                </Text>
                <Text style={styles.stillNeeded}>
                  {formatNaira(amountNeeded)} still needed
                </Text>
              </View>
              <View
                style={[
                  styles.timeBadge,
                  fundingBadgeMuted && styles.timeBadgeMuted,
                  isWithdrawn && begStatus !== 'funded' && styles.timeBadgeWithdrawn,
                ]}
              >
                {begStatus === 'funded' ? (
                  <Ionicons name="checkmark-circle" size={14} color="#6B7280" />
                ) : isWithdrawn ? (
                  <Ionicons name="wallet-outline" size={14} color="#4338CA" />
                ) : fundingBadgeMuted ? (
                  <Ionicons name="time-outline" size={14} color="#6B7280" />
                ) : (
                  <ClockIcon />
                )}
                <Text
                  style={[
                    styles.timeBadgeText,
                    fundingBadgeMuted && styles.timeBadgeTextMuted,
                    isWithdrawn && begStatus !== 'funded' && styles.timeBadgeTextWithdrawn,
                  ]}
                >
                  {fundingPostedBadge}
                </Text>
              </View>
            </View>

            <View style={styles.progressWrap}>
              <ProgressBar percent={percent} height={9} trackColor="#EBEDF0" fillColor="#2B8AEB" />
            </View>

            {isOwner ? (
              <>
                <View style={styles.cardDivider} />

                <View style={styles.breakdownBlock}>
                  <View style={styles.breakdownLine}>
                    <Text style={styles.breakdownLabel}>Amount requested</Text>
                    <Text style={styles.breakdownValue}>{formatNaira(goal)}</Text>
                  </View>
                  <View style={styles.breakdownLine}>
                    <View style={styles.breakdownLabelRow}>
                      <Text style={styles.breakdownLabel}>Platform fee ({PLATFORM_FEE_PERCENT}%)</Text>
                      <Ionicons name="information-circle-outline" size={16} color="#9CA3AF" />
                    </View>
                    <Text style={styles.breakdownValueMuted}>-{formatNaira(platformFee)}</Text>
                  </View>
                  <View style={styles.breakdownLine}>
                    <Text style={styles.breakdownLabel}>VAT ({VAT_ON_PLATFORM_FEE_PERCENT}% of fee)</Text>
                    <Text style={styles.breakdownValueMuted}>-{formatNaira(vatOnPlatformFee)}</Text>
                  </View>
                  <View style={[styles.breakdownLine, styles.breakdownLineLast]}>
                    <Text style={styles.breakdownReceivesLabel}>Requester receives</Text>
                    <Text style={styles.breakdownReceivesValue}>{formatNaira(requesterReceives)}</Text>
                  </View>
                </View>
              </>
            ) : null}
          </View>

          {canViewEvidence ? (
            <View style={styles.evidencePanel}>
              <View style={styles.evidenceHeader}>
                <View style={styles.evidenceHeaderCopy}>
                  <Text style={styles.evidenceTitle}>Evidence</Text>
                  <Text style={styles.evidenceSubtitle}>
                    {isOwner
                      ? 'Photos are deleted when the request is fully funded.'
                      : 'Shared by the requester to help donors review this request.'}
                  </Text>
                </View>
                {isOwner ? (
                  <Pressable
                    style={styles.evidenceAddButton}
                    onPress={() => void onAddEvidence()}
                    disabled={evidenceUploading}
                    accessibilityRole="button"
                  >
                    <Ionicons name="image-outline" size={17} color="#2E8BEA" />
                    <Text style={styles.evidenceAddText}>
                      {evidenceUploading ? 'Uploading…' : 'Add'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {evidenceLoading ? (
                <Text style={styles.evidenceEmpty}>Loading evidence…</Text>
              ) : evidence.length === 0 ? (
                <Text style={styles.evidenceEmpty}>No evidence attached yet.</Text>
              ) : (
                evidence.map((item, index) => (
                  <View key={item.id} style={styles.evidenceRow}>
                    <LinearGradient
                      colors={['#CFE3FB', '#9DB8D8']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.evidenceIcon}
                    >
                      <PhotoIcon />
                    </LinearGradient>
                    <View style={styles.evidenceRowCopy}>
                      <Text style={styles.evidenceFileName} numberOfLines={1}>
                        {item.fileName}
                      </Text>
                      <Text style={styles.evidenceMeta}>
                        {item.fileType} · {Math.ceil(item.fileSize / 1024)} KB
                        {item.isFlagged ? ' · Under review' : ''}
                      </Text>
                      {isOwner ? (
                        <View style={styles.evidenceSensitiveRow}>
                          <Text style={styles.evidenceSensitiveLabel}>Sensitive</Text>
                          <Switch
                            value={Boolean(item.isSensitive)}
                            onValueChange={(next) => onToggleEvidenceSensitivity(item, next)}
                            trackColor={{ false: '#E5E7EB', true: '#2B8AEB' }}
                            thumbColor="#FFFFFF"
                          />
                        </View>
                      ) : null}
                    </View>
                    {item.url ? (
                      <Pressable
                        style={styles.evidenceViewButton}
                        onPress={() => {
                          setSelectedEvidenceIndex(index);
                          setEvidenceViewerOpen(true);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`View evidence ${index + 1}`}
                      >
                        <ViewIcon />
                        <Text style={styles.evidenceViewText}>View</Text>
                      </Pressable>
                    ) : null}
                    {isOwner ? (
                      <Pressable
                        style={styles.evidenceIconButton}
                        onPress={() => onDeleteEvidence(item)}
                      >
                        <Ionicons name="trash-outline" size={18} color="#DC2626" />
                      </Pressable>
                    ) : null}
                  </View>
                ))
              )}
            </View>
          ) : null}

          {isOwner ? (
            <>
              <RequestDonorList
                donations={begDonations}
                total={donorTotal}
                loading={donorsLoading}
              />

              {ownerWithdrawalPending ? (
                <View style={styles.withdrawProcessingNotice}>
                  <Ionicons name="time-outline" size={22} color="#B45309" />
                  <Text style={styles.withdrawProcessingText}>
                    Your withdrawal is being processed. We&apos;ll notify you when it completes.
                  </Text>
                </View>
              ) : null}

              {ownerShowWithdrawCta ? (
                <View style={styles.withdrawCtaBlock}>
                  <CTAButton
                    variant="gradient"
                    label={
                      ownerWithdrawEnabled
                        ? withdrawNowActive
                          ? `Withdraw now · ${formatNaira(raised)}`
                          : `Withdraw ${formatNaira(raised)}`
                        : 'Withdraw now'
                    }
                    onPress={onOwnerWithdrawPress}
                    disabled={!ownerWithdrawEnabled}
                    accessibilityLabel={
                      ownerWithdrawEnabled
                        ? withdrawNowActive
                          ? `Withdraw now ${formatNaira(raised)}`
                          : `Withdraw ${formatNaira(raised)}`
                        : 'Withdraw now — no donations yet'
                    }
                  />
                  {ownerWithdrawEnabled && withdrawNowActive ? (
                    <Text style={styles.withdrawCtaHint}>
                      Withdrawing will end this request and stop further donations.
                    </Text>
                  ) : !ownerWithdrawEnabled && raised <= 0 ? (
                    <Text style={styles.withdrawCtaHint}>
                      Withdraw opens once you receive your first donation.
                    </Text>
                  ) : null}
                </View>
              ) : null}

              <View style={styles.ownerNotice}>
                <Ionicons name="information-circle-outline" size={22} color="#2E8BEA" />
                <Text style={styles.ownerNoticeText}>
                  {ownerWithdrawEnabled
                    ? 'Share this request so others can contribute before you withdraw.'
                    : "You can't donate to your own request. Share this request so others can contribute."}
                </Text>
              </View>
            </>
          ) : (
            <>
              {viewerDonation ? (
                <View style={styles.donorNotice}>
                  <Ionicons name="checkmark-circle" size={24} color="#059669" />
                  <View style={styles.donorNoticeTextWrap}>
                    <Text style={styles.donorNoticeTitle}>
                      You donated {formatNaira(viewerDonation.totalAmount)}
                      {viewerDonation.donationCount > 1
                        ? ` (${viewerDonation.donationCount} contributions)`
                        : ''}
                    </Text>
                    <Text style={styles.donorNoticeBody}>
                      {!visitorCanDonate
                        ? 'Thank you for helping fund this request.'
                        : 'Thank you — you can still contribute more if you would like.'}
                    </Text>
                  </View>
                </View>
              ) : !visitorCanDonate ? (
                <View style={styles.closedNotice}>
                  <Ionicons name="lock-closed-outline" size={22} color="#6B7280" />
                  <Text style={styles.closedNoticeText}>
                    {timeRemaining === 'Pending approval'
                      ? 'This request isn&apos;t open for contributions yet.'
                      : 'This request is no longer accepting donations.'}
                  </Text>
                </View>
              ) : null}

              {visitorCanDonate ? (
            <>
              <View
                ref={donationAnchorRef}
                collapsable={false}
                onLayout={() => {
                  if (!pendingDonateScroll.current) return;
                  pendingDonateScroll.current = false;
                  requestAnimationFrame(() => scrollToDonationSection());
                }}
              />
              <Text style={styles.sectionTitle}>Choose Amount</Text>
              <View style={styles.amountGrid}>
                {DONATION_AMOUNT_OPTIONS.map((opt) => (
                  <View key={opt.value} style={styles.amountGridCell}>
                    <AmountChip
                      label={opt.label}
                      selected={selectedAmount === opt.value}
                      onPress={() => {
                        setAmountTouched(true);
                        setSelectedAmount(opt.value);
                        setCustomAmount('');
                        customAmountRef.current?.blur();
                      }}
                    />
                  </View>
                ))}
              </View>
              <TextInput
                ref={customAmountRef}
                style={[
                  styles.customAmountField,
                  visibleDonationError && styles.customAmountFieldError,
                ]}
                placeholder="Custom Amount"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                value={customAmountDisplay}
                onChangeText={(t) => {
                  setAmountTouched(true);
                  setCustomAmount(digitsOnly(t));
                  if (digitsOnly(t)) setSelectedAmount(null);
                }}
                onFocus={() => {
                  setCustomAmountFocused(true);
                  setSelectedAmount(null);
                }}
                onBlur={() => setCustomAmountFocused(false)}
              />
              {visibleDonationError ? (
                <Text style={styles.amountError}>{visibleDonationError}</Text>
              ) : null}

              <View style={styles.privacyCard}>
                <View style={[styles.toggleRow, anonymousModeEnabled && styles.toggleRowLocked]}>
                  <View style={styles.toggleLeft}>
                    <EyeIcon />
                    <View style={styles.toggleTextWrap}>
                      <Text style={[styles.toggleTitle, anonymousModeEnabled && styles.toggleTitleLocked]}>
                        Show my name
                      </Text>
                      <Text style={styles.toggleSubtitle}>
                        {anonymousModeEnabled
                          ? 'Disabled because Anonymous Mode is on'
                          : 'If off, your display name stays private when donating anonymously'}
                      </Text>
                    </View>
                  </View>
                  <Switch
                    value={anonymousModeEnabled ? false : showName}
                    onValueChange={anonymousModeEnabled ? undefined : setShowName}
                    disabled={anonymousModeEnabled}
                    trackColor={{ false: '#E5E7EB', true: '#2B8AEB' }}
                    thumbColor="#FFFFFF"
                    ios_backgroundColor="#E5E7EB"
                  />
                </View>
              </View>

              <CTAButton
                variant="gradient"
                label={
                  donationSubmitting
                    ? 'Processing…'
                    : paymentRetryBlocked
                      ? 'Payment pending'
                      : 'Continue'
                }
                onPress={() => void onContinueDonation()}
                disabled={
                  donationSubmitting ||
                  paymentRetryBlocked ||
                  Boolean(donationAmountError)
                }
              />
              {donationProgressMessage ? (
                <Text style={styles.paymentProgressText}>{donationProgressMessage}</Text>
              ) : null}

              <DonationTermsConsent />

              <Text style={styles.ctaSubtext}>
                Only {formatNaira(amountNeeded)} needed to complete this request
              </Text>
            </>
              ) : null}
            </>
          )}
          <View ref={commentsAnchorRef} collapsable={false}>
            <RequestCommentsThread
              begId={id}
              canCompose={Boolean(user) && approved === true}
              promptSignIn={!user}
              currentUserId={user?.id}
              appearance="donor"
              onCountChange={setDonorCommentCount}
            />
          </View>
          </>
          )}
        </View>
      </ScrollView>

      <CancelWithDonationsDialog
        visible={donationsCancelOpen}
        amountRaised={raised}
        onClose={() => setDonationsCancelOpen(false)}
        onMarkFulfilled={() => {
          setDonationsCancelOpen(false);
          setFulfilledAmount(raised);
          setFulfillStep('reason');
          setFulfillOpen(true);
        }}
      />
      <CancelRequestDialog
        visible={cancelOpen}
        busy={cancelBusy}
        onKeep={() => {
          if (cancelBusy) return;
          setCancelOpen(false);
        }}
        onConfirm={() => void confirmOwnerCancel()}
      />
      <FulfillRequestSheet
        visible={fulfillOpen}
        step={fulfillStep}
        amountRaised={fulfilledAmount}
        busy={fulfillBusy}
        onClose={closeFulfillSheet}
        onConfirm={(reason, note) => void confirmOwnerFulfill(reason, note)}
        onDone={finishOwnerFulfill}
        onWithdraw={withdrawAfterOwnerFulfill}
      />
      <DonationThankYouModal
        visible={donationThankYou != null}
        amount={donationThankYou?.amount ?? 0}
        recipientName={donationThankYou?.recipientName ?? ''}
        showRecipientName={donationThankYou?.showRecipientName ?? true}
        begId={id}
        onDone={() => {
          setDonationThankYou(null);
          void loadRequest();
        }}
      />
      <BegEvidenceViewerModal
        visible={evidenceViewerOpen}
        evidence={evidence}
        selectedIndex={selectedEvidenceIndex}
        loading={evidenceLoading}
        onClose={() => setEvidenceViewerOpen(false)}
        onSelectIndex={setSelectedEvidenceIndex}
      />
      <ReportContentSheet
        visible={reportVisible}
        target={reportTarget}
        onClose={() => {
          setReportVisible(false);
          setReportTarget(null);
        }}
        onSubmit={async (body) => {
          if (!reportTarget) return;
          await withUnauthorizedRecovery(signOut, async (token) => {
            if (reportTarget.type === 'beg') {
              await reportBeg(token, reportTarget.id, body);
            }
          });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  pageContent: {
    width: '100%',
    maxWidth: REQUEST_DETAIL_MAX_WIDTH,
    alignSelf: 'center',
    
  },
  scrollContent: {
    paddingBottom: 40,
    flexGrow: 1,
    alignItems: 'center',
  },
  centered: {
    flex: 1,
    minHeight: 200,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 32,
  },
  loadingHint: {
    marginTop: 12,
    fontSize: 15,
    color: '#6B7280',
  },
  errorText: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  retryButton: {
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 24,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
  },
  retryLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2E8BEA',
  },
  requesterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 10,
    gap: 12,
  },
  requesterRowPressable: {
    borderRadius: 12,
    paddingVertical: 4,
    paddingHorizontal: 2,
    marginHorizontal: -2,
  },
  requesterTapArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    borderRadius: 12,
    paddingVertical: 4,
  },
  requesterRowPressed: {
    opacity: 0.85,
    backgroundColor: '#F9FAFB',
  },
  requesterInfo: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 5,
    minWidth: 0,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    flexShrink: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  meta: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
    flex: 1,
  },
  requestTitle: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  description: {
    fontSize: 14.5,
    lineHeight: 22.5,
    color: '#1E293B',
    marginBottom: 10,
  },
  reactionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 8,
  },
  reactionPill: {
    flex: 1,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#F1F3F6',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  reactionPillSelected: {
    backgroundColor: '#EAF3FE',
    borderColor: '#2B8AEB',
  },
  reactionPillBusy: {
    opacity: 0.6,
  },
  reactionEmoji: {
    fontSize: 16,
    lineHeight: 20,
  },
  reactionCount: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  reactionCountSelected: {
    color: '#2B8AEB',
  },
  actionPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sharePill: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 15,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    backgroundColor: '#FFFFFF',
  },
  sharePillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  fundingCard: {
    borderWidth: 1,
    borderColor: '#E5E8EE',
    borderRadius: 22,
    paddingHorizontal: 17,
    paddingTop: 18,
    paddingBottom: 16,
    backgroundColor: '#FFFFFF',
    marginBottom: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  fundingCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  fundingLeft: {
    flex: 1,
    paddingRight: 8,
  },
  fundingAmount: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  stillNeeded: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    backgroundColor: '#EAF3FE',
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  timeBadgeMuted: {
    backgroundColor: '#F3F4F6',
  },
  timeBadgeWithdrawn: {
    backgroundColor: '#E0E7FF',
  },
  timeBadgeText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2B8AEB',
  },
  timeBadgeTextMuted: {
    color: '#6B7280',
  },
  timeBadgeTextWithdrawn: {
    color: '#4338CA',
  },
  progressWrap: {
    marginBottom: 16,
  },
  cardDivider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginBottom: 16,
  },
  breakdownBlock: {
    gap: 0,
  },
  breakdownLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  breakdownLineLast: {
    marginBottom: 0,
    marginTop: 4,
  },
  breakdownLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  breakdownLabel: {
    fontSize: 14,
    color: '#6B7280',
  },
  breakdownValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
  breakdownValueMuted: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6B7280',
  },
  breakdownReceivesLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
  },
  breakdownReceivesValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#2E8BEA',
  },
  sectionTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 14,
    marginBottom: 10,
  },
  amountGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  amountGridCell: {
    flex: 1,
  },
  /** Full-width control styled like Figma “Custom Amount” chip. */
  customAmountField: {
    width: '100%',
    height: 50,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    borderRadius: 16,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: '500',
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
    textAlign: 'center',
  },
  customAmountFieldError: {
    borderColor: '#DC2626',
  },
  amountError: {
    fontSize: 12,
    lineHeight: 17,
    color: '#DC2626',
    marginBottom: 16,
    textAlign: 'center',
  },
  privacyCard: {
    borderWidth: 1,
    borderColor: '#E5E8EE',
    borderRadius: 22,
    paddingHorizontal: 17,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    marginTop: 4,
    marginBottom: 14,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleRowLocked: {
    opacity: 0.86,
  },
  toggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    paddingRight: 8,
  },
  toggleTextWrap: {
    flex: 1,
  },
  toggleTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  toggleTitleLocked: {
    color: '#6B7280',
  },
  toggleSubtitle: {
    fontSize: 12,
    lineHeight: 16.8,
    color: '#64748B',
    marginTop: 1,
  },
  ctaSubtext: {
    fontSize: 14,
    fontWeight: '500',
    color: '#2B8AEB',
    textAlign: 'center',
    marginTop: 8,
  },
  evidencePanel: {
    borderWidth: 1,
    borderColor: '#E5E8EE',
    borderRadius: 22,
    paddingHorizontal: 17,
    paddingTop: 16,
    paddingBottom: 8,
    marginBottom: 10,
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  evidenceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 10,
  },
  evidenceHeaderCopy: {
    flex: 1,
  },
  evidenceTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  evidenceSubtitle: {
    marginTop: 3,
    fontSize: 13,
    lineHeight: 18,
    color: '#64748B',
  },
  evidenceAddButton: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#EFF6FF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  evidenceAddText: {
    color: '#2E8BEA',
    fontWeight: '700',
    fontSize: 13,
  },
  evidenceEmpty: {
    color: '#6B7280',
    fontSize: 13,
  },
  evidenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 13,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E8EE',
  },
  evidenceIcon: {
    width: 42,
    height: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  evidenceRowCopy: {
    flex: 1,
    minWidth: 0,
  },
  evidenceFileName: {
    color: '#0F172A',
    fontWeight: '600',
    fontSize: 14,
  },
  evidenceMeta: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  evidenceSensitiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  evidenceSensitiveLabel: {
    fontSize: 12,
    color: '#374151',
  },
  evidenceIconButton: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F9FAFB',
  },
  evidenceViewButton: {
    height: 38,
    borderRadius: 999,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EAF3FE',
    borderWidth: 1,
    borderColor: '#CFE3FB',
  },
  evidenceViewText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2B8AEB',
  },
  paymentProgressText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4B5563',
    textAlign: 'center',
    marginTop: 10,
  },
  pendingApprovalBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  moderationBannerRejected: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  moderationBannerFlagged: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FDBA74',
  },
  moderationTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    marginBottom: 4,
  },
  pendingApprovalTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  pendingApprovalTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#92400E',
    marginBottom: 4,
  },
  pendingApprovalSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#B45309',
    fontWeight: '500',
  },
  ownerNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  ownerNoticeText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: '#1E40AF',
    fontWeight: '500',
  },
  withdrawCtaBlock: {
    marginBottom: 16,
    gap: 10,
  },
  withdrawCtaHint: {
    fontSize: 13,
    lineHeight: 18,
    color: '#6B7280',
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  withdrawProcessingNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  withdrawProcessingText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: '#92400E',
    fontWeight: '500',
  },
  donorNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    padding: 14,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  donorNoticeTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  donorNoticeTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#065F46',
    marginBottom: 4,
  },
  donorNoticeBody: {
    fontSize: 14,
    lineHeight: 20,
    color: '#047857',
    fontWeight: '500',
  },
  closedNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: 14,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  closedNoticeText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: '#4B5563',
    fontWeight: '500',
  },
});

export default function RequestRoute() {
  const { user, isLoading } = useCurrentUser();
  const params = useLocalSearchParams<{ id?: string | string[]; plz_share?: string | string[] }>();
  const requestId = typeof params.id === 'string' ? params.id : params.id?.[0];
  const fromShare = (Array.isArray(params.plz_share) ? params.plz_share[0] : params.plz_share) === '1';

  useEffect(() => {
    if (!user || !requestId || !fromShare) return;
    let cancelled = false;
    void (async () => {
      const visitorId = await getShareVisitorId();
      if (cancelled) return;
      await recordSharedRequestView(requestId, {
        visitorId,
        referrerHost: shareReferrerHost(),
      }).catch(() => null);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, requestId, fromShare]);

  if (isLoading && !user) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8F9FB' }}>
        <ActivityIndicator size="large" color="#2E8BEA" />
      </View>
    );
  }

  if (!user) {
    return <SharedRequestPage requestId={requestId} />;
  }

  return <RequestDetailScreen />;
}
