import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/Text';

import { AppHeaderTitleRow } from '@/components/layout/AppHeaderTitleRow';
import { Screen } from '@/components/Screen';
import { CTAButton } from '@/components/CTAButton';
import { ConfirmWithdrawalSummary } from '@/components/withdraw/ConfirmWithdrawalSummary';
import { FundedWithdrawRequestCard } from '@/components/withdraw/FundedWithdrawRequestCard';
import { VerifiedAccountNameCard } from '@/components/withdraw/VerifiedAccountNameCard';
import { WithdrawFundsShieldNotice } from '@/components/withdraw/WithdrawFundsShieldNotice';
import { WithdrawSettlementNotice } from '@/components/withdraw/WithdrawSettlementNotice';
import { WithdrawProgressSteps } from '@/components/withdraw/WithdrawProgressSteps';
import {
  ensureWithdrawalBankAccount,
  getWithdrawalBankAccounts,
  getWithdrawalBanks,
  resolveWithdrawalBankAccount,
  type NigerianBank,
  type WithdrawalBankAccount,
} from '@/lib/api/bank-accounts';
import { categoryEmojiForId } from '@/constants/categories';
import { useCurrentUser } from '@/contexts/CurrentUserContext';
import {
  apiCategorySlugToUiCategoryId,
  getMyBegs,
  type BegFeedItem,
} from '@/lib/api/beg';
import {
  begFundingProgress,
  begRaisedAmount,
  begWithdrawListStatusLabel,
  isBegReadyToWithdraw,
  isBegWithdrawable,
} from '@/lib/beg/withdrawable';
import { getBegDonations } from '@/lib/api/donations';
import { getTransactionPinStatus } from '@/lib/api/transaction-pin';
import { formatPlizApiErrorForUser, PlizApiError } from '@/lib/api/types';
import type { WithdrawalApiItem } from '@/lib/api/withdrawals';
import {
  getUserWithdrawals,
  latestWithdrawalForBeg,
  requestWithdrawal,
} from '@/lib/api/withdrawals';
import { calculateWithdrawalFeesDisplay } from '@/lib/withdrawal-fees';
import { WITHDRAWAL_SUBMITTED_SUCCESS_MESSAGE } from '@/lib/withdrawal/copy';
import { getAccessToken } from '@/lib/auth/access-token';
import {
  isUnauthorizedSessionError,
  recoverFromUnauthorized,
  withUnauthorizedRecovery,
} from '@/lib/auth/session-expired';
import {
  transactionPinHrefForWithdrawal,
  withdrawFundsStep3Href,
} from '@/lib/navigation/withdrawal-pin-flow';

const BLUE_BAR = '#2E8BEA';
const ORANGE_BAR = '#F59E0B';
const GREEN_BAR = '#059669';

function formatNaira(amount: number) {
  return `₦${Math.round(amount).toLocaleString()}`;
}

type WithdrawRow = {
  begId: string;
  amountNaira: number;
  emoji: string;
  title: string;
  donorSubtitle: string;
  statusLabel: string;
  amountLabel: string;
  barFillRatio: number;
  barColor: string;
  selectable: boolean;
};

function buildRows(
  withdrawableBegs: BegFeedItem[],
  withdrawals: WithdrawalApiItem[],
  donorCountByBeg: Map<string, number>
): WithdrawRow[] {
  return withdrawableBegs.map((beg) => {
    const uiCat = apiCategorySlugToUiCategoryId(beg.category?.slug ?? 'other');
    const emoji = categoryEmojiForId(uiCat);
    const title = (beg.title ?? '').trim() || 'Your request';
    const donors = donorCountByBeg.get(beg.id) ?? 0;
    const donorSubtitle =
      donors === 0
        ? 'Community supported this request'
        : donors === 1
          ? '1 donor contributed'
          : `${donors} donors contributed`;

    const raised = begRaisedAmount(beg);
    const goal = Math.round(Number(beg.amountRequested) || 0);
    const barFillRatio = begFundingProgress(beg);
    const defaultStatusLabel = begWithdrawListStatusLabel(beg);
    const w = latestWithdrawalForBeg(withdrawals, beg.id);

    if (!w || w.status === 'failed') {
      return {
        begId: beg.id,
        amountNaira: raised,
        emoji,
        title,
        donorSubtitle,
        statusLabel: defaultStatusLabel,
        amountLabel:
          goal > 0 && raised < goal
            ? `${formatNaira(raised)} of ${formatNaira(goal)}`
            : formatNaira(raised),
        barFillRatio,
        barColor: BLUE_BAR,
        selectable: true,
      };
    }

    if (w.status === 'pending' || w.status === 'processing') {
      return {
        begId: beg.id,
        amountNaira: Math.round(w.amount_received),
        emoji,
        title,
        donorSubtitle,
        statusLabel: 'Withdrawal Processing',
        amountLabel: formatNaira(w.amount_received),
        barFillRatio,
        barColor: ORANGE_BAR,
        selectable: false,
      };
    }

    if (w.status === 'completed') {
      return {
        begId: beg.id,
        amountNaira: Math.round(w.amount_received),
        emoji,
        title,
        donorSubtitle,
        statusLabel: 'Withdrawal Successful',
        amountLabel: formatNaira(w.amount_received),
        barFillRatio: 1,
        barColor: GREEN_BAR,
        selectable: false,
      };
    }

    return {
      begId: beg.id,
      amountNaira: raised,
      emoji,
      title,
      donorSubtitle,
      statusLabel: defaultStatusLabel,
      amountLabel:
        goal > 0 && raised < goal
          ? `${formatNaira(raised)} of ${formatNaira(goal)}`
          : formatNaira(raised),
      barFillRatio,
      barColor: BLUE_BAR,
      selectable: true,
    };
  });
}

function withdrawFundsHref(params: Record<string, string>) {
  return {
    pathname: '/(tabs)/withdraw-funds' as const,
    params,
  };
}

function withdrawFundsStep1Href() {
  return '/(tabs)/withdraw-funds' as const;
}

export default function WithdrawFundsScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    step?: string;
    begId?: string;
    amount?: string;
    bankAccountId?: string;
    pinCreated?: string;
  }>();
  const step = Math.min(3, Math.max(1, parseInt(String(params.step ?? '1'), 10) || 1));
  const paramBegId = typeof params.begId === 'string' ? params.begId : '';
  const paramBankAccountId =
    typeof params.bankAccountId === 'string' ? params.bankAccountId.trim() : '';
  const amountNaira = Math.max(0, parseInt(String(params.amount ?? '0'), 10) || 0);

  const { signOut } = useCurrentUser();
  const [rows, setRows] = useState<WithdrawRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedBegId, setSelectedBegId] = useState<string | null>(null);

  /** Step 2 — bank form */
  const [savedAccounts, setSavedAccounts] = useState<WithdrawalBankAccount[]>([]);
  const [savedAccountsLoading, setSavedAccountsLoading] = useState(false);
  const [selectedSavedAccountId, setSelectedSavedAccountId] = useState<string | null>(null);
  const [banks, setBanks] = useState<NigerianBank[]>([]);
  const [banksLoading, setBanksLoading] = useState(false);
  const [banksError, setBanksError] = useState<string | null>(null);
  const [bankPickerOpen, setBankPickerOpen] = useState(false);
  const [bankSearch, setBankSearch] = useState('');
  const [selectedBank, setSelectedBank] = useState<NigerianBank | null>(null);
  const [accountNumber, setAccountNumber] = useState('');
  const [step2Submitting, setStep2Submitting] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);
  const [resolvedAccountName, setResolvedAccountName] = useState<string | null>(null);
  const [resolveLoading, setResolveLoading] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  type Step3Summary = {
    emoji: string;
    title: string;
    donorSubtitle: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
    withdrawalAmountNaira: number;
    companyFee: number;
    vatFee: number;
    amountToReceive: number;
  };
  const [step3Summary, setStep3Summary] = useState<Step3Summary | null>(null);
  const [step3Loading, setStep3Loading] = useState(false);
  const [step3LoadError, setStep3LoadError] = useState<string | null>(null);
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [pinSetupRequired, setPinSetupRequired] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [transactionPin, setTransactionPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinCreatedNotice, setPinCreatedNotice] = useState(false);
  const handledPinCreatedRef = useRef(false);

  const load = useCallback(
    async (opts?: { background?: boolean; _retry?: boolean }) => {
      const bg = opts?.background ?? false;
      const retry = opts?._retry ?? false;
      if (!bg) setLoading(true);
      setError(null);
      try {
        const token = await getAccessToken();
        if (!token) {
          setRows([]);
          setError('Sign in to withdraw funds.');
          return;
        }

        const [begsRes, wdRes] = await Promise.all([
          getMyBegs(token, { page: 1, limit: 100 }),
          getUserWithdrawals(token, { page: 1, limit: 100 }),
        ]);

        const withdrawable = begsRes.begs.filter((b) => isBegReadyToWithdraw(b));

        const donorMap = new Map<string, number>();
        await Promise.all(
          withdrawable.map(async (b) => {
            try {
              const d = await getBegDonations(b.id, { page: 1, limit: 1 });
              donorMap.set(b.id, d.pagination.total);
            } catch {
              donorMap.set(b.id, 0);
            }
          })
        );

        setRows(buildRows(withdrawable, wdRes.withdrawals, donorMap));
      } catch (e) {
        if (isUnauthorizedSessionError(e) && !retry) {
          const ok = await recoverFromUnauthorized(signOut);
          if (ok) {
            await load({ background: bg, _retry: true });
            return;
          }
          return;
        }
        setError(
          e instanceof PlizApiError
            ? e.message
            : e instanceof Error
              ? e.message
              : 'Could not load requests'
        );
        if (!bg) setRows([]);
      } finally {
        if (!bg) setLoading(false);
      }
    },
    [signOut]
  );

  const loadSavedAccounts = useCallback(async () => {
    setSavedAccountsLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        setSavedAccounts([]);
        return;
      }
      const accounts = await getWithdrawalBankAccounts(token);
      setSavedAccounts(accounts);
      const defaultAccount = accounts.find((a) => a.isDefault) ?? accounts[0];
      setSelectedSavedAccountId(defaultAccount?.id ?? null);
    } catch {
      setSavedAccounts([]);
      setSelectedSavedAccountId(null);
    } finally {
      setSavedAccountsLoading(false);
    }
  }, []);

  const loadBanks = useCallback(async () => {
    setBanksLoading(true);
    setBanksError(null);
    try {
      const list = await getWithdrawalBanks();
      list.sort((a, b) => a.name.localeCompare(b.name));
      setBanks(list);
    } catch (e) {
      setBanksError(
        e instanceof PlizApiError
          ? e.message
          : e instanceof Error
            ? e.message
            : 'Could not load banks'
      );
    } finally {
      setBanksLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    if (step === 2) {
      void loadBanks();
      void loadSavedAccounts();
      setSelectedBank(null);
      setAccountNumber('');
      setResolvedAccountName(null);
      setResolveError(null);
      setStep2Error(null);
    }
  }, [step, loadBanks, loadSavedAccounts]);

  useEffect(() => {
    if (step !== 3) {
      handledPinCreatedRef.current = false;
      setPinCreatedNotice(false);
    }
  }, [step]);

  /** Step 2 / 3 require selection context; step 3 needs a bank account id */
  useEffect(() => {
    if (step !== 2 && step !== 3) return;
    if (!paramBegId || amountNaira <= 0) {
      router.replace(withdrawFundsStep1Href());
      return;
    }
    if (step === 3 && !paramBankAccountId) {
      router.replace(
        withdrawFundsHref({
          step: '2',
          begId: paramBegId,
          amount: String(amountNaira),
        })
      );
    }
  }, [step, paramBegId, amountNaira, paramBankAccountId]);

  const loadStep3Summary = useCallback(
    async (opts?: { _retry?: boolean }) => {
      const retry = opts?._retry ?? false;
      if (!paramBegId || !paramBankAccountId) return;
      setStep3Loading(true);
      setStep3LoadError(null);
      setConfirmError(null);
      setStep3Summary(null);
      try {
        const [accounts, begsRes, wdRes] = await withUnauthorizedRecovery(signOut, (token) =>
          Promise.all([
            getWithdrawalBankAccounts(token),
            getMyBegs(token, { page: 1, limit: 100 }),
            getUserWithdrawals(token, { page: 1, limit: 100 }),
          ])
        );
        const acc = accounts.find((a) => a.id === paramBankAccountId);
        const beg = begsRes.begs.find((b) => b.id === paramBegId);
        if (!acc) {
          setStep3LoadError('Bank account not found. Go back and add your bank details again.');
          return;
        }
        if (!beg) {
          setStep3LoadError('This request could not be loaded.');
          return;
        }
        if (!isBegWithdrawable(beg)) {
          setStep3LoadError('This request is no longer available for withdrawal.');
          return;
        }
        const w = latestWithdrawalForBeg(wdRes.withdrawals, paramBegId);
        if (w && w.status !== 'failed') {
          setStep3LoadError(
            'A withdrawal is already in progress or completed for this request.'
          );
          return;
        }
        let donorTotal = 0;
        try {
          const d = await getBegDonations(paramBegId, { page: 1, limit: 1 });
          donorTotal = d.pagination.total;
        } catch {
          /* ignore */
        }
        const uiCat = apiCategorySlugToUiCategoryId(beg.category?.slug ?? 'other');
        const emoji = categoryEmojiForId(uiCat);
        const title = (beg.title ?? '').trim() || 'Your request';
        const donorSubtitle =
          donorTotal === 0
            ? 'Community supported this request'
            : donorTotal === 1
              ? '1 donor contributed'
              : `${donorTotal} donors contributed`;
        const raised = Math.round(Number(beg.amountRaised) || 0);
        const fees = calculateWithdrawalFeesDisplay(raised);
        setStep3Summary({
          emoji,
          title,
          donorSubtitle,
          bankName: acc.bankName,
          accountNumber: acc.accountNumber,
          accountName: acc.accountName.trim().toUpperCase(),
          withdrawalAmountNaira: fees.amountRaised,
          companyFee: fees.companyFee,
          vatFee: fees.vatFee,
          amountToReceive: fees.amountToReceive,
        });
      } catch (e) {
        if (isUnauthorizedSessionError(e) && !retry) {
          const ok = await recoverFromUnauthorized(signOut);
          if (ok) {
            await loadStep3Summary({ _retry: true });
            return;
          }
        }
        setStep3LoadError(
          formatPlizApiErrorForUser(e) || 'Could not load confirmation details'
        );
      } finally {
        setStep3Loading(false);
      }
    },
    [paramBegId, paramBankAccountId, signOut]
  );

  useEffect(() => {
    if (step !== 3) {
      setStep3Summary(null);
      setStep3LoadError(null);
      setConfirmError(null);
      return;
    }
    if (!paramBegId || !paramBankAccountId) return;
    void loadStep3Summary();
  }, [step, paramBegId, paramBankAccountId, loadStep3Summary]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load({ background: true });
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const selectedRow = useMemo(
    () => rows.find((r) => r.begId === selectedBegId),
    [rows, selectedBegId]
  );

  const handleSelectRow = (row: WithdrawRow) => {
    if (!row.selectable) return;
    setSelectedBegId(row.begId);
  };

  const handleContinueStep1 = () => {
    if (!selectedBegId || !selectedRow) return;
    router.replace(
      withdrawFundsHref({
        step: '2',
        begId: selectedRow.begId,
        amount: String(selectedRow.amountNaira),
      })
    );
  };

  const goBackFromStep2Or3 = () => {
    if (step === 3) {
      router.replace(
        withdrawFundsHref({
          step: '2',
          begId: paramBegId,
          amount: String(amountNaira),
        })
      );
      return;
    }
    if (step === 2) {
      router.replace(withdrawFundsStep1Href());
      return;
    }
    router.back();
  };

  const filteredBanks = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    if (!q) return banks;
    return banks.filter((b) => b.name.toLowerCase().includes(q));
  }, [banks, bankSearch]);

  const accountDigits = accountNumber.replace(/\D/g, '').slice(0, 10);

  /** Debounced account resolve when bank + 10-digit account are set */
  useEffect(() => {
    if (step !== 2 || !selectedBank || accountDigits.length !== 10) {
      setResolvedAccountName(null);
      setResolveError(null);
      setResolveLoading(false);
      return;
    }

    let cancelled = false;
    const t = setTimeout(async () => {
      if (cancelled) return;
      setResolveLoading(true);
      setResolveError(null);
      setResolvedAccountName(null);
      try {
        const r = await withUnauthorizedRecovery(signOut, (token) =>
          resolveWithdrawalBankAccount(token, {
            accountNumber: accountDigits,
            bankCode: selectedBank.code,
          })
        );
        if (cancelled) return;
        setResolvedAccountName(r.accountName.trim());
      } catch (e) {
        if (cancelled) return;
        setResolveError(
          e instanceof PlizApiError
            ? e.message
            : e instanceof Error
              ? e.message
              : 'Could not verify account'
        );
      } finally {
        if (!cancelled) setResolveLoading(false);
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [step, selectedBank, accountDigits, signOut]);

  const step2CanContinue =
    selectedSavedAccountId !== null ||
    (selectedBank !== null &&
      accountDigits.length === 10 &&
      Boolean(resolvedAccountName?.trim()) &&
      !resolveLoading &&
      !step2Submitting);

  const handleUseSavedAccount = () => {
    if (!selectedSavedAccountId) return;
    router.replace(
      withdrawFundsHref({
        step: '3',
        begId: paramBegId,
        amount: String(amountNaira),
        bankAccountId: selectedSavedAccountId,
      })
    );
  };

  const handleStep2Continue = async (_retry = false) => {
    if (!step2CanContinue) return;

    if (selectedSavedAccountId && !selectedBank && !accountDigits) {
      handleUseSavedAccount();
      return;
    }

    if (!selectedBank) return;
    setStep2Error(null);
    setStep2Submitting(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        setStep2Error('Sign in again to continue.');
        return;
      }
      const digits = accountNumber.replace(/\D/g, '').slice(0, 10);
      const created = await ensureWithdrawalBankAccount(token, {
        accountNumber: digits,
        bankCode: selectedBank.code,
      });
      router.replace(
        withdrawFundsHref({
          step: '3',
          begId: paramBegId,
          amount: String(amountNaira),
          bankAccountId: created.id,
        })
      );
    } catch (e) {
      if (isUnauthorizedSessionError(e) && !_retry) {
        const ok = await recoverFromUnauthorized(signOut);
        if (ok) {
          await handleStep2Continue(true);
          return;
        }
      }
      setStep2Error(
        e instanceof PlizApiError
          ? e.message
          : e instanceof Error
            ? e.message
            : 'Could not add bank account'
      );
    } finally {
      setStep2Submitting(false);
    }
  };

  const submitWithdrawalWithPin = async (pin: string) => {
    if (!paramBankAccountId || !paramBegId || !step3Summary) return;
    setConfirmError(null);
    setPinError(null);
    setConfirmSubmitting(true);
    try {
      const result = await withUnauthorizedRecovery(signOut, (token) =>
        requestWithdrawal(token, {
          begId: paramBegId,
          bankAccountId: paramBankAccountId,
          transactionPin: pin,
        })
      );
      setPinModalOpen(false);
      setTransactionPin('');
      router.replace({
        pathname: '/(tabs)/withdrawal-history',
        params: {
          submitted: '1',
          notice: result.message?.trim() || WITHDRAWAL_SUBMITTED_SUCCESS_MESSAGE,
        },
      });
    } catch (e) {
      setTransactionPin('');
      setPinError(
        formatPlizApiErrorForUser(e) ||
          'Your Transaction PIN could not be verified. Please try again.'
      );
    } finally {
      setConfirmSubmitting(false);
    }
  };

  const syncWithdrawalPinState = useCallback(
    async (opts?: { openPinModal?: boolean; showCreatedNotice?: boolean }) => {
      if (step !== 3 || !paramBegId || !paramBankAccountId) return;
      try {
        const pinStatus = await withUnauthorizedRecovery(signOut, (token) =>
          getTransactionPinStatus(token)
        );
        if (!pinStatus.hasPin) {
          return;
        }
        setPinSetupRequired(false);
        setConfirmError((prev) =>
          prev?.includes('Create a 4-digit Transaction PIN') ? null : prev
        );
        if (opts?.showCreatedNotice) {
          setPinCreatedNotice(true);
        }
        if (pinStatus.locked) {
          setConfirmError(
            'Your Transaction PIN is temporarily locked. Please try again later.'
          );
          return;
        }
        if (opts?.openPinModal) {
          setTransactionPin('');
          setPinError(null);
          setPinModalOpen(true);
        }
      } catch {
        /* keep existing step 3 UI on background sync failure */
      }
    },
    [step, paramBegId, paramBankAccountId, signOut]
  );

  useEffect(() => {
    if (step !== 3 || !step3Summary || String(params.pinCreated ?? '') !== '1') {
      return;
    }
    if (!paramBegId || !paramBankAccountId || amountNaira <= 0) return;
    if (handledPinCreatedRef.current) return;
    handledPinCreatedRef.current = true;

    void (async () => {
      await syncWithdrawalPinState({
        openPinModal: true,
        showCreatedNotice: true,
      });
      router.replace(
        withdrawFundsStep3Href({
          begId: paramBegId,
          amount: String(amountNaira),
          bankAccountId: paramBankAccountId,
        })
      );
    })();
  }, [
    step,
    step3Summary,
    params.pinCreated,
    paramBegId,
    paramBankAccountId,
    amountNaira,
    syncWithdrawalPinState,
  ]);

  useFocusEffect(
    useCallback(() => {
      if (step !== 3 || !paramBegId || !paramBankAccountId || !step3Summary) {
        return;
      }
      if (String(params.pinCreated ?? '') === '1') {
        return;
      }
      void syncWithdrawalPinState();
    }, [
      step,
      paramBegId,
      paramBankAccountId,
      step3Summary,
      params.pinCreated,
      syncWithdrawalPinState,
    ])
  );

  const handleConfirmWithdrawal = async () => {
    if (!paramBankAccountId || !paramBegId || !step3Summary || confirmSubmitting) return;
    setConfirmError(null);
    setPinSetupRequired(false);
    try {
      const pinStatus = await withUnauthorizedRecovery(signOut, (token) =>
        getTransactionPinStatus(token)
      );
      if (!pinStatus.hasPin) {
        setPinSetupRequired(true);
        setConfirmError('Create a 4-digit Transaction PIN before withdrawing funds.');
        return;
      }
      if (pinStatus.locked) {
        setConfirmError('Your Transaction PIN is temporarily locked. Please try again later.');
        return;
      }
      setPinSetupRequired(false);
      setTransactionPin('');
      setPinError(null);
      setPinModalOpen(true);
    } catch (e) {
      setConfirmError(formatPlizApiErrorForUser(e) || 'Could not check Transaction PIN.');
    }
  };

  const selectBank = (b: NigerianBank) => {
    setSelectedBank(b);
    setSelectedSavedAccountId(null);
    setBankPickerOpen(false);
    setBankSearch('');
    setResolvedAccountName(null);
    setResolveError(null);
  };

  const selectSavedAccount = (accountId: string) => {
    setSelectedSavedAccountId(accountId);
    setSelectedBank(null);
    setAccountNumber('');
    setResolvedAccountName(null);
    setResolveError(null);
    setStep2Error(null);
  };

  return (
    <>
      <Screen
        backgroundColor={step === 3 ? '#F9FAFB' : '#FFFFFF'}
        contentStyle={styles.screenContent}
      >
        <View style={styles.page}>
          <AppHeaderTitleRow
            title="Withdraw Funds"
            onPressBack={goBackFromStep2Or3}
            marginBottom={8}
          />

          <WithdrawProgressSteps currentStep={step} totalSteps={3} />

          {step === 1 ? (
            <View style={styles.step1Column}>
              <View style={styles.step1Body}>
                <ScrollView
                  style={styles.step1Scroll}
                  contentContainerStyle={styles.step1ScrollContent}
                  refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
                  }
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <Text style={styles.screenTitle}>Select a request</Text>
                  <Text style={styles.screenSubtitle}>
                    Collect donations from requests that have reached their goal or ended. To
                    withdraw from a request that is still active, open that request and end it.
                  </Text>

                  <WithdrawSettlementNotice />

                  {loading && rows.length === 0 ? (
                    <View style={styles.centered}>
                      <ActivityIndicator size="large" color="#2E8BEA" />
                      <Text style={styles.loadingHint}>Loading withdrawable requests…</Text>
                    </View>
                  ) : null}

                  {error && !loading ? (
                    <View style={styles.errorBox}>
                      <Text style={styles.errorText}>{error}</Text>
                      <Pressable onPress={() => void load()} style={styles.retryWrap}>
                        <Text style={styles.retryText}>Retry</Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {!loading && !error && rows.length === 0 ? (
                    <View style={styles.emptyWrap}>
                      <Text style={styles.emptyEmoji}>🏦</Text>
                      <Text style={styles.emptyTitle}>Nothing to withdraw yet</Text>
                      <Text style={styles.emptySub}>
                        A request appears here once it is fully funded or its time has ended.
                      </Text>
                    </View>
                  ) : null}

                  {rows.map((item) => (
                    <FundedWithdrawRequestCard
                      key={item.begId}
                      emoji={item.emoji}
                      title={item.title}
                      donorSubtitle={item.donorSubtitle}
                      statusLabel={item.statusLabel}
                      amountLabel={item.amountLabel}
                      barFillRatio={item.barFillRatio}
                      barColor={item.barColor}
                      selected={selectedBegId === item.begId}
                      disabled={!item.selectable}
                      onPress={item.selectable ? () => handleSelectRow(item) : undefined}
                    />
                  ))}
                </ScrollView>
              </View>

              {rows.some((r) => r.selectable) ? (
                <View style={[styles.footerBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
                  <View style={styles.ctaWrap}>
                    <CTAButton
                      label="Continue"
                      onPress={handleContinueStep1}
                      variant="gradient"
                      disabled={!selectedBegId}
                      accessibilityLabel="Continue to bank details"
                    />
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {step === 2 ? (
          <KeyboardAvoidingView
            style={styles.step2Flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
          >
            <ScrollView
              style={styles.step2Flex}
              contentContainerStyle={styles.step2ScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.screenTitle}>Enter Bank Details</Text>
              <Text style={styles.screenSubtitle}>
                Where should we send {formatNaira(amountNaira)}?
              </Text>

              {savedAccountsLoading ? (
                <View style={styles.savedAccountsLoading}>
                  <ActivityIndicator size="small" color="#2E8BEA" />
                  <Text style={styles.resolveLoadingText}>Loading saved accounts…</Text>
                </View>
              ) : null}

              {!savedAccountsLoading && savedAccounts.length > 0 ? (
                <View style={styles.savedAccountsSection}>
                  <Text style={styles.fieldLabel}>Saved accounts</Text>
                  {savedAccounts.map((account) => {
                    const selected = selectedSavedAccountId === account.id;
                    return (
                      <Pressable
                        key={account.id}
                        onPress={() => selectSavedAccount(account.id)}
                        style={[
                          styles.savedAccountRow,
                          selected && styles.savedAccountRowSelected,
                        ]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                      >
                        <View style={styles.savedAccountTextWrap}>
                          <Text style={styles.savedAccountName} numberOfLines={1}>
                            {account.accountName}
                          </Text>
                          <Text style={styles.savedAccountMeta} numberOfLines={1}>
                            {account.bankName} · {account.accountNumber}
                          </Text>
                        </View>
                        <Ionicons
                          name={selected ? 'radio-button-on' : 'radio-button-off'}
                          size={22}
                          color={selected ? '#2E8BEA' : '#9CA3AF'}
                        />
                      </Pressable>
                    );
                  })}
                  <Text style={styles.orDividerText}>Or add a new account</Text>
                </View>
              ) : null}

              <Text style={styles.fieldLabel}>Bank</Text>
              <Pressable
                onPress={() => setBankPickerOpen(true)}
                style={styles.inputShell}
                accessibilityRole="button"
                accessibilityLabel="Select bank"
              >
                <Text
                  style={[styles.inputLikeText, !selectedBank && styles.placeholderText]}
                  numberOfLines={1}
                >
                  {selectedBank ? selectedBank.name : 'Select your bank'}
                </Text>
                <Ionicons name="chevron-down" size={22} color="#9CA3AF" />
              </Pressable>

              <Text style={styles.fieldLabel}>Account Number</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Enter 10-digit account number"
                placeholderTextColor="#9CA3AF"
                value={accountDigits}
                onChangeText={(t) => {
                  setSelectedSavedAccountId(null);
                  setAccountNumber(t.replace(/\D/g, '').slice(0, 10));
                }}
                keyboardType="number-pad"
                maxLength={10}
                autoCorrect={false}
              />

              {resolveLoading ? (
                <View style={styles.resolveLoadingRow}>
                  <ActivityIndicator size="small" color="#2E8BEA" />
                  <Text style={styles.resolveLoadingText}>Verifying account…</Text>
                </View>
              ) : null}

              {resolveError &&
              accountDigits.length === 10 &&
              selectedBank &&
              !resolveLoading ? (
                <Text style={styles.resolveErrorText}>{resolveError}</Text>
              ) : null}

              {resolvedAccountName ? (
                <VerifiedAccountNameCard accountName={resolvedAccountName} />
              ) : null}

              {banksError ? (
                <View style={styles.inlineWarn}>
                  <Text style={styles.inlineWarnText}>{banksError}</Text>
                  <Pressable onPress={() => void loadBanks()}>
                    <Text style={styles.retryText}>Retry banks</Text>
                  </Pressable>
                </View>
              ) : null}

              {step2Error ? (
                <Text style={styles.step2ErrorText}>{step2Error}</Text>
              ) : null}
            </ScrollView>

            <View style={[styles.step2Footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
              <View style={styles.ctaWrap}>
                <CTAButton
                  label={
                    step2Submitting
                      ? 'Saving…'
                      : selectedSavedAccountId && !selectedBank
                        ? 'Continue'
                        : 'Save & continue'
                  }
                  onPress={() => void handleStep2Continue(false)}
                  variant="gradient"
                  disabled={!step2CanContinue || step2Submitting}
                  accessibilityLabel="Continue to confirmation"
                />
              </View>
            </View>
          </KeyboardAvoidingView>
        ) : null}

        {step === 3 ? (
          <View style={styles.step3Wrap}>
            <ScrollView
              style={styles.step3Scroll}
              contentContainerStyle={styles.step3ScrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.screenTitle}>Confirm Withdrawal</Text>
              <Text style={styles.screenSubtitle}>Review the details before proceeding</Text>

              {step3Loading ? (
                <View style={styles.step3LoadingBox}>
                  <ActivityIndicator size="large" color="#2E8BEA" />
                  <Text style={styles.step3LoadingText}>Loading summary…</Text>
                </View>
              ) : null}

              {step3LoadError && !step3Loading ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{step3LoadError}</Text>
                  <Pressable onPress={() => void loadStep3Summary()} style={styles.retryWrap}>
                    <Text style={styles.retryText}>Retry</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      router.replace(
                        withdrawFundsHref({
                          step: '2',
                          begId: paramBegId,
                          amount: String(amountNaira),
                        })
                      )
                    }
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnLabel}>Back to bank details</Text>
                  </Pressable>
                </View>
              ) : null}

              {step3Summary && !step3Loading ? (
                <>
                  <ConfirmWithdrawalSummary
                    emoji={step3Summary.emoji}
                    title={step3Summary.title}
                    donorSubtitle={step3Summary.donorSubtitle}
                    bankName={step3Summary.bankName}
                    accountNumber={step3Summary.accountNumber}
                    accountName={step3Summary.accountName}
                    withdrawalAmountNaira={step3Summary.withdrawalAmountNaira}
                    companyFee={step3Summary.companyFee}
                    vatFee={step3Summary.vatFee}
                    amountToReceive={step3Summary.amountToReceive}
                  />
                  <WithdrawSettlementNotice />
                  <WithdrawFundsShieldNotice />
                  {pinCreatedNotice ? (
                    <View style={styles.pinCreatedNotice}>
                      <Ionicons name="checkmark-circle" size={20} color="#047857" />
                      <Text style={styles.pinCreatedNoticeText}>
                        Transaction PIN created. Enter it below to confirm your withdrawal.
                      </Text>
                    </View>
                  ) : null}
                  {pinSetupRequired ? (
                    <View style={styles.pinSetupNotice}>
                      <View style={styles.pinSetupIcon}>
                        <Ionicons name="key-outline" size={18} color="#2E8BEA" />
                      </View>
                      <View style={styles.pinSetupCopy}>
                        <Text style={styles.pinSetupTitle}>Set Transaction PIN</Text>
                        <Text style={styles.pinSetupText}>
                          You need a 4-digit PIN to protect withdrawals from this account.
                        </Text>
                      </View>
                    </View>
                  ) : null}
                  {confirmError ? (
                    <Text style={styles.step3ConfirmError}>{confirmError}</Text>
                  ) : null}
                </>
              ) : null}
            </ScrollView>

            {step3Summary && !step3Loading && !step3LoadError ? (
              <View style={[styles.step3Footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                <View style={styles.ctaWrap}>
                  <CTAButton
                    label={
                      pinSetupRequired
                        ? 'Set Transaction PIN'
                        : confirmSubmitting
                          ? 'Submitting…'
                          : 'Continue'
                    }
                    onPress={() => {
                      if (pinSetupRequired) {
                        router.push(
                          transactionPinHrefForWithdrawal({
                            begId: paramBegId,
                            amount: String(amountNaira),
                            bankAccountId: paramBankAccountId,
                          })
                        );
                        return;
                      }
                      void handleConfirmWithdrawal();
                    }}
                    variant="gradient"
                    disabled={confirmSubmitting}
                    accessibilityLabel={
                      pinSetupRequired
                        ? 'Set Transaction PIN'
                        : 'Confirm and submit withdrawal'
                    }
                  />
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
        </View>
      </Screen>

      <Modal
        visible={pinModalOpen}
        animationType="fade"
        transparent
        onRequestClose={() => {
          if (!confirmSubmitting) setPinModalOpen(false);
        }}
      >
        <View style={styles.pinOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.pinKeyboardAvoid}
          >
            <View style={styles.pinCard}>
              <View style={styles.pinIconWrap}>
                <Ionicons name="key" size={22} color="#2E8BEA" />
              </View>
              <Text style={styles.pinTitle}>Enter Transaction PIN</Text>
              <Text style={styles.pinSubtitle}>
                Confirm this withdrawal with your 4-digit PIN.
              </Text>
              <TextInput
                style={styles.pinInput}
                value={transactionPin}
                onChangeText={(value) => {
                  setPinError(null);
                  setTransactionPin(value.replace(/\D/g, '').slice(0, 4));
                }}
                placeholder="••••"
                placeholderTextColor="#9CA3AF"
                keyboardType="number-pad"
                secureTextEntry
                maxLength={4}
                autoFocus
                editable={!confirmSubmitting}
              />
              {pinError ? (
                <View style={styles.pinErrorBox}>
                  <Ionicons name="alert-circle" size={18} color="#B91C1C" />
                  <Text style={styles.pinErrorText}>{pinError}</Text>
                </View>
              ) : null}
              <View style={styles.pinActions}>
                <Pressable
                  style={[styles.pinAction, styles.pinCancelAction]}
                  onPress={() => {
                    setPinModalOpen(false);
                    setTransactionPin('');
                    setPinError(null);
                  }}
                  disabled={confirmSubmitting}
                >
                  <Text style={styles.pinCancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.pinAction,
                    styles.pinConfirmAction,
                    (transactionPin.length !== 4 || confirmSubmitting) &&
                      styles.pinConfirmActionDisabled,
                  ]}
                  onPress={() => void submitWithdrawalWithPin(transactionPin)}
                  disabled={transactionPin.length !== 4 || confirmSubmitting}
                >
                  <Text style={styles.pinConfirmText}>
                    {confirmSubmitting ? 'Submitting…' : 'Confirm'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <Modal
        visible={bankPickerOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setBankPickerOpen(false)}
      >
        <View style={[styles.pickerHeader, { paddingTop: insets.top + 8 }]}>
          <Text style={styles.pickerTitle}>Select bank</Text>
          <Pressable
            onPress={() => {
              setBankPickerOpen(false);
              setBankSearch('');
            }}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Text style={styles.pickerDone}>Done</Text>
          </Pressable>
        </View>
        <View style={styles.pickerSearchWrap}>
          <Ionicons name="search" size={20} color="#9CA3AF" style={styles.pickerSearchIcon} />
          <TextInput
            style={styles.pickerSearchInput}
            placeholder="Search banks"
            placeholderTextColor="#9CA3AF"
            value={bankSearch}
            onChangeText={setBankSearch}
            autoCorrect={false}
          />
        </View>
        {banksLoading ? (
          <View style={styles.pickerLoading}>
            <ActivityIndicator size="large" color="#2E8BEA" />
          </View>
        ) : (
          <FlatList
            data={filteredBanks}
            keyExtractor={(item) => item.code + item.slug}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.pickerList}
            renderItem={({ item }) => (
              <Pressable
                style={({ pressed }) => [styles.pickerRow, pressed && styles.pickerRowPressed]}
                onPress={() => selectBank(item)}
              >
                <Text style={styles.pickerRowText}>{item.name}</Text>
                {selectedBank?.code === item.code ? (
                  <Ionicons name="checkmark-circle" size={22} color="#2E8BEA" />
                ) : null}
              </Pressable>
            )}
            ListEmptyComponent={
              <Text style={styles.pickerEmpty}>No banks match your search.</Text>
            }
          />
        )}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  screenContent: {
    flex: 1,
    paddingBottom: 0,
    paddingTop: 8,
  },
  page: {
    flex: 1,
  },
  step1Column: {
    flex: 1,
    minHeight: 0,
  },
  step1Body: {
    flex: 1,
    minHeight: 0,
  },
  step1Scroll: {
    flex: 1,
  },
  step1ScrollContent: {
    flexGrow: 1,
    paddingBottom: 16,
  },
  footerBar: {
    marginTop: 'auto',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  body: {
    flex: 1,
  },
  screenTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  screenSubtitle: {
    fontSize: 15,
    color: '#6B7280',
    lineHeight: 22,
    marginBottom: 20,
  },
  centered: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  loadingHint: {
    marginTop: 12,
    fontSize: 14,
    color: '#6B7280',
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 14,
  },
  retryWrap: {
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  retryText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2E8BEA',
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 12,
  },
  emptyEmoji: {
    fontSize: 48,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#374151',
    marginBottom: 8,
  },
  emptySub: {
    fontSize: 14,
    color: '#9CA3AF',
    textAlign: 'center',
    lineHeight: 21,
  },
  ctaWrap: {
    width: '100%',
    alignItems: 'center',
  },
  pinCreatedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    marginTop: 4,
    marginBottom: 12,
  },
  pinCreatedNoticeText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: '#047857',
  },
  pinSetupNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    marginTop: 4,
    marginBottom: 12,
  },
  pinSetupIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DBEAFE',
  },
  pinSetupCopy: {
    flex: 1,
  },
  pinSetupTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 4,
  },
  pinSetupText: {
    fontSize: 13,
    lineHeight: 18,
    color: '#4B5563',
  },
  pressed: {
    opacity: 0.9,
  },
  step2Flex: {
    flex: 1,
    minHeight: 0,
  },
  step2ScrollContent: {
    paddingBottom: 24,
    flexGrow: 1,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 8,
  },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    marginBottom: 20,
  },
  inputLikeText: {
    flex: 1,
    fontSize: 16,
    color: '#111827',
    marginRight: 8,
  },
  placeholderText: {
    color: '#9CA3AF',
  },
  textInput: {
    minHeight: 52,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    fontSize: 16,
    color: '#111827',
    backgroundColor: '#FFFFFF',
    marginBottom: 16,
  },
  inlineWarn: {
    marginBottom: 12,
  },
  inlineWarnText: {
    fontSize: 14,
    color: '#B45309',
    marginBottom: 6,
  },
  step2ErrorText: {
    fontSize: 14,
    color: '#B91C1C',
    marginTop: 8,
  },
  resolveLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  resolveLoadingText: {
    fontSize: 14,
    color: '#6B7280',
  },
  resolveErrorText: {
    fontSize: 14,
    color: '#B91C1C',
    marginBottom: 12,
    lineHeight: 20,
  },
  step2Footer: {
    marginTop: 'auto',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  savedAccountsSection: {
    marginBottom: 8,
  },
  savedAccountsLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  savedAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    marginBottom: 10,
  },
  savedAccountRowSelected: {
    borderColor: '#2E8BEA',
    backgroundColor: '#F0F7FF',
  },
  savedAccountTextWrap: {
    flex: 1,
    marginRight: 12,
  },
  savedAccountName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 2,
  },
  savedAccountMeta: {
    fontSize: 13,
    color: '#6B7280',
  },
  orDividerText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#9CA3AF',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  step3Wrap: {
    flex: 1,
    minHeight: 0,
  },
  step3Scroll: {
    flex: 1,
  },
  step3ScrollContent: {
    paddingBottom: 24,
    flexGrow: 1,
  },
  step3LoadingBox: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  step3LoadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#6B7280',
  },
  step3Footer: {
    marginTop: 'auto',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  step3ConfirmError: {
    fontSize: 14,
    color: '#B91C1C',
    marginBottom: 8,
    lineHeight: 20,
  },
  pinOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  pinKeyboardAvoid: {
    width: '100%',
  },
  pinCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
  },
  pinIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  pinTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#111827',
    marginBottom: 6,
    textAlign: 'center',
  },
  pinSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#6B7280',
    textAlign: 'center',
    marginBottom: 18,
  },
  pinInput: {
    width: '100%',
    minHeight: 54,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 14,
    paddingHorizontal: 16,
    textAlign: 'center',
    fontSize: 22,
    letterSpacing: 8,
    color: '#111827',
    backgroundColor: '#F9FAFB',
    marginBottom: 18,
  },
  pinErrorBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    marginTop: -6,
    marginBottom: 14,
  },
  pinErrorText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: '#B91C1C',
    fontWeight: '600',
  },
  pinActions: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
  },
  pinAction: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinCancelAction: {
    backgroundColor: '#F3F4F6',
  },
  pinConfirmAction: {
    backgroundColor: '#2E8BEA',
  },
  pinConfirmActionDisabled: {
    backgroundColor: '#BFDBFE',
  },
  pinCancelText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#374151',
  },
  pinConfirmText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  secondaryBtn: {
    marginTop: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryBtnLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2E8BEA',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  pickerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  pickerDone: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2E8BEA',
  },
  pickerSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    minHeight: 44,
  },
  pickerSearchIcon: {
    marginRight: 8,
  },
  pickerSearchInput: {
    flex: 1,
    fontSize: 16,
    color: '#111827',
    paddingVertical: 10,
  },
  pickerList: {
    paddingBottom: 32,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F3F4F6',
  },
  pickerRowPressed: {
    backgroundColor: '#F9FAFB',
  },
  pickerRowText: {
    flex: 1,
    fontSize: 16,
    color: '#374151',
    paddingRight: 12,
  },
  pickerEmpty: {
    textAlign: 'center',
    color: '#9CA3AF',
    padding: 24,
    fontSize: 15,
  },
  pickerLoading: {
    paddingVertical: 48,
    alignItems: 'center',
  },
});
