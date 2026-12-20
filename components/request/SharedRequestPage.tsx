import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import OpenAppHeartIcon from '@/assets/icons/request/open-app-heart.svg';
import { CTAButton } from '@/components/CTAButton';
import { DonationTermsConsent } from '@/components/compliance/DonationTermsConsent';
import { ProgressBar } from '@/components/ProgressBar';
import { AmountChip } from '@/components/request/AmountChip';
import { RequestCommentsThread } from '@/components/request/RequestCommentsThread';
import { ProfileAvatarRing } from '@/components/profile/ProfileAvatarRing';
import { RequesterAvatar } from '@/components/request/RequesterAvatar';
import { SCREEN, Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { getBegById, recordSharedRequestView, type BegFeedItem } from '@/lib/api/beg';
import { getShareVisitorId, shareReferrerHost } from '@/lib/share/visitor';
import { initializeGuestDonation } from '@/lib/api/donations';
import { getBegEvidence, type BegEvidenceItem } from '@/lib/api/evidence';
import { PlizApiError } from '@/lib/api/types';
import {
  defaultDonationSelection,
  DONATION_AMOUNT_OPTIONS,
  MAX_DONATION_AMOUNT,
  MIN_DONATION_AMOUNT,
} from '@/lib/donation/amount-options';
import { getPaymentDonationCallbackUrl, getPaymentWebCallbackUrl } from '@/lib/donation/payment-callback-url';
import { digitsOnly, formatAmountInput } from '@/lib/money/input-format';
import { savePendingDonationThankYou } from '@/lib/donation/pending-thank-you';
import { openPaymentCheckout } from '@/lib/utils/open-payment-checkout';

const recordedOpens = new Set<string>();

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

function requesterName(beg: BegFeedItem): string {
  if (beg.isAnonymous) return 'Anonymous';
  return beg.displayName?.trim() || beg.username?.trim() || 'Requester';
}

function isOpenForDonation(beg: BegFeedItem): boolean {
  if (!beg.approved || beg.status !== 'active') return false;
  return beg.timeRemaining !== 'Expired' && beg.timeRemaining !== 'Pending approval';
}

type SharedRequestPageProps = {
  requestId?: string;
};

export function SharedRequestPage({ requestId }: SharedRequestPageProps) {
  const [beg, setBeg] = useState<BegFeedItem | null>(null);
  const [evidence, setEvidence] = useState<BegEvidenceItem[]>([]);
  const [commentCount, setCommentCount] = useState(0);
  const [views, setViews] = useState(0);
  const [impressions, setImpressions] = useState(0);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [payerName, setPayerName] = useState('');
  const [payerEmail, setPayerEmail] = useState('');
  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [customAmountFocused, setCustomAmountFocused] = useState(false);
  const [amountTouched, setAmountTouched] = useState(false);
  const [donating, setDonating] = useState(false);
  const [donateError, setDonateError] = useState<string | null>(null);
  const customAmountRef = useRef<TextInput>(null);
  const amountReady = useRef(false);

  useEffect(() => {
    let cancelled = false;
    if (!requestId) {
      setUnavailable('This request is no longer available.');
      setLoading(false);
      return;
    }

    void (async () => {
      try {
        const loaded = await getBegById(requestId, null);
        if (cancelled) return;
        if (!loaded.approved || ['deleted', 'cancelled', 'rejected'].includes(loaded.status)) {
          setUnavailable('This request is no longer available.');
          setBeg(null);
          return;
        }
        setBeg(loaded);
        setViews(loaded.viewCount ?? 0);
        setImpressions(loaded.impressionCount ?? 0);
        const files = await getBegEvidence(null, requestId).catch(() => []);
        if (cancelled) return;
        setEvidence(files);
        if (!recordedOpens.has(requestId)) {
          recordedOpens.add(requestId);
          const visitorId = await getShareVisitorId();
          const counts = await recordSharedRequestView(requestId, {
            visitorId,
            referrerHost: shareReferrerHost(),
          }).catch(() => null);
          if (!cancelled && counts) {
            setViews(counts.viewCount);
            setImpressions(counts.impressionCount);
          }
        }
      } catch (error) {
        if (cancelled) return;
        setUnavailable(
          error instanceof PlizApiError && error.status === 410
            ? 'This request is no longer available.'
            : 'This request is no longer available.'
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [requestId]);

  const amountNeeded = Math.max(
    0,
    Math.round(Number(beg?.amountRequested) || 0) - Math.round(Number(beg?.amountRaised) || 0)
  );

  useEffect(() => {
    if (!beg || !isOpenForDonation(beg) || amountReady.current) return;
    const next = defaultDonationSelection(amountNeeded);
    setSelectedAmount(next.selected);
    setCustomAmount(next.custom);
    amountReady.current = true;
  }, [amountNeeded, beg]);

  const parsedCustomAmount = useMemo(() => {
    const parsed = parseInt(digitsOnly(customAmount), 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }, [customAmount]);
  const customAmountDisplay = customAmountFocused ? customAmount : formatAmountInput(customAmount);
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

  const goToLogin = () => {
    router.push({
      pathname: '/(auth)/login',
      params: requestId ? { next: `/request/${requestId}?plz_share=1` } : {},
    });
  };

  const goToRegister = () => {
    router.push('/(auth)/register');
  };

  const openInApp = () => {
    const url = requestId ? `plz://request/${requestId}?plz_share=1` : 'plz://';
    void Linking.openURL(url);
  };

  const startGuestDonation = async () => {
    if (!requestId || !beg || donating) return;
    const name = payerName.trim();
    const email = payerEmail.trim();
    const amount = selectedDonationAmount;
    setAmountTouched(true);
    if (name.length < 2) {
      setDonateError('Enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setDonateError('Enter a valid email.');
      return;
    }
    if (!Number.isFinite(amount) || amount < MIN_DONATION_AMOUNT || donationAmountError) {
      setDonateError(donationAmountError ?? `Enter at least ${formatNaira(MIN_DONATION_AMOUNT)}.`);
      return;
    }

    setDonating(true);
    setDonateError(null);
    try {
      const callbackUrl =
        Platform.OS === 'web' ? getPaymentWebCallbackUrl() : getPaymentDonationCallbackUrl();
      const result = await initializeGuestDonation({
        begId: requestId,
        amount,
        guestName: name,
        guestEmail: email,
        callbackUrl,
      });
      await savePendingDonationThankYou({
        amount,
        recipientName: requesterName(beg),
        begId: requestId,
        donationId: result.donationId,
        paymentReference: result.paymentReference,
        showRecipientName: false,
      });
      const checkout = await openPaymentCheckout(result.paymentUrl, {
        redirectUrl: callbackUrl,
        paymentReference: result.paymentReference,
      });
      if (checkout.outcome === 'cancelled') {
        setDonateError('Payment was not completed.');
      }
    } catch (error) {
      setDonateError(error instanceof Error ? error.message : 'Could not start payment.');
    } finally {
      setDonating(false);
    }
  };

  return (
    <Screen backgroundColor="#F8F9FB">
      {Platform.OS === 'web' ? (
        <View style={styles.openAppBar}>
          <LinearGradient
            colors={['#2B8AEB', '#1B2A4A']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.openAppMark}
          >
            <OpenAppHeartIcon />
          </LinearGradient>
          <View style={styles.openAppCopy}>
            <Text style={styles.openAppTitle}>Plz</Text>
            <Text style={styles.openAppSubtitle}>Give faster in the app</Text>
          </View>
          <View style={styles.openAppActions}>
            <Pressable
              style={styles.openAppSecondary}
              onPress={goToLogin}
              accessibilityRole="button"
              accessibilityLabel="Log in"
            >
              <Text style={styles.openAppSecondaryText}>Log in</Text>
            </Pressable>
            <Pressable
              style={styles.openAppButton}
              onPress={openInApp}
              accessibilityRole="button"
              accessibilityLabel="Open the Plz app"
            >
              <Text style={styles.openAppButtonText}>Open app</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.header}>
          <Text style={styles.brand}>Plz</Text>
          <View style={styles.headerActions}>
            <Pressable onPress={goToLogin} accessibilityRole="button" accessibilityLabel="Log in">
              <Text style={styles.headerLink}>Log in</Text>
            </Pressable>
            <Pressable onPress={goToRegister} accessibilityRole="button" accessibilityLabel="Sign up">
              <Text style={styles.headerButton}>Sign up</Text>
            </Pressable>
          </View>
        </View>
      )}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#2B8AEB" />
        </View>
      ) : unavailable || !beg ? (
        <View style={styles.centered}>
          <Text style={styles.unavailableTitle}>Request unavailable</Text>
          <Text style={styles.unavailableBody}>
            {unavailable ?? 'This request is no longer available.'}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.person}>
            <ProfileAvatarRing imageSize={56} gapColor="#F8F9FB">
              <RequesterAvatar
                size={56}
                initial={requesterName(beg).slice(0, 1).toUpperCase()}
                avatarColor="#DBEAFE"
                avatarUrl={beg.isAnonymous ? null : beg.ownerAvatarUrl}
                maskAvatar={Boolean(beg.isAnonymous)}
                previewLabel={requesterName(beg)}
              />
            </ProfileAvatarRing>
            <View style={styles.personCopy}>
              <Text style={styles.name}>{requesterName(beg)}</Text>
              {beg.category?.name ? <Text style={styles.category}>{beg.category.name}</Text> : null}
            </View>
          </View>

          <Text style={styles.title}>{beg.title?.trim() || 'Request'}</Text>
          {beg.description?.trim() ? <Text style={styles.description}>{beg.description.trim()}</Text> : null}

          {evidence.length > 0 ? (
            <View style={styles.evidenceRow}>
              {evidence.map((item) =>
                item.fileType === 'photo' && item.url && !item.shouldBlur ? (
                  <Image key={item.id} source={{ uri: item.url }} style={styles.evidencePhoto} contentFit="cover" />
                ) : (
                  <View key={item.id} style={styles.evidenceFile}>
                    <Text style={styles.evidenceFileText}>
                      {item.shouldBlur ? 'Sensitive evidence' : item.fileName || 'Evidence'}
                    </Text>
                  </View>
                )
              )}
            </View>
          ) : null}

          <View style={styles.funding}>
            <Text style={styles.amount}>
              {formatNaira(Number(beg.amountRaised))} raised of {formatNaira(Number(beg.amountRequested))}
            </Text>
            <ProgressBar
              percent={
                beg.percentFunded ??
                (Number(beg.amountRequested) > 0
                  ? Math.round((Number(beg.amountRaised) / Number(beg.amountRequested)) * 100)
                  : 0)
              }
              height={8}
            />
          </View>

          {isOpenForDonation(beg) ? (
            <View style={styles.donateCard}>
              <Text style={styles.sectionTitle}>Choose Amount</Text>
              <View style={styles.amountGrid}>
                {DONATION_AMOUNT_OPTIONS.map((option) => (
                  <View key={option.value} style={styles.amountGridCell}>
                    <AmountChip
                      label={option.label}
                      selected={selectedAmount === option.value}
                      onPress={() => {
                        setAmountTouched(true);
                        setSelectedAmount(option.value);
                        setCustomAmount('');
                        customAmountRef.current?.blur();
                      }}
                    />
                  </View>
                ))}
              </View>
              <TextInput
                ref={customAmountRef}
                value={customAmountDisplay}
                onChangeText={(value) => {
                  setAmountTouched(true);
                  setCustomAmount(digitsOnly(value));
                  if (digitsOnly(value)) setSelectedAmount(null);
                }}
                onFocus={() => {
                  setCustomAmountFocused(true);
                  setSelectedAmount(null);
                }}
                onBlur={() => setCustomAmountFocused(false)}
                placeholder="Custom Amount"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                style={[styles.customAmountField, amountTouched && donationAmountError ? styles.customAmountFieldError : null]}
              />
              {amountTouched && donationAmountError ? (
                <Text style={styles.amountError}>{donationAmountError}</Text>
              ) : null}
              <Text style={styles.donateNote}>
                No account needed. Your name and email are kept for the payment record, and the gift appears as anonymous.
              </Text>
              <TextInput
                value={payerName}
                onChangeText={setPayerName}
                placeholder="Full name"
                placeholderTextColor="#94A3B8"
                autoCapitalize="words"
                autoComplete="name"
                style={styles.input}
              />
              <TextInput
                value={payerEmail}
                onChangeText={setPayerEmail}
                placeholder="Email"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                style={styles.input}
              />
              {donateError ? <Text style={styles.donateError}>{donateError}</Text> : null}
              <CTAButton
                label={donating ? 'Opening payment…' : 'Donate'}
                onPress={() => void startGuestDonation()}
                disabled={donating || Boolean(donationAmountError)}
                accessibilityLabel="Donate to this request"
              />
              <DonationTermsConsent />
              {amountNeeded > 0 ? (
                <Text style={styles.neededNote}>
                  Only {formatNaira(amountNeeded)} needed to complete this request
                </Text>
              ) : null}
            </View>
          ) : (
            <Text style={styles.closedNote}>This request is no longer accepting donations.</Text>
          )}

          <View style={styles.stats}>
            <Stat label="Likes" value={beg.reactionCount ?? 0} />
            <Stat label="Comments" value={commentCount} />
            <Stat label="Views" value={views} />
            <Stat label="Impressions" value={impressions} />
          </View>

          {requestId ? (
            <RequestCommentsThread
              begId={requestId}
              canCompose={false}
              promptSignIn
              appearance="donor"
              onCountChange={setCommentCount}
            />
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value.toLocaleString()}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  openAppBar: {
    height: 64,
    marginTop: -SCREEN.paddingVertical,
    marginHorizontal: -SCREEN.paddingHorizontal,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#EAF3FE',
    borderBottomWidth: 1,
    borderBottomColor: '#CFE3FB',
  },
  openAppMark: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openAppCopy: {
    flex: 1,
    gap: 2,
    paddingTop: 2,
  },
  openAppTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  openAppSubtitle: {
    fontSize: 12,
    lineHeight: 15,
    color: '#64748B',
  },
  openAppActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  openAppSecondary: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  openAppSecondaryText: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  openAppButton: {
    height: 34,
    paddingHorizontal: 16,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2B8AEB',
  },
  openAppButtonText: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  brand: {
    fontSize: 22,
    fontWeight: '800',
    color: '#2B8AEB',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerLink: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  headerButton: {
    overflow: 'hidden',
    backgroundColor: '#2B8AEB',
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  unavailableTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 8,
  },
  unavailableBody: {
    fontSize: 15,
    lineHeight: 22,
    color: '#64748B',
    textAlign: 'center',
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 14,
  },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  personCopy: {
    flex: 1,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  category: {
    marginTop: 2,
    fontSize: 13,
    color: '#64748B',
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    color: '#0F172A',
  },
  description: {
    fontSize: 16,
    lineHeight: 24,
    color: '#334155',
  },
  evidenceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  evidencePhoto: {
    width: 108,
    height: 108,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  evidenceFile: {
    minWidth: 108,
    minHeight: 72,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },
  evidenceFileText: {
    fontSize: 12,
    color: '#475569',
    textAlign: 'center',
  },
  funding: {
    gap: 8,
  },
  amount: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  closedNote: {
    fontSize: 14,
    color: '#64748B',
  },
  donateCard: {
    gap: 10,
  },
  amountGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  amountGridCell: {
    flex: 1,
  },
  customAmountField: {
    width: '100%',
    height: 50,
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
    textAlign: 'center',
  },
  neededNote: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  donateNote: {
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E8EE',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#0F172A',
  },
  donateError: {
    fontSize: 13,
    color: '#B91C1C',
  },
  stats: {
    flexDirection: 'row',
    gap: 8,
  },
  stat: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  statLabel: {
    marginTop: 2,
    fontSize: 11,
    color: '#64748B',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptyComments: {
    fontSize: 14,
    color: '#64748B',
  },
  comment: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    padding: 12,
  },
  commentBody: {
    fontSize: 14,
    lineHeight: 20,
    color: '#334155',
  },
});
