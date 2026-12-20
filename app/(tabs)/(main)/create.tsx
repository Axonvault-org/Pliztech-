import Ionicons from '@expo/vector-icons/Ionicons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';

import { Text } from '@/components/Text';
import { z } from 'zod';

import { LegalDocumentLink } from '@/components/compliance/LegalDocumentLink';
import { CategoryChip } from '@/components/create/CategoryChip';
import { ConfirmRequestModal } from '@/components/create/ConfirmRequestModal';
import { RequestLimitAlert } from '@/components/create/RequestLimitAlert';
import { RequestLiveModal } from '@/components/create/RequestLiveModal';
import { HeaderNotificationButton } from '@/components/home/HeaderNotificationButton';
import { ProfileAvatarRing } from '@/components/profile/ProfileAvatarRing';
import { RequesterAvatar } from '@/components/request/RequesterAvatar';
import { Screen } from '@/components/Screen';
import { categoryEmojiForId, REQUEST_CATEGORIES } from '@/constants/categories';
import {
  avatarColorFromSeed,
  displayFirstName,
  displayProfileHeader,
  useCurrentUser,
} from '@/contexts/CurrentUserContext';
import { useUnreadNotificationCount } from '@/hooks/useUnreadNotificationCount';
import { useProfilePictureQuery } from '@/hooks/queries/useHomeQueries';
import {
  apiCategorySlugToUiCategoryId,
  clampBegDescriptionForApi,
  createBeg,
  getBegById,
  getTrustProgress,
  uiCategoryToApiCategory,
  updateBeg,
  type BegExpiryHours,
  type TrustProgress,
} from '@/lib/api/beg';
import {
  evidenceFileFromImageAsset,
  uploadBegEvidence,
  type EvidenceUploadFile,
} from '@/lib/api/evidence';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import {
  getAccessTokenOrTryRefresh,
  withUnauthorizedRecovery,
} from '@/lib/auth/session-expired';
import {
  BEG_MAX_DESCRIPTION_CHARS,
  BEG_MAX_DESCRIPTION_WORDS,
  BEG_MAX_TITLE_CHARS,
  BEG_MIN_DESCRIPTION_WORDS,
  clampBegDescriptionWhileTyping,
  countDescriptionWords,
} from '@/lib/beg/description-limits';
import {
  describeTrustLimit,
  getBegAmountTierError,
  parseAmountInput,
} from '@/lib/beg/tier-progression';
import { ensurePermissionRationale } from '@/lib/compliance/media-permission';
import { formatAmountInput } from '@/lib/money/input-format';
import {
  browseHrefForCreateRequest,
  consumeProfileCompletedNotice,
  kycHrefForCreateRequest,
} from '@/lib/navigation/donation-request-flow';
import { promptDonationRequestReadiness } from '@/lib/user/prompt-request-readiness';
import {
  calculateWithdrawalFeesDisplay,
  PLATFORM_FEE_PERCENT,
  VAT_ON_PLATFORM_FEE_PERCENT,
} from '@/lib/withdrawal-fees';

const createRequestSchema = z.object({
  categoryId: z.string().min(1, 'Please select a category'),
  title: z
    .string()
    .trim()
    .min(1, 'Please add a title')
    .max(BEG_MAX_TITLE_CHARS, `Title must be ${BEG_MAX_TITLE_CHARS} characters or less`),
  description: z
    .string()
    .min(1, 'Please describe your need')
    .refine(
      (val) => countDescriptionWords(val) >= BEG_MIN_DESCRIPTION_WORDS,
      `Use at least ${BEG_MIN_DESCRIPTION_WORDS} words`
    )
    .refine(
      (val) => countDescriptionWords(val) <= BEG_MAX_DESCRIPTION_WORDS,
      `Maximum ${BEG_MAX_DESCRIPTION_WORDS} words`
    )
    .refine(
      (val) => val.trim().length <= BEG_MAX_DESCRIPTION_CHARS,
      `Description must be ${BEG_MAX_DESCRIPTION_CHARS} characters or less`
    ),
  amount: z
    .string()
    .min(1, 'Please enter an amount')
    .refine(
      (val) => {
        const num = Number(val.replace(/,/g, ''));
        return !isNaN(num) && num >= 100;
      },
      'Minimum amount is ₦100'
    ),
  expiryHours: z.enum(['24', '72', '168']),
  showName: z.boolean(),
});

type CreateRequestFormData = z.infer<typeof createRequestSchema>;

const DEFAULT_CREATE_VALUES: CreateRequestFormData = {
  categoryId: '',
  title: '',
  description: '',
  amount: '',
  expiryHours: '24',
  showName: true,
};

const COLORS = {
  background: '#F8F9FB',
  brandBlue: '#2B8AEB',
  heading: '#0F172A',
  body: '#64748B',
  border: '#E5E8EE',
  selected: '#EAF3FE',
} as const;

const NOTIFICATIONS_HREF = '/(tabs)/notifications' as Href;

const AMOUNT_PRESETS = [5000, 10000, 20000, 50000] as const;

const CATEGORY_TONES: Record<string, { bg: string; color: string; askLabel?: string }> = {
  food: { bg: '#FFF1BF', color: '#B7791F', askLabel: 'Essentials' },
  health: { bg: '#D6F5E5', color: '#0F9F6E' },
  rent: { bg: '#EAF3FE', color: '#2B8AEB' },
  family: { bg: '#EDE9FE', color: '#7C3AED' },
  education: { bg: '#FFE4DC', color: '#E11D48' },
  transport: { bg: '#E0F2FE', color: '#0284C7' },
  work: { bg: '#FFF1BF', color: '#B7791F' },
  help: { bg: '#FDECEC', color: '#E11D48' },
};

const EXPIRY_OPTIONS = [
  { value: '24' as const, label: '24 hours' },
  { value: '72' as const, label: '72 hours' },
  { value: '168' as const, label: '7 days' },
];

function StepBadge({ n }: { n: string }) {
  return (
    <LinearGradient
      colors={['#2B8AEB', '#1B2A4A']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.stepBadge}
    >
      <Text style={styles.stepBadgeText}>{n}</Text>
    </LinearGradient>
  );
}

function formatNaira(amount: number): string {
  return `₦${Math.round(amount).toLocaleString('en-NG')}`;
}

function formatNairaFee(amount: number): string {
  const hasCents = Math.round(Math.abs(amount) * 100) % 100 !== 0;
  const body = Math.abs(amount).toLocaleString('en-NG', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${amount < 0 ? '−' : ''}₦${body}`;
}

function trustCardForProgress(progress: TrustProgress | null) {
  if (!progress?.breakdown) return null;
  return describeTrustLimit({
    isVerified: Boolean(progress.breakdown.isVerified),
    totalDonated: Number(progress.breakdown.totalDonated) || 0,
  });
}

function firstParam(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value[0]) return value[0];
  return undefined;
}

export default function CreateScreen() {
  const { user, signOut } = useCurrentUser();
  const { unreadCount } = useUnreadNotificationCount();
  const profilePicture = useProfilePictureQuery(signOut).data ?? null;
  const queryClient = useQueryClient();
  const flowParams = useLocalSearchParams<{
    editId?: string | string[];
    amountRequested?: string | string[];
    profileCompleted?: string | string[];
  }>();
  const editId = typeof flowParams.editId === 'string' ? flowParams.editId : flowParams.editId?.[0];
  const isEdit = Boolean(editId);
  const [editLoading, setEditLoading] = useState(isEdit);
  const anonymousModeEnabled = user?.profile?.isAnonymous ?? false;
  const createDefaults = useMemo<CreateRequestFormData>(
    () => ({ ...DEFAULT_CREATE_VALUES, showName: !anonymousModeEnabled }),
    [anonymousModeEnabled]
  );
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [trustProgress, setTrustProgress] = useState<TrustProgress | null>(null);
  const [trustProgressLoading, setTrustProgressLoading] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState<CreateRequestFormData | null>(null);
  const [evidenceFiles, setEvidenceFiles] = useState<EvidenceUploadFile[]>([]);
  const [titleFocused, setTitleFocused] = useState(false);
  const [profileCompletedNotice, setProfileCompletedNotice] = useState(false);
  const [liveSuccess, setLiveSuccess] = useState<{
    requestId: string;
    amount: number;
    categoryLabel: string;
    categoryId: string;
    expiryLine: string;
  } | null>(null);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    trigger,
    formState: { errors, isValid },
  } = useForm<CreateRequestFormData>({
    resolver: zodResolver(createRequestSchema),
    defaultValues: createDefaults,
    mode: 'onChange',
  });

  const description = watch('description');
  const titleValue = watch('title');
  const amountInput = watch('amount');
  const showName = watch('showName');
  const wordCount = countDescriptionWords(description ?? '');
  const titleLength = (titleValue ?? '').trim().length;

  const parsedAmount = useMemo(() => parseAmountInput(amountInput ?? ''), [amountInput]);
  const amountTierError = useMemo(() => {
    if (parsedAmount == null || parsedAmount < 100) return null;
    return getBegAmountTierError(parsedAmount, user);
  }, [parsedAmount, user]);
  const amountFormError = errors.amount?.message;
  const showTierInlineError =
    amountTierError != null &&
    parsedAmount != null &&
    parsedAmount > 10_000 &&
    parsedAmount <= 200_000;
  const amountDisplayError =
    amountFormError ?? (showTierInlineError ? undefined : amountTierError ?? undefined);
  const continueDisabled = isSubmitting || !isValid || amountTierError != null;
  const fees =
    parsedAmount != null && parsedAmount >= 100
      ? calculateWithdrawalFeesDisplay(parsedAmount)
      : null;
  const giverCount =
    parsedAmount != null && parsedAmount >= 1000
      ? Math.max(1, Math.round(parsedAmount / 1000))
      : null;
  const postingAsNamed = !anonymousModeEnabled && showName;
  const posterName = postingAsNamed ? displayFirstName(user) || 'Member' : 'Anonymous';
  const profileHeader = displayProfileHeader(user);
  const posterInitials = postingAsNamed ? profileHeader.initials : '?';
  const avatarUrl = postingAsNamed
    ? profilePicture?.displayUrl || user?.avatar?.displayUrl || user?.avatar?.avatarUrl || null
    : null;
  const avatarColor =
    profilePicture?.avatarColor ||
    user?.avatar?.avatarColor ||
    avatarColorFromSeed(user?.username || user?.email || posterName);
  const trustCard = user?.stats
    ? describeTrustLimit({
        isVerified: Boolean(user.verification?.isVerified),
        totalDonated: Number(user.stats.totalDonated) || 0,
      })
    : trustCardForProgress(trustProgress);

  const loadTrustProgress = useCallback(async () => {
    const token = await getAccessTokenOrTryRefresh();
    if (!token) return;
    setTrustProgressLoading(true);
    try {
      const progress = await getTrustProgress(token);
      setTrustProgress(progress);
    } catch {
      setTrustProgress(null);
    } finally {
      setTrustProgressLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTrustProgress();
  }, [loadTrustProgress]);

  useFocusEffect(
    useCallback(() => {
      if (consumeProfileCompletedNotice()) {
        setProfileCompletedNotice(true);
      }
    }, [])
  );

  useEffect(() => {
    const amountRaw = firstParam(flowParams.amountRequested);
    if (amountRaw) {
      const formatted = formatAmountInput(amountRaw);
      if (formatted) {
        setValue('amount', formatted, { shouldDirty: true, shouldValidate: true });
      }
    }
    if (firstParam(flowParams.profileCompleted) === '1') {
      setProfileCompletedNotice(true);
    }
  }, [flowParams.amountRequested, flowParams.profileCompleted, setValue]);

  useEffect(() => {
    if (isEdit) return;
    if (anonymousModeEnabled) {
      setValue('showName', false, { shouldDirty: true, shouldValidate: true });
    }
  }, [anonymousModeEnabled, isEdit, setValue]);

  useEffect(() => {
    if (!editId) {
      setEditLoading(false);
      return;
    }
    if (!user?.id) return;
    let cancelled = false;
    setEditLoading(true);
    void (async () => {
      try {
        const token = await getAccessTokenOrTryRefresh();
        const beg = await getBegById(editId, token);
        if (cancelled) return;
        if (!user?.id || beg.userId !== user.id || beg.approved || beg.status !== 'active') {
          Alert.alert('Cannot edit this request', 'You can edit your own requests only while they are waiting for approval.');
          router.back();
          return;
        }
        const categoryId = apiCategorySlugToUiCategoryId(beg.category?.slug ?? 'other');
        const expiry = beg.expiryHours === 72 || beg.expiryHours === 168 ? String(beg.expiryHours) : '24';
        reset({
          categoryId,
          title: beg.title?.trim() ?? '',
          description: beg.description?.trim() ?? '',
          amount: formatAmountInput(String(Math.round(Number(beg.amountRequested) || 0))),
          expiryHours: expiry as CreateRequestFormData['expiryHours'],
          showName: !beg.isAnonymous,
        });
        setSelectedCategory(categoryId);
        void trigger();
      } catch (e) {
        if (!cancelled) {
          Alert.alert('Could not open request', formatPlizApiErrorForUser(e));
          router.back();
        }
      } finally {
        if (!cancelled) setEditLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editId, reset, trigger, user?.id]);

  const pickEvidencePhoto = async () => {
    const proceed = await ensurePermissionRationale('photos');
    if (!proceed) return;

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
    setEvidenceFiles((prev) => [...prev, evidenceFileFromImageAsset(result.assets[0])]);
  };

  const removeEvidenceFile = (index: number) => {
    setEvidenceFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const onContinue = async (data: CreateRequestFormData) => {
    if (isSubmitting) return;

    const token = await getAccessTokenOrTryRefresh();
    if (!token) {
      Alert.alert('Sign in required', 'Please log in to submit a request.', [
        { text: 'OK', onPress: () => router.push('/(auth)/login' as import('expo-router').Href) },
      ]);
      return;
    }

    const cat = REQUEST_CATEGORIES.find((c) => c.id === data.categoryId);
    if (!cat) {
      Alert.alert('Category required', 'Please select a category.');
      return;
    }

    const amountRequestedNgn = parseAmountInput(data.amount);
    if (amountRequestedNgn == null) {
      Alert.alert('Amount required', 'Enter a valid amount.');
      return;
    }

    if (!promptDonationRequestReadiness(user, amountRequestedNgn)) {
      return;
    }

    setPendingSubmit({
      ...data,
      showName: anonymousModeEnabled ? false : data.showName,
    });
    setConfirmVisible(true);
  };

  const closeConfirmModal = () => {
    if (isSubmitting) return;
    setConfirmVisible(false);
    setPendingSubmit(null);
  };

  const onConfirmSubmit = async () => {
    const data = pendingSubmit;
    if (!data || isSubmitting) return;

    const amountRequested = parseAmountInput(data.amount);
    if (amountRequested == null) {
      Alert.alert('Amount required', 'Enter a valid amount.');
      return;
    }

    if (!promptDonationRequestReadiness(user, amountRequested)) {
      return;
    }
    const descriptionForApi = clampBegDescriptionForApi(data.description);
    const expiryHours = Number(data.expiryHours) as BegExpiryHours;

    const titleForApi = data.title.trim();
    setIsSubmitting(true);
    try {
      const { beg, evidenceUploadFailed, evidenceUploadError } = await withUnauthorizedRecovery(signOut, async (token) => {
        const payload = {
          title: titleForApi,
          description: descriptionForApi,
          category: uiCategoryToApiCategory(data.categoryId),
          amountRequested,
          expiryHours,
          isAnonymous: !data.showName,
          mediaType: 'text' as const,
        };
        const created = isEdit && editId
          ? await updateBeg(token, editId, payload)
          : await createBeg(token, payload);

        let evidenceUploadFailed = false;
        let evidenceUploadError = '';
        if (evidenceFiles.length > 0) {
          for (const file of evidenceFiles) {
            try {
              await uploadBegEvidence(token, created.beg.id, file);
            } catch (error) {
              evidenceUploadFailed = true;
              if (!evidenceUploadError) evidenceUploadError = formatPlizApiErrorForUser(error);
            }
          }
        }

        return { ...created, evidenceUploadFailed, evidenceUploadError };
      });

      const categoryMeta = REQUEST_CATEGORIES.find((c) => c.id === data.categoryId);
      const expiryHoursLabel =
        EXPIRY_OPTIONS.find((o) => o.value === data.expiryHours)?.label ?? '';

      if (evidenceUploadFailed) {
        Alert.alert(
          'Some evidence not uploaded',
          evidenceUploadError ||
            (isEdit
              ? 'Your changes were saved, but one or more evidence photos could not be uploaded.'
              : 'Your request was created, but one or more evidence photos could not be uploaded. You can add them from the request detail screen.')
        );
      }

      if (isEdit) {
        await queryClient.invalidateQueries({ queryKey: ['begs'] });
        setConfirmVisible(false);
        setPendingSubmit(null);
        Alert.alert('Changes saved', 'Your request was updated and is still waiting for approval.', [
          { text: 'OK', onPress: () => router.back() },
        ]);
        return;
      }

      setConfirmVisible(false);
      setPendingSubmit(null);
      setLiveSuccess({
        requestId: beg.id,
        amount: amountRequested,
        categoryLabel: categoryMeta?.label ?? 'Your request',
        categoryId: data.categoryId,
        expiryLine: `Expires in ${expiryHoursLabel}`,
      });
    } catch (e) {
      const message = formatPlizApiErrorForUser(e);
      Alert.alert(
        'Could not submit',
        message.includes('objectionable content')
          ? 'Your description includes language that is not allowed on Plz. Please revise it and try again.'
          : message
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const onBack = () => {
    router.back();
  };

  const clearCreateFormAndLiveState = () => {
    setLiveSuccess(null);
    reset(createDefaults);
    setSelectedCategory(null);
    setEvidenceFiles([]);
  };

  const onLiveDismissOrHome = () => {
    clearCreateFormAndLiveState();
    router.replace('/(tabs)/(main)' as Href);
  };

  const onLiveViewRequest = () => {
    const id = liveSuccess?.requestId;
    clearCreateFormAndLiveState();
    if (id) {
      router.push({ pathname: '/(tabs)/request/[id]', params: { id } } as Href);
    }
  };

  const pendingCategory =
    pendingSubmit != null
      ? REQUEST_CATEGORIES.find((c) => c.id === pendingSubmit.categoryId)
      : undefined;
  const pendingAmount =
    pendingSubmit != null ? Number(pendingSubmit.amount.replace(/,/g, '')) : 0;
  const pendingExpiryLabel =
    pendingSubmit != null
      ? EXPIRY_OPTIONS.find((o) => o.value === pendingSubmit.expiryHours)?.label ?? ''
      : '';

  if (editLoading) {
    return (
      <Screen backgroundColor={COLORS.background}>
        <View style={styles.loading}>
          <ActivityIndicator color={COLORS.brandBlue} />
          <Text style={styles.loadingLabel}>Loading request…</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen backgroundColor={COLORS.background} scrollable includeBottomSafeArea={false}>
      {pendingSubmit != null && pendingCategory != null ? (
        <ConfirmRequestModal
          visible={confirmVisible}
          onClose={closeConfirmModal}
          onConfirm={onConfirmSubmit}
          categoryLabel={pendingCategory.label}
          categoryIcon={pendingCategory.icon}
          title={pendingSubmit.title}
          description={pendingSubmit.description}
          amountRequested={pendingAmount}
          expiryLabel={pendingExpiryLabel}
          submitting={isSubmitting}
          mode={isEdit ? 'edit' : 'create'}
        />
      ) : null}
      {liveSuccess != null ? (
        <RequestLiveModal
          visible
          onDismiss={onLiveDismissOrHome}
          onViewMyRequest={onLiveViewRequest}
          onBackToHome={onLiveDismissOrHome}
          amountRequested={liveSuccess.amount}
          categoryLabel={liveSuccess.categoryLabel}
          categoryEmoji={categoryEmojiForId(liveSuccess.categoryId)}
          expiryLine={liveSuccess.expiryLine}
        />
      ) : null}
      <View style={styles.content}>
          <View style={styles.header}>
            <Pressable
              onPress={onBack}
              style={styles.backButton}
              accessibilityLabel="Go back"
              accessibilityRole="button"
            >
              <Ionicons name="chevron-back" size={22} color={COLORS.heading} />
            </Pressable>
            <HeaderNotificationButton
              onPress={() => router.push(NOTIFICATIONS_HREF)}
              unreadCount={unreadCount}
            />
          </View>

          <LinearGradient
            colors={['#2B8AEB', '#1F4F8F', '#1B2A4A']}
            locations={[0, 0.55, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <View style={styles.heroOrb} />
            <Text style={styles.heroTitle}>{isEdit ? 'Edit request' : 'Ask for Help'}</Text>
            <Text style={styles.heroSubtitle}>
              {isEdit
                ? 'Update the details before this request is approved.'
                : 'Share your need and let the community\nshow up for you. 💙'}
            </Text>
          </LinearGradient>

          {profileCompletedNotice ? (
            <View style={styles.profileNotice}>
              <Text style={styles.profileNoticeText}>
                Profile complete. Finish your request below.
              </Text>
            </View>
          ) : null}

          <RequestLimitAlert
            limit={trustCard ? formatNaira(trustCard.maxAmount) : ''}
            badgeLabel={trustProgressLoading ? undefined : trustCard?.tierName}
            message={
              trustProgressLoading
                ? undefined
                : trustCard?.message ??
                  'We could not load your trust limit. Pull back and open this screen again.'
            }
            progress={trustCard?.progressPercentage ?? 0}
            loading={trustProgressLoading}
          />

          <View style={styles.stepRow}>
            <StepBadge n="1" />
            <Text style={styles.stepTitle}>Pick a category</Text>
          </View>
          <View style={styles.categoryGrid}>
            {REQUEST_CATEGORIES.map((cat) => {
              const tone = CATEGORY_TONES[cat.id] ?? { bg: '#EAF3FE', color: COLORS.brandBlue };
              return (
                <CategoryChip
                  key={cat.id}
                  label={tone.askLabel ?? cat.label}
                  icon={cat.icon}
                  iconBg={tone.bg}
                  iconColor={tone.color}
                  selected={selectedCategory === cat.id}
                  onPress={() => {
                    setSelectedCategory(cat.id);
                    setValue('categoryId', cat.id);
                  }}
                />
              );
            })}
          </View>
          {errors.categoryId ? (
            <Text style={styles.fieldError}>{errors.categoryId.message}</Text>
          ) : null}

          <View style={styles.stepRow}>
            <StepBadge n="2" />
            <Text style={styles.stepTitle}>Tell your story</Text>
          </View>
          <View style={styles.storyCard}>
            <View style={styles.identityRow}>
              <ProfileAvatarRing imageSize={48}>
                <RequesterAvatar
                  size={48}
                  initial={posterInitials}
                  avatarColor={avatarColor}
                  avatarUrl={avatarUrl}
                  maskAvatar={!postingAsNamed}
                  previewPhoto={false}
                />
              </ProfileAvatarRing>
              <View style={styles.identityCopy}>
                <Text style={styles.posterName} numberOfLines={1}>
                  {posterName}
                </Text>
                <Text style={styles.posterMeta}>Posting to the Plz feed</Text>
              </View>
              <View style={styles.showName}>
                <Ionicons
                  name={postingAsNamed ? 'eye-outline' : 'eye-off-outline'}
                  size={16}
                  color={anonymousModeEnabled ? '#94A3B8' : '#1E293B'}
                />
                <Text style={styles.showNameLabel}>Show name</Text>
                <Controller
                  control={control}
                  name="showName"
                  render={({ field: { value, onChange } }) => (
                    <Switch
                      value={anonymousModeEnabled ? false : value}
                      onValueChange={anonymousModeEnabled ? undefined : onChange}
                      disabled={anonymousModeEnabled}
                      trackColor={{ false: '#E5E8EE', true: COLORS.brandBlue }}
                      thumbColor="#FFFFFF"
                      accessibilityLabel="Show name"
                    />
                  )}
                />
              </View>
            </View>
            {anonymousModeEnabled ? (
              <Text style={styles.anonymousNote}>Anonymous Mode is on, so your name stays hidden.</Text>
            ) : null}

            <View style={styles.fieldLabelRow}>
              <Text style={styles.fieldLabel}>
                Title <Text style={styles.required}>*</Text>
              </Text>
              <Text style={styles.requiredTag}>Required</Text>
            </View>
            <Controller
              control={control}
              name="title"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={(text) => onChange(text.slice(0, BEG_MAX_TITLE_CHARS))}
                  onFocus={() => setTitleFocused(true)}
                  onBlur={() => {
                    setTitleFocused(false);
                    onBlur();
                  }}
                  placeholder="Short headline for your request"
                  placeholderTextColor="#94A3B8"
                  style={[styles.titleInput, titleFocused && styles.titleInputFocused]}
                  maxLength={BEG_MAX_TITLE_CHARS}
                />
              )}
            />
            <View style={styles.hintRow}>
              <Text style={styles.hint}>
                This is the first line people read when your request is shared outside Plz.
              </Text>
              <Text style={styles.counter}>
                {titleLength}/{BEG_MAX_TITLE_CHARS}
              </Text>
            </View>
            {errors.title?.message ? <Text style={styles.fieldError}>{errors.title.message}</Text> : null}

            <Text style={styles.fieldLabel}>Description</Text>
            <Controller
              control={control}
              name="description"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={(text) => onChange(clampBegDescriptionWhileTyping(text))}
                  onBlur={onBlur}
                  placeholder="Tell givers what happened and what the money is for."
                  placeholderTextColor="#94A3B8"
                  style={styles.descriptionInput}
                  multiline
                  textAlignVertical="top"
                />
              )}
            />
            <View style={styles.hintRow}>
              <Text style={styles.hint}>
                Tell givers what happened and what the money is for.
              </Text>
              <Text style={styles.counter}>
                {wordCount}/{BEG_MAX_DESCRIPTION_WORDS} words
              </Text>
            </View>
            {errors.description?.message ? (
              <Text style={styles.fieldError}>{errors.description.message}</Text>
            ) : null}
            <View style={styles.specificRow}>
              <View style={styles.specificChip}>
                <Ionicons name="sparkles" size={14} color="#7A3E00" />
                <Text style={styles.specificText}>Be specific</Text>
              </View>
            </View>

            <View style={styles.divider} />
            <View style={styles.evidenceHeading}>
              <Ionicons name="camera-outline" size={18} color={COLORS.heading} />
              <Text style={styles.evidenceTitle}>Evidence photos</Text>
            </View>
            <Text style={styles.evidenceHint}>
              Givers open these from the Evidence button on your request. Clear photos build trust.
            </Text>
            <View style={styles.evidenceRow}>
              {evidenceFiles.map((file, index) => (
                <View key={`${file.uri}-${index}`} style={styles.thumbWrap}>
                  <Image source={{ uri: file.uri }} style={styles.thumb} contentFit="cover" />
                  <Pressable
                    onPress={() => removeEvidenceFile(index)}
                    style={styles.thumbRemove}
                    accessibilityLabel={`Remove ${file.name}`}
                  >
                    <Ionicons name="close" size={12} color="#FFFFFF" />
                  </Pressable>
                </View>
              ))}
              <Pressable
                style={styles.addPhoto}
                onPress={() => void pickEvidencePhoto()}
                accessibilityRole="button"
                accessibilityLabel="Add photo"
              >
                <Ionicons name="add" size={22} color={COLORS.brandBlue} />
                <Text style={styles.addPhotoText}>Add photo</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.stepBlock}>
            <View style={styles.stepRow}>
              <StepBadge n="3" />
              <Text style={styles.stepTitle}>How much do you need?</Text>
            </View>
            <Controller
              control={control}
              name="amount"
              render={({ field: { onChange, onBlur, value } }) => (
                <View>
                  <LinearGradient
                    colors={['#FFFFFF', '#F2F8FF']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.amountCard}
                  >
                    <Text style={styles.amountPrefix}>₦</Text>
                    <TextInput
                      value={value}
                      onChangeText={(text) => onChange(formatAmountInput(text))}
                      onBlur={onBlur}
                      placeholder="0"
                      placeholderTextColor="#CBD2DC"
                      keyboardType="numeric"
                      style={styles.amountInput}
                    />
                  </LinearGradient>
                  <View style={styles.presetRow}>
                    {AMOUNT_PRESETS.map((preset) => {
                      const selected = parsedAmount === preset;
                      return (
                        <Pressable
                          key={preset}
                          onPress={() => onChange(formatAmountInput(String(preset)))}
                          style={[styles.presetChip, selected && styles.presetChipSelected]}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                        >
                          <Text style={[styles.presetLabel, selected && styles.presetLabelSelected]}>
                            {formatNaira(preset)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            />
            {giverCount != null ? (
              <View style={styles.giverPill}>
                <Ionicons name="people-outline" size={14} color={COLORS.brandBlue} />
                <Text style={styles.giverText}>
                  About {giverCount} {giverCount === 1 ? 'giver' : 'givers'} at ₦1,000 each
                </Text>
              </View>
            ) : null}
            <Text style={styles.hint}>Minimum ₦100. Subject to your trust tier limit.</Text>
            {amountDisplayError ? <Text style={styles.fieldError}>{amountDisplayError}</Text> : null}
          </View>

          <View style={styles.stepBlock}>
            <View style={styles.stepRow}>
              <StepBadge n="4" />
              <Text style={styles.stepTitle}>Request expires in</Text>
            </View>
            <View style={styles.expiryRow}>
              {EXPIRY_OPTIONS.map((opt) => (
                <Controller
                  key={opt.value}
                  control={control}
                  name="expiryHours"
                  render={({ field: { value, onChange } }) => (
                    <Pressable
                      onPress={() => onChange(opt.value)}
                      style={[styles.expiryChip, value === opt.value && styles.expiryChipSelected]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: value === opt.value }}
                    >
                      <Text
                        style={[styles.expiryLabel, value === opt.value && styles.expiryLabelSelected]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  )}
                />
              ))}
            </View>
          </View>

          <View style={styles.feeCard}>
            <View style={styles.feeRow}>
              <Text style={styles.feeLabel}>Amount requested</Text>
              <Text style={styles.feeValue}>{fees ? formatNaira(fees.amountRaised) : '—'}</Text>
            </View>
            <View style={styles.feeRow}>
              <Text style={styles.feeLabel}>Platform fee ({PLATFORM_FEE_PERCENT}%)</Text>
              <Text style={styles.feeValue}>{fees ? formatNairaFee(-fees.companyFee) : '—'}</Text>
            </View>
            <View style={styles.feeRow}>
              <Text style={styles.feeLabel}>VAT ({VAT_ON_PLATFORM_FEE_PERCENT}% of fee)</Text>
              <Text style={styles.feeValue}>{fees ? formatNairaFee(-fees.vatFee) : '—'}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.feeRow}>
              <Text style={styles.receiveLabel}>You’ll receive</Text>
              <Text style={styles.receiveValue}>
                {fees ? formatNairaFee(fees.amountToReceive) : '—'}
              </Text>
            </View>
            <View style={styles.feeNote}>
              <Ionicons name="information-circle-outline" size={16} color={COLORS.body} />
              <Text style={styles.feeNoteText}>The fee applies to successful requests only.</Text>
            </View>
          </View>

          <View style={styles.reviewRow}>
            <Ionicons name="time-outline" size={16} color={COLORS.body} />
            <Text style={styles.reviewText}>Requests are reviewed before they go live</Text>
          </View>

          <Pressable
            onPress={continueDisabled ? undefined : handleSubmit(onContinue)}
            style={[styles.continueButton, continueDisabled && styles.continueDisabled]}
            accessibilityRole="button"
            accessibilityLabel={isEdit ? 'Save changes' : 'Continue'}
            accessibilityState={{ disabled: continueDisabled }}
          >
            <LinearGradient
              colors={['#2B8AEB', '#1B2A4A']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <Text style={styles.continueLabel}>{isEdit ? 'Save changes' : 'Continue'}</Text>
            <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
          </Pressable>

          <View style={styles.disclaimerRow}>
            <Text style={styles.disclaimer}>
              By submitting, you agree that this request is truthful and you accept our{' '}
            </Text>
            <LegalDocumentLink kind="terms" label="Terms and Conditions" style={styles.disclaimerLink} />
          </View>
      </View>
    </Screen>
  );
}

const cardShadow = {
  shadowColor: '#0F172A',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.06,
  shadowRadius: 5,
  elevation: 2,
} as const;

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingLabel: {
    fontSize: 15,
    color: COLORS.body,
  },
  content: {
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 28,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  hero: {
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 20,
    overflow: 'hidden',
    shadowColor: '#1B2A4A',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 28,
    elevation: 8,
  },
  heroOrb: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(255,255,255,0.12)',
    top: -48,
    right: -40,
  },
  heroTitle: {
    fontSize: 30,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    marginTop: 6,
    maxWidth: 290,
    fontSize: 14.5,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.92)',
  },
  profileNotice: {
    marginTop: 16,
    borderRadius: 14,
    backgroundColor: COLORS.selected,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  profileNoticeText: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.heading,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 22,
    marginBottom: 4,
  },
  stepBlock: {
    marginTop: 8,
  },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  stepTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.heading,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  storyCard: {
    marginTop: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    ...cardShadow,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  identityCopy: {
    flex: 1,
    minWidth: 0,
  },
  posterName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.heading,
  },
  posterMeta: {
    marginTop: 2,
    fontSize: 12,
    color: COLORS.body,
  },
  showName: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  showNameLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1E293B',
  },
  anonymousNote: {
    marginTop: 8,
    fontSize: 12,
    color: COLORS.body,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  fieldLabel: {
    marginTop: 16,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.heading,
  },
  required: {
    color: '#EF4444',
    fontWeight: '700',
  },
  requiredTag: {
    marginTop: 16,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.body,
  },
  titleInput: {
    marginTop: 8,
    minHeight: 56,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#CBD2DC',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: COLORS.heading,
  },
  titleInputFocused: {
    borderColor: COLORS.brandBlue,
    borderWidth: 2,
  },
  descriptionInput: {
    marginTop: 8,
    minHeight: 128,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CBD2DC',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 16,
    fontSize: 16,
    lineHeight: 24,
    color: COLORS.heading,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 6,
  },
  hint: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17.5,
    color: COLORS.body,
  },
  counter: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.brandBlue,
  },
  specificRow: {
    alignItems: 'flex-end',
    marginTop: 10,
  },
  specificChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: '#FFF1BF',
    borderWidth: 1,
    borderColor: '#F5C842',
  },
  specificText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#7A3E00',
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginTop: 14,
    marginBottom: 4,
  },
  evidenceHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  evidenceTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.heading,
  },
  evidenceHint: {
    marginTop: 4,
    fontSize: 12.5,
    lineHeight: 17.5,
    color: COLORS.body,
  },
  evidenceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
  },
  thumbWrap: {
    width: 76,
    height: 76,
  },
  thumb: {
    width: 76,
    height: 76,
    borderRadius: 16,
    backgroundColor: '#CFE3FB',
  },
  thumbRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPhoto: {
    width: 76,
    height: 76,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#9CC4F2',
    backgroundColor: '#EAF3FE',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  addPhotoText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.brandBlue,
  },
  amountCard: {
    marginTop: 12,
    height: 91,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 8,
    ...cardShadow,
  },
  amountPrefix: {
    fontSize: 30,
    fontWeight: '600',
    color: COLORS.body,
    letterSpacing: -0.5,
  },
  amountInput: {
    flex: 1,
    fontSize: 38,
    fontWeight: '700',
    color: COLORS.heading,
    letterSpacing: -0.5,
    padding: 0,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  presetChip: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipSelected: {
    backgroundColor: COLORS.selected,
    borderColor: COLORS.brandBlue,
  },
  presetLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.heading,
  },
  presetLabelSelected: {
    color: COLORS.brandBlue,
  },
  giverPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.selected,
  },
  giverText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.brandBlue,
  },
  fieldError: {
    fontSize: 12,
    color: '#DC2626',
    marginTop: 6,
  },
  expiryRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  expiryChip: {
    flex: 1,
    height: 48,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expiryChipSelected: {
    borderColor: COLORS.brandBlue,
    backgroundColor: COLORS.selected,
  },
  expiryLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.heading,
  },
  expiryLabelSelected: {
    color: COLORS.brandBlue,
  },
  feeCard: {
    marginTop: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    ...cardShadow,
  },
  feeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  feeLabel: {
    fontSize: 14,
    color: COLORS.body,
  },
  feeValue: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.body,
  },
  receiveLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
  },
  receiveValue: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.brandBlue,
  },
  feeNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  feeNoteText: {
    flex: 1,
    fontSize: 12.5,
    color: COLORS.body,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
  },
  reviewText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: COLORS.body,
  },
  continueButton: {
    marginTop: 14,
    height: 60,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#1B2A4A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 9,
    elevation: 6,
  },
  continueDisabled: {
    opacity: 0.45,
  },
  continueLabel: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  disclaimerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: 14,
    paddingHorizontal: 8,
  },
  disclaimer: {
    fontSize: 12.5,
    lineHeight: 18.75,
    color: COLORS.body,
    textAlign: 'center',
  },
  disclaimerLink: {
    fontSize: 12.5,
    fontWeight: '400',
    color: COLORS.brandBlue,
  },
});
